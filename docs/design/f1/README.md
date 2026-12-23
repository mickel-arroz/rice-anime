# Diseños de F1: Base y cuentas

Diseños aprobados por el dueño del proyecto el 2026-12-23 para el spec F1 (#1) y su base visual (#6). Son referencia visual estática: ábrelos en el navegador. La app real los implementa en React; no se copian tal cual.

| Archivo | Pantalla |
|---|---|
| `01-iniciar-sesion-claro.html`, `01-iniciar-sesion-oscuro.html` | Iniciar sesión con Google |
| `02-esperando-navegador-oscuro.html` | Esperando a que el Usuario termine el login en el navegador del sistema |
| `03-inicio-claro.html`, `03-inicio-oscuro.html` | Inicio: Usuario conectado, Este Dispositivo, "Estoy viendo" vacío |
| `04-inicio-cargando-oscuro.html` | Inicio mientras carga (Skeleton) |

## Identidad

La imagen propia de la app es una **cuadrícula de casillas numeradas**: cada casilla es un Episodio. Llena = descargado, clara = nuevo bajando, solo borde = aún no sale. Aparece en el login y, vacía, en "Estoy viendo".

## Tokens

Tipografía: **Geist Mono** (400, 500, 700) en toda la app.

| Token | Claro | Oscuro |
|---|---|---|
| Fondo | `#EEF0F4` | `#10132A` |
| Superficie (tarjetas) | `#FFFFFF` | `#181C38` |
| Panel de la cuadrícula | `#1B2150` | `#0B0E22` |
| Tinta | `#161A33` | `#E8EAF6` |
| Tinta secundaria | `#4F5570` | `#A3A9C7` |
| Línea | `#C9CDDB` | `#343A66` |
| Acento | `#3346C8` (texto encima `#FFFFFF`) | `#9AA8FF` (texto encima `#10132A`) |
| Conectado | `#1F8A57` | `#6FD3A0` |
| Skeleton | — | `#262B52` |

Casillas de la cuadrícula: descargado `#3A4690`, nuevo `#9AA8FF`, pendiente con borde `#4A5390`.

## Reglas

- Radios: 4 px en casillas, 8 px en botones y avisos, 12 px en tarjetas, 999 px en el botón de tema.
- Objetivos táctiles de al menos 44 px; foco visible con contorno de 2 px del acento oscuro.
- El Skeleton pulsa suavemente y se detiene con "reducir movimiento".
- Los textos entre corchetes (`[Tu nombre]`, `[Nombre de la PC]`) son datos reales del Usuario y del Dispositivo.
