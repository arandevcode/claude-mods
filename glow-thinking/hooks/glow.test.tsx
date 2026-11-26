import { expect, test } from 'claude-code/testing'


// A keyed state store, one value per key (the engine does the compare-and-set).
function store(on: any, initial: Record<string, unknown> = {}) {
  const data: Record<string, { value: unknown; version: number }> = {}
  const get = (k: string) => (data[k] ??= { value: initial[k] ?? (k === 'live' ? { isWorking: false, waiting: '' } : k === 'frame' ? 0 : {}), version: 1 })
  on('state.get', (_$: any, e: any) => ({ value: { value: get(e.key).value, version: get(e.key).version } }))
  on('state.set', (_$: any, e: any) => {
    const cur = get(e.key)
    data[e.key] = { value: e.value, version: cur.version + 1 }
    return { value: e.value }
  })
  return { live: () => get('live').value as any }
}

const BAND = {
  plugin: 'glow-thinking',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 40,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
} as const

test('the band says IDLE at rest', async ($, on) => {
  store(on, { live: { isWorking: false, waiting: '' }, frame: 0 })
  // The engine's own drawing, beneath the mod: the band keeps it.
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })

  expect(await ui.find({ type: 'Text', text: /IDLE/ })).not.toBeNull()
  await ui.unmount()
})

test('the band says WORKING while a turn runs', async ($, on) => {
  store(on, { live: { isWorking: true, waiting: '' }, frame: 3 })
  // The engine's own drawing, beneath the mod: the band keeps it.
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })

  expect(await ui.find({ type: 'Text', text: /WORKING/ })).not.toBeNull()
  await ui.unmount()
})

test('WORKING stays on while a subagent runs after the main turn ends', async ($, on) => {
  const st = store(on)
  const isWorking = async () => st.live().isWorking
  on('clock.now', () => ({ value: 1000 }))
  on('clock.every', () => ({ value: { id: 'c1' } }))
  on('turn.start', (_$, e) => e)
  on('turn.complete', (_$, e) => ({ ...e, text: '' }))
  await $.turn.start({ text: 'x', turnId: 'm' })
  await $.turn.start({ text: 'y', turnId: 'a', agentId: 'sub1' })
  await $.turn.complete({ turnId: 'm', answer: '' } as any)
  expect(await isWorking()).toBe(true)
  await $.turn.complete({ turnId: 'a', agentId: 'sub1', answer: '' } as any)
  expect(await isWorking()).toBe(false)
})

test('the band says WAITING for a monitor once the turn ends', async ($, on) => {
  store(on, { live: { isWorking: false, waiting: 'MONITOR' }, frame: 0 })
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /WAITING · MONITOR/ })).not.toBeNull()
  await ui.unmount()
})

test('WAITING survives Stop landing before turn.complete (a live Monitor shows as a shell task)', async ($, on) => {
  const st = store(on)
  on('clock.now', () => ({ value: 1000 }))
  on('clock.every', () => ({ value: { id: 'c1' } }))
  on('turn.start', (_$, e) => e)
  on('turn.complete', (_$, e) => ({ ...e, text: '' }))
  on('classic.Stop', () => ({}))
  await $.turn.start({ text: 'x', turnId: 'm' })
  expect(st.live().isWorking).toBe(true)
  // Stop first, while the band still counts the turn as running.
  await ($ as any).classic.Stop({
    stop_hook_active: false,
    background_tasks: [{ id: 'mon', type: 'shell', status: 'running', description: 'watch repo' }],
    session_crons: [],
  })
  expect(st.live().waiting).toBe('TASK')
  await $.turn.complete({ turnId: 'm', answer: '' } as any)
  expect(st.live().isWorking).toBe(false)
  expect(st.live().waiting).toBe('TASK')
})

test('a wake-up turn that ends without Stop keeps WAITING', async ($, on) => {
  const st = store(on)
  on('clock.now', () => ({ value: 1000 }))
  on('clock.every', () => ({ value: { id: 'c1' } }))
  on('turn.start', (_$, e) => e)
  on('turn.complete', (_$, e) => ({ ...e, text: '' }))
  on('classic.Stop', () => ({}))
  await $.turn.start({ text: 'x', turnId: 'm' })
  await ($ as any).classic.Stop({ background_tasks: [{ id: 'mon', type: 'shell', status: 'running', description: 'w' }], session_crons: [] })
  await $.turn.complete({ turnId: 'm', answer: '' } as any)
  await $.turn.start({ text: 'notification', turnId: 'n' })
  await $.turn.complete({ turnId: 'n', answer: '' } as any)
  expect(st.live().waiting).toBe('TASK')
})

test('stopHooks off: WAITING comes from the running background subagents', { options: { stopHooks: 'off' } }, async ($, on) => {
  const st = store(on)
  on('clock.now', () => ({ value: 1000 }))
  on('clock.every', () => ({ value: { id: 'c1' } }))
  on('turn.start', (_$, e) => e)
  on('turn.complete', (_$, e) => ({ ...e, text: '' }))
  // Two subagents alive after the main turn, one idle teammate (not work).
  on('agent.list', () => ({
    value: [
      { id: 'sub1', status: 'running' },
      { id: 'sub2', status: 'waiting' },
      { id: 'mate', status: 'idle' },
    ],
  }))
  await $.turn.start({ text: 'x', turnId: 'm' })
  await $.turn.complete({ turnId: 'm', answer: '' } as any)
  expect(st.live().waiting).toBe('2 AGENTS')
})

test('stopHooks off: the agent that just ended is not counted', { options: { stopHooks: 'off' } }, async ($, on) => {
  const st = store(on)
  on('clock.now', () => ({ value: 1000 }))
  on('clock.every', () => ({ value: { id: 'c1' } }))
  on('turn.start', (_$, e) => e)
  on('turn.complete', (_$, e) => ({ ...e, text: '' }))
  // The list still shows the finishing agent as running when its turn.complete fires.
  on('agent.list', () => ({ value: [{ id: 'sub1', status: 'running' }] }))
  await $.turn.start({ text: 'x', turnId: 'm' })
  await $.turn.start({ text: 'y', turnId: 'a', agentId: 'sub1' })
  await $.turn.complete({ turnId: 'm', answer: '' } as any)
  await $.turn.complete({ turnId: 'a', agentId: 'sub1', answer: '' } as any)
  expect(st.live().waiting).toBe('')
})

// Every escape sequence the mod sends to the terminal, in order.
function terminal(on: any) {
  const sent: string[] = []
  on('process.run', (_$: any, e: any) => {
    const isTty = e.argv[2].startsWith('ps ')
    if (!isTty) sent.push(e.argv[4])
    return { value: { exitCode: 0, stdout: isTty ? 'pts/7\n' : '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('command.register', () => ({ value: undefined }))
  on('session.start', (_$: any, e: any) => ({ cwd: e.cwd }))
  on('session.end', (_$: any, e: any) => ({ sessionId: e.sessionId }))
  return sent
}
const START = { cwd: '/x', surface: 'terminal', isInteractive: true } as const

test('background on: tinted only while working, the terminal gets its colour back after', { options: { background: 'on' } }, async ($, on) => {
  store(on)
  const sent = terminal(on)
  on('clock.now', () => ({ value: 1000 }))
  on('clock.every', () => ({ value: { id: 'c1' } }))
  on('turn.start', (_$, e) => e)
  on('turn.complete', (_$, e) => ({ ...e, text: '' }))
  await ($ as any).session.start(START)
  await $.turn.start({ text: 'x', turnId: 'm' })
  await $.turn.complete({ turnId: 'm', answer: '' } as any)
  await ($ as any).session.end({ reason: 'prompt_input_exit', sessionId: 's', resume: {} })
  expect(sent.length).toBe(2)
  expect(sent[0]).toBe('\\033]11;#0a2e5c\\007')
  expect(sent[1]).toBe('\\033]111\\007')
})

test('background off by default: the terminal is never touched', async ($, on) => {
  store(on)
  const sent = terminal(on)
  await ($ as any).session.start(START)
  expect(sent.length).toBe(0)
})

test('background on: a headless run leaves the terminal alone', { options: { background: 'on' } }, async ($, on) => {
  store(on)
  const sent = terminal(on)
  await ($ as any).session.start({ ...START, surface: null, isInteractive: false })
  expect(sent.length).toBe(0)
})

test('background on: nothing is painted after the session ends', { options: { background: 'on' } }, async ($, on) => {
  store(on)
  const sent = terminal(on)
  on('clock.now', () => ({ value: 1000 }))
  on('clock.every', () => ({ value: { id: 'c1' } }))
  on('turn.start', (_$, e) => e)
  on('turn.complete', (_$, e) => ({ ...e, text: '' }))
  await ($ as any).session.start(START)
  await $.turn.start({ text: 'x', turnId: 'm' })
  await $.turn.complete({ turnId: 'm', answer: '' } as any)
  await $.turn.start({ text: 'y', turnId: 'n' })
  await ($ as any).session.end({ reason: 'prompt_input_exit', sessionId: 's', resume: {} })
  await $.turn.complete({ turnId: 'n', answer: '' } as any)
  expect(sent[sent.length - 1]).toBe('\\033]111\\007')
})

test('a question turns the background amber until it is answered', { options: { background: 'on' } }, async ($, on) => {
  const st = store(on)
  const sent = terminal(on)
  let during: boolean | undefined
  on('tool.call', () => {
    during = st.live().asking
    return { result: 'yes' } as any
  })
  await ($ as any).session.start(START)
  await ($ as any).tool.call({ tool: 'AskUserQuestion', questions: [] })
  expect(during).toBe(true)
  expect(st.live().asking).toBe(false)
  expect(sent).toEqual(['\\033]11;#5c4300\\007', '\\033]111\\007'])
})

test('a permission dialog turns amber until its tool ends, not when another tool does', { options: { background: 'on' } }, async ($, on) => {
  const st = store(on)
  const sent = terminal(on)
  on('classic.PermissionRequest', () => ({}))
  on('classic.PostToolUse', () => ({}))
  await ($ as any).session.start(START)
  await ($ as any).classic.PermissionRequest({ tool_name: 'Bash', tool_input: { command: 'rm x' } })
  expect(st.live().asking).toBe(true)
  await ($ as any).classic.PostToolUse({ tool_name: 'Read', tool_input: {}, tool_response: '' })
  expect(st.live().asking).toBe(true)
  await ($ as any).classic.PostToolUse({ tool_name: 'Bash', tool_input: { command: 'rm x' }, tool_response: '' })
  expect(st.live().asking).toBe(false)
  expect(sent).toEqual(['\\033]11;#5c4300\\007', '\\033]111\\007'])
})

test('background on: blue while working, amber while a task is pending after the turn', { options: { background: 'on' } }, async ($, on) => {
  store(on)
  const sent = terminal(on)
  on('clock.now', () => ({ value: 1000 }))
  on('clock.every', () => ({ value: { id: 'c1' } }))
  on('turn.start', (_$, e) => e)
  on('turn.complete', (_$, e) => ({ ...e, text: '' }))
  on('classic.Stop', () => ({}))
  await ($ as any).session.start(START)
  await $.turn.start({ text: 'x', turnId: 'm' })
  await ($ as any).classic.Stop({ background_tasks: [{ id: 't', type: 'shell', status: 'running', description: 'w' }], session_crons: [] })
  await $.turn.complete({ turnId: 'm', answer: '' } as any)
  expect(sent).toEqual(['\\033]11;#0a2e5c\\007', '\\033]11;#5c4300\\007'])
  await $.turn.start({ text: 'y', turnId: 'n' })
  await ($ as any).classic.Stop({ background_tasks: [], session_crons: [] })
  await $.turn.complete({ turnId: 'n', answer: '' } as any)
  expect(sent[sent.length - 1]).toBe('\\033]111\\007')
})
