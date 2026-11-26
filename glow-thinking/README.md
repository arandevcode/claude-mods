<p align="center">
  <img src="https://raw.githubusercontent.com/arandevcode/claude-mods/main/glow-thinking/images/glow-thinking.gif" alt="Blue WORKING background with a turning rainbow border, amber WAITING, own background in IDLE" width="460">
  <br>
  <sub><em>IDLE → WORKING → WAITING → a question → IDLE, with <code>background</code> on. Drawn from the text and colours of a real session; the quota figures are made up</em></sub>
</p>

# glow-thinking

A status band above the prompt and a gradient border around every side panel that tell you, at a glance, whether Claude is busy, waiting on background work, or done. An optional setting also [paints the terminal background](#terminal-background-optional) while Claude works. `/thinking` shows time per model.

Claude Code mod, mirror of [`opencode-thinking`](https://github.com/arandevcode/opencode-plugins/tree/main/opencode-thinking) for OpenCode. Runs locally, no telemetry, no network.

> 🇪🇸 También disponible en [Español](README-es.md)

> 🔁 Want this on OpenCode? See [opencode-thinking](https://github.com/arandevcode/opencode-plugins/tree/main/opencode-thinking).

## States

| Band | Border | Meaning |
| --- | --- | --- |
| `WORKING` | rotating rainbow | The main turn **or any subagent** is running. |
| `WAITING · MONITOR` / `TASK` / `SCHEDULE` | amber | The turn is over but a monitor, a background task or a scheduled wakeup is still alive (counts shown, e.g. `WAITING · 2 TASKS`). |
| `WAITING · YOUR ANSWER` | amber | Claude asked you a question or needs a permission. |
| `IDLE` | green | Nothing running and nothing pending. |

A background shell, including the Monitor tool, shows as `TASK`; `MONITOR` is for MCP monitors. A background task finishing wakes the session with a new turn, so the band goes back to `WORKING` and then to `IDLE`.

<p align="center">
  <img src="https://raw.githubusercontent.com/arandevcode/claude-mods/main/glow-thinking/images/glow-thinking-states.png" alt="WORKING, WAITING · TASK, a pending question and IDLE" width="460">
  <br>
  <sub><em>WORKING, WAITING · TASK, a question (its dialog covers the <code>WAITING · YOUR ANSWER</code> band) and IDLE</em></sub>
</p>

## Terminal background (optional)

With `background` on, the whole terminal turns a **steady deep blue** while `WORKING`. It does not move or flash. Every `WAITING` state, whether it is a question, a permission or background work, holds a steady dark amber, like its band. `IDLE` keeps your terminal's own background. After you approve a permission the amber stays until that tool ends (no event says the dialog closed). It is **off by default**; turn it on in `/config` (option **Terminal background**) or in `settings.json`, then restart the session:

```json
{ "pluginConfigs": { "glow-thinking@arandevcode-mods": { "options": { "background": "on" } } } }
```

- It changes the terminal's default background with the OSC 11 escape sequence (tested on kitty), and gives your own colour back (OSC 111) as soon as the work is done, and when the session ends. No remote control or terminal config needed.
- The colours are made for dark terminals.
- Linux/macOS style terminals only: it finds the terminal with `ps` and writes to its `/dev` device. Headless runs (`-p`, SDK) never touch it. Not tested inside tmux.
- If Claude Code is killed abruptly, the colour can stay. Reset it with `printf '\033]111\007'`.

## Install

```
/plugin install glow-thinking --marketplace arandevcode/claude-mods
```

From a shell: `claude plugin install glow-thinking --marketplace arandevcode/claude-mods`.

## Updating

Run `/plugin update glow-thinking`, then **restart the session**: a loaded mod is not replaced in a running session (`/reload-plugins` is not enough). If the plugin is installed in more than one scope, update each one, e.g. `claude plugin update glow-thinking@arandevcode-mods --scope user`.

## Organization accounts (Claude Team / Enterprise)

On those logins Claude Code's built-in guard skips the `classic.Stop` and `classic.SubagentStop` hooks
this mod uses to list monitors, background tasks and schedules, and prints a notice for each one on every
load. Turn them off in `/config` (option **Stop hooks** = `off`) or in `settings.json`:

```json
{ "pluginConfigs": { "glow-thinking@arandevcode-mods": { "options": { "stopHooks": "off" } } } }
```

The notices go away and `WAITING` keeps working for background subagents (`WAITING · AGENT`, `WAITING · 2 AGENTS`). Monitors, background shells and schedules are not shown in that mode: the engine has no call that lists them. Reload the plugins after changing it.

`WAITING · YOUR ANSWER` detects permission dialogs with `classic.PermissionRequest`, `classic.PostToolUse`, `classic.PostToolUseFailure` and `classic.PermissionDenied`. Those are registered whatever **Stop hooks** says.

**Known limitation:** on a Team account, 0.4.0 shows the guard's notice even with **Stop hooks** = `off`. If the guard skips those hooks, the amber for permissions will not show there (not confirmed on screen; questions are detected another way). The background while `WORKING` does work on Team.

Left for later: detect permissions with `tool.check`, which is not a classic hook (untested; in auto mode it must only turn amber when a dialog really shows). Turning the four hooks off with `stopHooks: off` was ruled out for now: it would also remove the permission amber for anyone who has that option off on an account without the guard.

## Notes

- The mod's name sorts before `quota-panel` on purpose: its border wraps every panel, and a panel drawn by a mod that loads earlier would hide it from the border.
- `/thinking` lists working time per model, kept across sessions.
