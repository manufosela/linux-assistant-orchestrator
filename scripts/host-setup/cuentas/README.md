# cuentas: una cuenta por herramienta en cada lanzador claude-X

Cada lanzador (`claude-empresa`, `claude-casa`...) arranca Claude Code con las cuentas que elijas
de claude, codex, agy, gh y gcloud. Todo lo que corre dentro de esa sesión (Karajan, la línea de
estado, los hooks) hereda esas cuentas. Cada lanzador cambia solo su propio proceso, así que
pueden convivir a la vez varias sesiones de lanzadores distintos.

## Instalación

```sh
ln -s "$PWD/scripts/host-setup/cuentas/cuentas.js" ~/.local/bin/cuentas
mkdir -p ~/.config/cuentas
cp scripts/host-setup/cuentas/cuentas.example.conf ~/.config/cuentas/cuentas.conf
```

Edita `~/.config/cuentas/cuentas.conf` con tus cuentas y lanzadores (el ejemplo explica el
formato).

## Órdenes

| Orden | Qué hace |
|---|---|
| `cuentas generar` | Crea o rehace los lanzadores en `~/.local/bin` y sus atajos en `~/.local/share/cuentas/bin`. Borra lo que generó para lanzadores que ya no están. Nunca toca un fichero que no haya generado. |
| `cuentas estado` | Muestra, por lanzador y herramienta, la cuenta y si tiene sesión. |
| `cuentas login <herramienta> <cuenta>` | Abre el login de esa herramienta en la carpeta de esa cuenta. |

Todas aceptan `--config <fichero>` para usar otro fichero.

## Cómo separa cada herramienta

| Herramienta | Cómo |
|---|---|
| claude | `CLAUDE_CONFIG_DIR` |
| codex | `CODEX_HOME` |
| gh | `GH_CONFIG_DIR` y un atajo que pide al llavero el token de ese usuario |
| gcloud | `CLOUDSDK_CONFIG` y `GOOGLE_APPLICATION_CREDENTIALS` |
| agy | un atajo con `HOME` propio y sin el llavero del sistema |

El lanzador quita antes las variables de cuentas y credenciales que pudiera arrastrar de otro
perfil (también cualquier `CLOUDSDK_*`).

## Dar de alta una cuenta nueva

1. Añade la línea `cuenta` (y úsala en un `lanzador`) en `cuentas.conf`.
2. `cuentas login <herramienta> <cuenta>`.
3. `cuentas generar`.
4. `cuentas estado` para comprobarlo.
