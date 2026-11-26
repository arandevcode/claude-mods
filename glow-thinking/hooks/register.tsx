import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { ModelStat } from '../types'

const stats = atom({ plugin: 'glow-thinking', key: 'stats2' } as const, {} as Record<string, ModelStat>)
// What the borders read: whether a turn runs, and the animation frame.
const live = atom({ plugin: 'glow-thinking', key: 'live' } as const, { isWorking: false, waiting: '', asking: false })
// The animation frame lives apart, so its ticks can never race a state change.
const frameAtom = atom({ plugin: 'glow-thinking', key: 'frame' } as const, 0)

const IDLE_COLOR = 'success'
const WAIT_COLOR = 'warning'

type Live = { isWorking: boolean; waiting: string; asking?: boolean }
// What the borders and the band show: a question or permission waiting on the person beats WORKING.
const shown = ({ isWorking, waiting, asking }: Live) =>
  asking ? { isWorking: false, waiting: 'YOUR ANSWER' } : { isWorking, waiting }

// Hue 0-360 to #rrggbb; by default the border's bright colour.
const hsl = (h: number, light = 0.55, chroma = 0.45) => {
  const c = (n: number) => {
    const k = (n + h / 30) % 12
    const t = light - chroma * Math.max(-1, Math.min(k - 3, 9 - k, 1))
    return Math.round(255 * t).toString(16).padStart(2, '0')
  }
  return `#${c(0)}${c(8)}${c(4)}`
}

// The colour of cell `i` of a border `total` cells round: one hue per cell
// along the perimeter, the whole ring turning with the frame. Idle is solid.
const cell = (i: number, total: number, frame: number, isWorking: boolean, waiting = '') =>
  isWorking ? hsl((((i / total) * 360 + frame * 22) % 360 + 360) % 360) : waiting ? WAIT_COLOR : IDLE_COLOR

// "MONITOR", "2 TASKS", "SCHEDULE"... what is still in flight once the turn ends.
type InFlight = { type: string }
const waitLabel = (tasks: InFlight[] = [], crons: unknown[] = []) => {
  const monitors = tasks.filter(t => t.type === 'monitor').length
  const others = tasks.length - monitors
  const parts = [
    monitors && (monitors > 1 ? `${monitors} MONITORS` : 'MONITOR'),
    others && (others > 1 ? `${others} TASKS` : 'TASK'),
    crons.length && 'SCHEDULE',
  ].filter(Boolean)
  return parts.join(' + ')
}

// Background subagents still alive once the turn is over: the one part of WAITING the engine lists
// without the classic Stop event (`$.agent.list()`), so it also works where an organization's guard skips Stop.
const agentLabel = (n: number) => (n === 0 ? '' : n === 1 ? 'AGENT' : `${n} AGENTS`)

async function agentsWaiting($: any, exceptId?: string): Promise<string> {
  try {
    const list: { id: string; status: string }[] = await $.agent.list()
    return agentLabel(list.filter(a => a.id !== exceptId && (a.status === 'running' || a.status === 'waiting')).length)
  } catch {
    return ''
  }
}

const fmt = (ms: number) => {
  const s = Math.round(ms / 1000)
  return s >= 60 ? `${Math.floor(s / 60)}m${s % 60}s` : `${s}s`
}

// The terminal background (option `background`). While WORKING it breathes: one deep colour that
// slowly swells and fades. It says "still working" without asking to be looked at, so keep it
// calm: no flashing or hue jumps in sight. The hue moves on only at the darkest point.
const BG_EVERY = 1
const BREATH_FRAMES = 32 // about 6 s at 180 ms a frame
const breathBg = (frame: number) => {
  // 0 at the start and end of a breath, 1 halfway through.
  const swell = (1 - Math.cos(((frame % BREATH_FRAMES) / BREATH_FRAMES) * 2 * Math.PI)) / 2
  const light = 0.03 + 0.12 * swell
  const hue = (210 + Math.floor(frame / BREATH_FRAMES) * 50) % 360
  return hsl(hue, light, light * 0.7)
}
// Steady dark amber while Claude waits for the person's answer.
const ASK_BG = '#5c4300'

// `tty` is the terminal Claude Code runs in; empty while the background is not painted.
type Backdrop = { tty: string; color: string; queue: Promise<unknown> }

async function findTty($: any): Promise<string> {
  try {
    // The shell's parent is Claude Code itself: its terminal is the one to paint.
    const { stdout } = await $.process.run(['sh', '-c', 'ps -o tty= -p "$PPID"'])
    const name = stdout.trim()
    return /^(pts\/\d+|tty\w+)$/.test(name) ? `/dev/${name}` : ''
  } catch {
    return ''
  }
}

// OSC 11 sets the terminal's default background; OSC 111 gives it back (colour '').
// Writes are chained so a late rainbow step never lands over IDLE.
function setBg($: any, bg: Backdrop, color: string): Promise<unknown> {
  if (!bg.tty || color === bg.color) return bg.queue
  bg.color = color
  const seq = color ? `\\033]11;${color}\\007` : '\\033]111\\007'
  bg.queue = bg.queue
    .then(() => $.process.run(['sh', '-c', 'printf "$1" > "$2"', 'sh', seq, bg.tty]))
    .catch(() => {})
  return bg.queue
}

// `isStale` is asked after the reads, right before the write: they may have been overtaken.
async function paint($: any, bg: Backdrop, isStale: () => boolean = () => false) {
  if (!bg.tty) return
  const { isWorking, asking } = await read($, live)
  const frame = await read($, frameAtom)
  if (isStale()) return
  await setBg($, bg, asking ? ASK_BG : isWorking ? breathBg(frame) : '')
}

type Run = { main: boolean; agents: Set<string>; timer: { cancel: () => void } | null; bg: Backdrop }

// Write `live`, retrying if the write is beaten: the band must never be left stale
// because one write lost a race.
async function patchLive($: any, fn: (s: Live) => Live) {
  for (let i = 0; i < 8; i++) {
    try {
      await update($, live, fn)
      return
    } catch { /* write beaten, try again */ }
  }
}

// WORKING while the main turn or any subagent/teammate loop runs.
async function sync($: any, run: Run) {
  const busy = run.main || run.agents.size > 0
  if (busy && !run.timer) {
    let ticks = 0
    // Each stretch of work opens at the start of a breath, from the dark.
    await update($, frameAtom, () => 0).catch(() => {})
    const timer: Run['timer'] = $.clock.every(180, () => {
      void update($, frameAtom, n => n + 1)
        // A tick still in flight when the turn ends must not paint over IDLE.
        .then(() => (++ticks % BG_EVERY === 0 ? paint($, run.bg, () => run.timer !== timer) : undefined))
        .catch(() => {})
    })
    run.timer = timer
  } else if (!busy && run.timer) {
    run.timer.cancel()
    run.timer = null
  }
  // `waiting` is kept across turns: a wake-up turn (a task finishing, a stopped
  // monitor) may end without a Stop carrying the list, and only Stop rewrites it.
  await patchLive($, s => ({ ...s, isWorking: busy }))
  await paint($, run.bg)
}

// `asks` holds the questions and permission dialogs still open: key -> the loop that asked ('' is the main one).
const askKey = (tool: string, input: unknown) => `${tool}:${JSON.stringify(input)}`

async function syncAsks($: any, asks: Map<string, string>, bg: Backdrop) {
  const asking = asks.size > 0
  await patchLive($, s => ({ ...s, asking }))
  await paint($, bg)
}

async function settle($: any, asks: Map<string, string>, bg: Backdrop, isDone: (key: string, loop: string) => boolean) {
  let removed = false
  for (const [key, loop] of asks) if (isDone(key, loop)) removed = asks.delete(key)
  if (removed) await syncAsks($, asks, bg)
}

export const register: Register = (on, options) => {
  // `stopHooks: 'off'` leaves out the classic.Stop and classic.SubagentStop hooks. Claude Code's guard on Team and
  // Enterprise logins skips them and says so on every load; without them WAITING shows background subagents only.
  const hasStopHooks = options.stopHooks !== 'off'
  let model = 'unknown'
  let startedAt = 0
  const pending: Record<string, ModelStat> = {}
  const bump = (m: string): ModelStat => (pending[m] ??= { steps: 0, thinkingMs: 0 })

  // Off unless asked for: it repaints the whole terminal, with colours made for a dark one.
  const hasBackground = options.background === 'on'
  const bg: Backdrop = { tty: '', color: '', queue: Promise.resolve() }

  on('session.start', async ($, e, next) => {
    if (hasBackground && e.isInteractive) {
      bg.tty = await findTty($)
    }
    await $.command.register({
      name: 'thinking',
      description: 'Show working time per model',
    })
    return next(e)
  })

  // WORKING while the main turn or any subagent/teammate loop runs.
  const run: Run = { main: false, agents: new Set<string>(), timer: null, bg }

  on('session.end', async ($, e, next) => {
    // After /clear the process goes on.
    if (e.reason !== 'clear') {
      const reset = setBg($, bg, '')
      // Closed before waiting: nothing may queue a tint behind the reset.
      bg.tty = ''
      await reset
    }
    return next(e)
  })

  const asks = new Map<string, string>()
  on('tool.call', { tool: 'AskUserQuestion' }, async ($, e, next) => {
    asks.set(`question:${e.tool_use_id}`, e.agentId ?? '')
    await syncAsks($, asks, bg)
    try {
      return await next(e)
    } finally {
      // Also the dialog's own permission entry, if the engine raised one.
      await settle($, asks, bg, key => key === `question:${e.tool_use_id}` || key.startsWith('AskUserQuestion:'))
    }
  })

  // A permission dialog is about to show. No event says it closed, so it counts as answered once
  // the call ends, its loop asks the model again or the turn is over. (`tool.run` would say it
  // sooner, but hooking it stops commands from moving to the background.)
  on('classic.PermissionRequest', async ($, e, next) => {
    const result = await next(e)
    // A settings hook that decides by itself leaves nothing waiting on the person.
    if (!(result as any)?.decision) {
      asks.set(askKey(e.tool_name, e.tool_input), (e as any).agent_id ?? '')
      await syncAsks($, asks, bg)
    }
    return result
  })
  on('classic.PostToolUse', async ($, e, next) => {
    await settle($, asks, bg, key => key === askKey(e.tool_name, e.tool_input))
    return next(e)
  })
  on('classic.PostToolUseFailure', async ($, e, next) => {
    await settle($, asks, bg, key => key === askKey(e.tool_name, e.tool_input))
    return next(e)
  })
  on('classic.PermissionDenied', async ($, e, next) => {
    await settle($, asks, bg, key => key === askKey(e.tool_name, e.tool_input))
    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      startedAt = await $.clock.now()
      run.main = true
    } else run.agents.add(e.agentId)
    await sync($, run)
    return next(e)
  })

  if (hasStopHooks) {
    // When a turn ends, the engine says what is still running in the background.
    on('classic.Stop', async ($, e, next) => {
      // Keep the label whatever the order: Stop can land before turn.complete,
      // and WORKING wins over WAITING on screen anyway.
      const waiting = waitLabel(e.background_tasks, e.session_crons)
      await patchLive($, s => ({ ...s, waiting }))
      return next(e)
    })
    on('classic.SubagentStop', async ($, e, next) => {
      const waiting = waitLabel(e.background_tasks, e.session_crons)
      await patchLive($, s => ({ ...s, waiting }))
      return next(e)
    })
  }

  on('turn.step', async function* ($, e, next) {
    await settle($, asks, bg, (_, loop) => loop === (e.agentId ?? ''))
    model = e.model
    bump(model).steps += 1
    return yield* next(e)
  })

  on('turn.complete', async ($, e, next) => {
    await settle($, asks, bg, (_, loop) => loop === (e.agentId ?? ''))
    if (e.agentId === undefined) {
      run.main = false
      bump(model).thinkingMs += (await $.clock.now()) - startedAt
    } else run.agents.delete(e.agentId)
    // The band first: it must follow the turn even if the stats write fails.
    await sync($, run)
    if (!hasStopHooks) {
      const waiting = await agentsWaiting($, e.agentId)
      await patchLive($, st => ({ ...st, waiting }))
    }

    if (e.agentId === undefined) {
      const add = { ...pending }
      for (const k of Object.keys(pending)) delete pending[k]
      try {
        await update($, stats, all => {
          const out = { ...all }
          for (const [m, s] of Object.entries(add)) {
            const prev = out[m] ?? { steps: 0, thinkingMs: 0 }
            out[m] = { steps: prev.steps + s.steps, thinkingMs: prev.thinkingMs + s.thinkingMs }
          }
          return out
        })
      } catch { /* stats are best effort */ }
    }
    return next(e)
  })

  // The status band over the prompt: green IDLE, rainbow WORKING.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const { Box, Text } = $.ui.resolve(e)
    const { isWorking, waiting } = shown(await read($, live))
    const frame = await read($, frameAtom)

    // Keep what other mods draw here (the HUD) and put the band beneath it.
    const rest = await next(e)

    // A 3-row frame drawn cell by cell: W wide, H = 3 tall.
    const W = Math.max(12, e.props.bodyColumns)
    const H = 3
    const total = 2 * W + 2 * (H - 2)
    const top = [...'╭' + '─'.repeat(W - 2) + '╮']
    const bottom = [...'╰' + '─'.repeat(W - 2) + '╯']
    const label = isWorking ? 'WORKING' : waiting ? `WAITING · ${waiting}` : 'IDLE'
    const pad = ' '.repeat(Math.max(0, W - 4 - label.length))
    const at = (i: number) => cell(i, total, frame, isWorking, waiting)

    return (
      <Box flexDirection="column">
        {rest}
        <Text>{top.map((ch, c) => <Text key={`c${c}`} color={at(c)}>{ch}</Text>)}</Text>
        <Text>
          <Text color={at(2 * W + 1)}>│</Text>
          <Text bold color={at(Math.floor(W / 2))}> {label}{pad} </Text>
          <Text color={at(W)}>│</Text>
        </Text>
        <Text>{bottom.map((ch, c) => <Text key={`c${c}`} color={at(W + H - 2 + (W - 1 - c))}>{ch}</Text>)}</Text>
      </Box>
    )
  })

  // The same border around every side pane.
  on('ui.render', { component: 'Pane' }, async ($, e, next) => {
    const inner = await next(e)
    const { Box, Text } = $.ui.resolve(e)
    const { isWorking, waiting } = shown(await read($, live))
    const frame = await read($, frameAtom)

    // The frame drawn cell by cell, one column per side and no padding, so the
    // pane's own tree gets the width less two.
    const W = Math.max(8, e.props.bodyColumns)
    const H = Math.max(3, e.props.scroll.bodyRows)
    const total = 2 * W + 2 * (H - 2)
    const at = (i: number) => cell(i, total, frame, isWorking, waiting)
    const top = [...'╭' + '─'.repeat(W - 2) + '╮']
    const bottom = [...'╰' + '─'.repeat(W - 2) + '╯']
    const rows = Array.from({ length: H - 2 }, (_, r) => r)

    return (
      <Box flexDirection="column" minHeight={H}>
        <Text>{top.map((ch, c) => <Text key={`c${c}`} color={at(c)}>{ch}</Text>)}</Text>
        <Box flexGrow={1}>
          <Box flexDirection="column" width={1}>
            {rows.map(r => <Text key={`r${r}`} color={at(2 * W + (H - 2) + (H - 3 - r))}>│</Text>)}
          </Box>
          <Box flexDirection="column" flexGrow={1}>{inner}</Box>
          <Box flexDirection="column" width={1}>
            {rows.map(r => <Text key={`r${r}`} color={at(W + r)}>│</Text>)}
          </Box>
        </Box>
        <Text>{bottom.map((ch, c) => <Text key={`c${c}`} color={at(W + H - 2 + (W - 1 - c))}>{ch}</Text>)}</Text>
      </Box>
    )
  })

  on('command.run', { command: 'thinking' }, async $ => {
    const all = await read($, stats)
    const rows = Object.entries(all).sort((a, b) => b[1].thinkingMs - a[1].thinkingMs)
    if (rows.length === 0) return { text: 'Nothing recorded yet.' }
    return {
      text: rows.map(([m, s]) => `${m}: ${fmt(s.thinkingMs)} working over ${s.steps} steps`).join('\n'),
    }
  })
}
