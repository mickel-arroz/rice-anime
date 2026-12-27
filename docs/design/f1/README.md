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

Desde el 2026-12-25 el tema oscuro es gris neutro sobre un negro apagado. El dueño lo pidió así: "que el color de modo oscuro sea principal el negro, no ese morado o violeta, me gusta un negro apagado". El azul queda para el acento y las casillas. Los prototipos y las capturas de F1 a F6 llevan el oscuro anterior, y en los README de F2 y F3 los colores oscuros de fondos, bordes y textos son también los de antes. El tema claro lo cambió [F8](../f8/README.md): página blanca con Niebla suave, sin azul marino, y grises neutros en los textos.

| Token | Claro | Oscuro |
|---|---|---|
| Fondo | `#FFFFFF` | `#141414` |
| Superficie (tarjetas) | `#F5F7FA` | `#1E1E1E` |
| Panel | `#EEF1F6` | `#0D0D0D` |
| Tinta | `#0F0F0F` | `#EDEDED` |
| Tinta secundaria | `#595959` | `#A8A8A8` |
| Texto del panel | `#595959` | `#BDBDBD` |
| Línea | `#CDD4E4` | `#3D3D3D` |
| Borde de un control, y de una casilla sin nada (`--control`) | `#8A8A8A` | `#757575` |
| Acento | `#2438D6` (texto encima `#FFFFFF`) | `#9AA8FF` (texto encima `#141414`) |
| Conectado | `#1F8A57` | `#6FD3A0` |
| Skeleton | `#E2E6F0` | `#2E2E2E` |
| Avatar sin foto | `#E2E6F0` (iniciales `#3D3D3D`) | `#363636` (iniciales `#DEDEDE`) |

Los colores de las familias de casillas, de En emisión y de Finalizado están en [F8](../f8/README.md#colores): `--casilla-downloaded`, `--casilla-on-the-way`, `--casilla-attention`, `--casilla-off`, `--en-emision` y `--finalizado`.

El título sobre una imagen es igual en los dos temas (`--caption` `#141414`, `--on-caption` `#EDEDED`). El velo tras un panel es negro al 38 % en claro y al 60 % en oscuro, y la sombra del menú de la cuenta, al 20 % y al 50 %.

El icono de la app conserva el azul de la marca, `#3346C8`: no cambia con el acento.

En el código, todos están en `apps/desktop/src/renderer/src/styles/tokens.css`.

## Reglas

- Radios: 4 px en casillas, 8 px en botones y avisos, 12 px en tarjetas. Ningún botón es redondo, salvo la foto de perfil.
  - Excepciones: 3 px en las casillas pequeñas (la leyenda y la cuadrícula vacía de "Estoy viendo") y 6 px en el Skeleton, salvo donde copia la forma de lo que reemplaza.
- Objetivos táctiles de al menos 44 px; foco visible con contorno de 2 px del acento.
  - Excepciones de F2, donde ese color no se distinguiría de lo que rodea: el botón de la franja en color de acento usa el color de su texto, y la casilla que se elige como Episodio de inicio, el de la tinta.
- El Skeleton pulsa suavemente y se detiene con "reducir movimiento".
- Los textos entre corchetes (`[Tu nombre]`, `[Nombre de la PC]`) son datos reales del Usuario y del Dispositivo.

## Estados que no están en los diseños

La implementación los resolvió con las mismas piezas:

- **Avisos** (error de login, cifrado débil, revocación pendiente): la caja de "Termina de iniciar sesión en tu navegador", sin el punto.
- **Inicio sin conexión**: la cabecera dice "Sin conexión", con el punto hueco en tinta secundaria, y un aviso explica que la app se reconectará sola.
