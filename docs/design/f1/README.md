# Diseños de F1: Base y cuentas

Diseños aprobados por el dueño del proyecto el 2026-12-23 para el spec F1 (#1) y su base visual (#6). Son referencia visual estática: ábrelos en el navegador. La app real los implementa en React; no se copian tal cual.

| Archivo | Pantalla |
|---|---|
| `01-iniciar-sesion-claro.html`, `01-iniciar-sesion-oscuro.html` | Iniciar sesión con Google |
| `02-esperando-navegador-oscuro.html` | Esperando a que el Usuario termine el login en el navegador del sistema |
| `03-inicio-claro.html`, `03-inicio-oscuro.html` | Inicio: Usuario conectado, Este Dispositivo, "Estoy viendo" vacío |
| `04-inicio-cargando-oscuro.html` | Inicio mientras carga (Skeleton) |

## Identidad

La imagen propia de la app es una **cuadrícula de casillas numeradas**: cada casilla es un Episodio. Llena = descargado, clara = nuevo bajando, solo borde = aún no sale. Aparece en el login y, vacía, en "Estoy viendo". Desde F3, "aún no sale" lleva el borde punteado: ver [`docs/design/f3/`](../f3/README.md#casillas-de-la-cuadrícula).

## Tokens

Tipografía, desde el 2026-12-25 (la pidió el dueño; antes era Geist Mono en todo, y así salen los prototipos y las capturas de F1 a F6):

- **Geist Pixel** en los títulos: la marca "rice-anime" y los de vista, sección, panel, aviso a toda la sección y diálogo. Es `--font-display`, que `styles/global.css` pone a `h1`, `h2`, `h3` y `.display`. Solo tiene un peso (400), y no se finge la negrita.
- **Geist Mono** (400, 500, 700) en todo lo demás: textos, botones, campos, casillas, números y nombres de Anime. Es `--font`.
- Un título va en Geist Mono, con la clase `plain-title`, si es el nombre de un Anime (lo pone el Sitio: puede ser largo o traer signos raros) o si mide menos de **16 px**: por debajo, los trazos de Geist Pixel quedan demasiado finos.
- Las dos van dentro de la app. La única página web propia, la del login que no se pudo completar, lleva la suya incrustada.

Desde el 2026-12-25 el tema oscuro es gris neutro sobre un negro apagado. El dueño lo pidió así: "que el color de modo oscuro sea principal el negro, no ese morado o violeta, me gusta un negro apagado". El azul queda para el acento y las casillas. Los prototipos y las capturas de F1 a F6 llevan el oscuro anterior, y en los README de F2 y F3 los colores oscuros de fondos, bordes y textos son también los de antes. El tema claro no cambió.

| Token | Claro | Oscuro |
|---|---|---|
| Fondo | `#EEF0F4` | `#141414` |
| Superficie (tarjetas) | `#FFFFFF` | `#1E1E1E` |
| Panel de la cuadrícula | `#1B2150` | `#0D0D0D` |
| Tinta | `#161A33` | `#EDEDED` |
| Tinta secundaria | `#4F5570` | `#A8A8A8` |
| Línea | `#C9CDDB` | `#3D3D3D` |
| Acento | `#3346C8` (texto encima `#FFFFFF`) | `#9AA8FF` (texto encima `#141414`) |
| Conectado | `#1F8A57` | `#6FD3A0` |
| Skeleton | `#D5D9E6` (**propuesta**, ver abajo) | `#2E2E2E` |
| Avatar sin foto | `#DDE2FA` (iniciales `#26338F`) | `#363636` (iniciales `#DEDEDE`) |

**Pendiente de confirmar:** los diseños aprobados solo muestran el Skeleton en oscuro. El color claro, `#D5D9E6`, es una propuesta de la implementación y espera el visto bueno del dueño del proyecto.

El panel de la cuadrícula es oscuro en los dos temas, pero azul en el claro y gris en el oscuro. Los rellenos de las casillas no cambian:

| Token | En el tema claro | En el tema oscuro | Texto encima |
|---|---|---|---|
| Texto del panel | `#B9C0E6` | `#BDBDBD` | — |
| Borde de los controles (`--panel-control`) | `#4A5390` | `#666666` | — |
| Casilla descargada | `#3A4690` | igual | `#E8EAF6` |
| Casilla nueva | `#9AA8FF` | igual | `#10132A`; en oscuro, `#141414` |
| Bordes punteados, como el de la que aún no sale (`--episodio-faint`) | `#7E87BF` | `#8C8C8C` | — |
| Casilla apagada (`--episodio-off`) | blanco al 8 % | blanco al 10 % | — |

También son grises en oscuro el título sobre una imagen (`--caption` `#141414`, `--on-caption` `#EDEDED`), el velo tras un panel (negro al 60 %) y la sombra del menú de la cuenta (negro al 50 %).

En el código, todos están en `apps/desktop/src/renderer/src/styles/tokens.css`.

## Reglas

- Radios: 4 px en casillas, 8 px en botones y avisos, 12 px en tarjetas, 999 px en el botón de tema.
  - Excepciones: 3 px en las casillas pequeñas (la leyenda y la cuadrícula vacía de "Estoy viendo") y 6 px en el Skeleton, salvo donde copia la forma de lo que reemplaza.
- Objetivos táctiles de al menos 44 px; foco visible con contorno de 2 px del acento oscuro.
  - Excepciones de F2, donde ese color no se distinguiría de lo que rodea: el botón de la franja en color de acento usa el color de su texto, y la casilla que se elige como Episodio de inicio, `#E8EAF6`.
- El Skeleton pulsa suavemente y se detiene con "reducir movimiento".
- Los textos entre corchetes (`[Tu nombre]`, `[Nombre de la PC]`) son datos reales del Usuario y del Dispositivo.

## Estados que no están en los diseños

La implementación los resolvió con las mismas piezas:

- **Avisos** (error de login, cifrado débil, revocación pendiente): la caja de "Termina de iniciar sesión en tu navegador", sin el punto.
- **Inicio sin conexión**: la cabecera dice "Sin conexión", con el punto hueco en tinta secundaria, y un aviso explica que la app se reconectará sola.
