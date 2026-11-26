# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## 2026-11-26 (side panel border)

Current: glow-thinking 0.4.3, quota-panel 0.3.2, hex-swatch 0.4.0.

### glow-thinking (0.4.3)

- Fix: the border around other mods' side panels was not drawn. On current Claude Code a `Pane` hook
  that names no plugin only hears its own plugin's panes; it now asks for every plugin's.
- Docs: new GIF and still with the blue and amber terminal backgrounds (made-up quota figures).

## 2026-11-26 (one steady colour per state)

Current: glow-thinking 0.4.2, quota-panel 0.3.2, hex-swatch 0.4.0.

### glow-thinking (0.4.2)

- Changed: the `WORKING` background is a steady deep blue (`#0a2e5c`), like the steady amber while
  Claude waits for your answer. It replaces 0.4.1's breathing effect.
- Changed: every `WAITING` state (background tasks, monitors, schedules and agents too) now gets the amber
  background. Only `IDLE` keeps the terminal's own.

## 2026-11-26 (breathing background)

Current: glow-thinking 0.4.1, quota-panel 0.3.2, hex-swatch 0.4.0.

### glow-thinking (0.4.1)

- Changed: the `WORKING` background now breathes (one deep colour swelling and fading, about 6 s a
  breath, next hue only at the darkest point). It replaces 0.4.0's disco rainbow, whose near three
  colour jumps a second across the whole screen were too much to work with.

## 2026-11-26

Current: glow-thinking 0.4.0, quota-panel 0.3.2, hex-swatch 0.4.0.

### glow-thinking (0.4.0)

- New option `background` (`off` by default): a disco-style rainbow on the terminal background through
  OSC 11 while WORKING. The terminal's own colour comes back when the work is done and when the session
  ends. Made for dark terminals; tested on kitty.
- New state `WAITING · YOUR ANSWER` (amber band and borders, steady amber background with `background` on)
  while a question or a permission dialog waits for you.

## 2026-11-12

Each mod is versioned and tagged on its own (`glow-thinking-vX.Y.Z`, `quota-panel-vX.Y.Z`, `hex-swatch-vX.Y.Z`).
Current: glow-thinking 0.3.0, quota-panel 0.3.2, hex-swatch 0.4.0.

### hex-swatch (0.4.0)

- First public release (it lived as a private mod before): a color square before every `#rgb`, `#rrggbb`
  and `#rrggbbaa` in Claude's replies, in text, headings, lists, quotes, tables, inline code and code blocks.
- Options: `glyph` (`██` by default, `■`, `●`, `▮▮`) and `codeBlocks` (`squares` redraws a code block that
  holds a color as plain rows, `keep` leaves it as it is).
- Works together with a mod that draws the replies itself (such as a skin); keep it before that mod in
  `enabledPlugins`.

### quota-panel (0.3.2)

- Fix: the time next to `ahead` / `margin` was the time left until the window resets. It is now the
  gap to the pace line expressed as time (for example `ahead -27% · 1h 20m` on a 5h window), matching
  the OpenCode plugin.

### glow-thinking (0.3.0)

- New: `stopHooks` option (`on` by default). On Claude Team and Enterprise logins the organization's
  guard (`cc-plugin-sec-default`) skips `classic.Stop` and `classic.SubagentStop` and prints a notice
  on every load. Set `stopHooks` to `off` and the mod no longer registers them.
- New: with `stopHooks` off, `WAITING` still shows background subagents (`AGENT` / `2 AGENTS`),
  read from `$.agent.list()`. Monitors, background shells and schedules need the Stop hook, so they
  are not shown in that mode: no engine call lists them.

### quota-panel (0.3.1)

- Change: the pace tick uses the theme's text colour instead of amber, like the OpenCode plugin.

### quota-panel (0.3.0)

- New: pace tick. A one-cell `│` in the text colour on each bar marks how much of the window is
  left, so the fill (quota left) compares with the clock at a glance: fill left of
  the tick = margin, right of it = ahead. It replaces a cell (same bar width) and is
  skipped for windows without a reset time or a known length.

### glow-thinking (0.2.2)

- Fix: `WAITING` fell back to `IDLE` while background tasks were still running.
  A wake-up turn (a task finishing, a stopped monitor) cleared the label and could
  end without a Stop carrying the task list. The label is now kept across turns and
  only Stop / SubagentStop rewrite it.

### glow-thinking (0.2.1)

- Fix: `WAITING` never showed when the Stop event arrived before the turn was
  marked finished (the label was dropped while the band still counted the turn as
  running). It is now kept whatever the order; WORKING still wins over WAITING.
- Fix: a live Monitor tool or background shell reports as a `shell` task, so it
  reads `WAITING · TASK`; `MONITOR` is reserved for MCP monitors. Documented.
- Harden: the animation frame lives in its own value so its ticks cannot race a
  state change, state writes retry, and the stats write can no longer block the band.

### quota-panel (0.2.0)

- New: "read Xm ago" under the title; amber `⚠` after 10 minutes without a new
  reading, and a note when a window reset since the reading. A 30 s timer keeps the
  counter moving while nothing else redraws.

### glow-thinking (0.2.0)

- Fix: the band stayed IDLE while subagents were still running after the main
  turn ended. WORKING now covers the main turn and every subagent loop.
- New: `WAITING · MONITOR` / `WAITING · 2 TASKS` / `SCHEDULE` (amber) when the
  turn is over but background tasks, monitors or scheduled wakeups are in flight.
- Docs: new States table, update instructions, and refreshed image and GIF.

## [0.1.1] - 2026-11-08

### quota-panel

- Show a clear "waiting for the first rate-limit reading" message instead of an
  empty panel before the first response of the session reports the 5h and weekly
  windows.

## [0.1.0] - 2026-11-06

### glow-thinking

- First release: IDLE / WORKING band above the prompt and a gradient border
  around every side panel (green at rest, rotating rainbow while Claude works).
- `/thinking` shows working time per model, kept across sessions.

### quota-panel

- First release: side panel with the 5h and weekly rate-limit windows (bars,
  % left, reset time and pace), session cost, and toasts at 80/90/95%.
- `/quota` opens the panel; it also opens when a session starts.

[Unreleased]: https://github.com/arandevcode/claude-mods/compare/v0.1.1...HEAD
[0.1.1]: https://github.com/arandevcode/claude-mods/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/arandevcode/claude-mods/releases/tag/v0.1.0
