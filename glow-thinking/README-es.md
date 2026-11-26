<p align="center">
  <img src="https://raw.githubusercontent.com/arandevcode/claude-mods/main/glow-thinking/images/glow-thinking.gif" alt="Fondo azul en WORKING con el borde arcoíris girando, ámbar en WAITING y fondo propio en IDLE" width="460">
  <br>
  <sub><em>IDLE → WORKING → WAITING → una pregunta → IDLE, con <code>background</code> activado. Dibujado a partir del texto y los colores de una sesión real; las cifras de cuota son inventadas</em></sub>
</p>

# glow-thinking

Una banda de estado sobre el prompt y un borde en degradado alrededor de cada panel lateral que te dicen de un vistazo si Claude está ocupado, esperando trabajo en background o libre. Una opción además [pinta el fondo de la terminal](#fondo-de-la-terminal-opcional) mientras Claude trabaja. `/thinking` muestra el tiempo por modelo.

Mod de Claude Code, espejo de [`opencode-thinking`](https://github.com/arandevcode/opencode-plugins/tree/main/opencode-thinking) para OpenCode. Funciona en local, sin telemetría y sin red.

> 🇬🇧 Also available in [English](README.md)

> 🔁 ¿Quieres esto en OpenCode? Mira [opencode-thinking](https://github.com/arandevcode/opencode-plugins/tree/main/opencode-thinking).

## Estados

| Banda | Borde | Significado |
| --- | --- | --- |
| `WORKING` | arcoíris giratorio | El turno principal **o cualquier subagente** está en marcha. |
| `WAITING · MONITOR` / `TASK` / `SCHEDULE` | ámbar | El turno terminó pero sigue vivo un monitor, una tarea en background o un despertar programado (con recuento, p. ej. `WAITING · 2 TASKS`). |
| `WAITING · YOUR ANSWER` | ámbar | Claude te ha hecho una pregunta o necesita un permiso. |
| `IDLE` | verde | No hay nada en marcha ni pendiente. |

Un shell en background, incluida la herramienta Monitor, aparece como `TASK`; `MONITOR` es para monitores MCP. Cuando una tarea en background termina, despierta la sesión con un turno nuevo: la banda vuelve a `WORKING` y luego a `IDLE`.

<p align="center">
  <img src="https://raw.githubusercontent.com/arandevcode/claude-mods/main/glow-thinking/images/glow-thinking-states.png" alt="WORKING, WAITING · TASK, una pregunta pendiente e IDLE" width="460">
  <br>
  <sub><em>WORKING, WAITING · TASK, una pregunta (su diálogo tapa la banda <code>WAITING · YOUR ANSWER</code>) e IDLE</em></sub>
</p>

## Fondo de la terminal (opcional)

Con `background` en `on`, la terminal entera se pone en un **azul oscuro fijo** en `WORKING`. No se mueve ni parpadea. Todos los estados `WAITING` (una pregunta, un permiso o trabajo en segundo plano) se quedan en un ámbar oscuro fijo, como su banda. En `IDLE` se mantiene el fondo propio de tu terminal. Tras aprobar un permiso, el ámbar sigue hasta que termina esa herramienta (ningún evento avisa de que el diálogo se ha cerrado). Viene **desactivado**; actívalo en `/config` (opción **Terminal background**) o en `settings.json` y reinicia la sesión:

```json
{ "pluginConfigs": { "glow-thinking@arandevcode-mods": { "options": { "background": "on" } } } }
```

- Cambia el fondo por defecto de la terminal con la secuencia de escape OSC 11 (probado en kitty) y te devuelve tu color (OSC 111) en cuanto termina el trabajo, y al cerrar la sesión. No necesita control remoto ni configurar la terminal.
- Los colores están pensados para terminales oscuras.
- Solo terminales tipo Linux/macOS: localiza la terminal con `ps` y escribe en su dispositivo de `/dev`. Las ejecuciones sin interfaz (`-p`, SDK) no la tocan. No probado dentro de tmux.
- Si Claude Code se cierra de golpe, el color puede quedarse. Se restaura con `printf '\033]111\007'`.

## Instalar

```
/plugin install glow-thinking --marketplace arandevcode/claude-mods
```

Desde una shell: `claude plugin install glow-thinking --marketplace arandevcode/claude-mods`.

## Actualizar

Ejecuta `/plugin update glow-thinking` y **reinicia la sesión**: un mod ya cargado no se sustituye en una sesión en marcha (`/reload-plugins` no basta). Si el plugin está instalado en más de un ámbito, actualiza cada uno, p. ej. `claude plugin update glow-thinking@arandevcode-mods --scope user`.

## Cuentas de organización (Claude Team / Enterprise)

En esos inicios de sesión el guard integrado de Claude Code se salta los hooks `classic.Stop` y `classic.SubagentStop`, con los que este mod lista monitores, tareas en segundo plano y programaciones, y muestra un aviso por cada uno en cada carga. Desactívalos en `/config` (opción **Stop hooks** = `off`) o en `settings.json`:

```json
{ "pluginConfigs": { "glow-thinking@arandevcode-mods": { "options": { "stopHooks": "off" } } } }
```

Los avisos desaparecen y `WAITING` sigue funcionando para subagentes en segundo plano (`WAITING · AGENT`, `WAITING · 2 AGENTS`). Los monitores, shells en segundo plano y programaciones no se muestran en ese modo: el motor no tiene ninguna llamada que los liste. Recarga los plugins tras cambiarlo.

`WAITING · YOUR ANSWER` detecta los diálogos de permiso con `classic.PermissionRequest`, `classic.PostToolUse`, `classic.PostToolUseFailure` y `classic.PermissionDenied`. Se registran diga lo que diga **Stop hooks**.

**Limitación conocida:** en una cuenta Team, la 0.4.0 muestra el aviso del guard incluso con **Stop hooks** = `off`. Si el guard se salta esos hooks, el ámbar de los permisos no se verá allí (sin confirmar en pantalla; las preguntas se detectan por otra vía). El fondo en `WORKING` sí funciona en Team.

Queda para más adelante: detectar los permisos con `tool.check`, que no es un hook classic (sin probar; en modo automático solo debe ponerse ámbar cuando aparezca de verdad un diálogo). Por ahora se descarta desactivar los cuatro hooks con `stopHooks: off`: quitaría también el ámbar de los permisos a quien tenga esa opción desactivada en una cuenta sin guard.

## Notas

- El nombre del mod ordena antes que `quota-panel` a propósito: su borde envuelve cada panel, y un panel dibujado por un mod que cargue antes se lo ocultaría.
- `/thinking` lista el tiempo de trabajo por modelo, guardado entre sesiones.
