# PROTOTIPO DESECHABLE: las pantallas de F6 (#37, #38)

**Pregunta:** con dos Sitios, ¿dónde dice la app de cuál sale cada cosa y qué necesita de ti, sin que las Descargas parezcan paradas?

`variantes.html` se abre con doble clic, sin conexión. La barra amarilla no es parte del diseño: elige la variante (también con las flechas del teclado) y el escenario. El tema se cambia en la cabecera. Los datos son inventados y los botones funcionan. También por URL: `#variante=A|B|C&e=<escenario>&tema=claro|oscuro`; con `&limpio=1` se quita la barra.

| | Lo que espera algo de ti | Qué Sitio se usa | Buscar en jkanime | Las Fichas |
|---|---|---|---|---|
| **A, Cada cosa en su sitio** | Un grupo "Te esperan" en Descargas, entre la que baja y las fallidas; la franja solo pide la verificación | Un aviso en la franja, y solo cuando no es el de siempre | Al final de los resultados; los de jkanime los sustituyen | Una sección al final del Detalle; elegir una ocupa el mismo panel |
| **B, Una bandeja** | "Te toca a ti", encima de cualquier pantalla, con todo junto | Los dos Sitios siempre a la vista en la franja | Dos pestañas | Un diálogo con las dos lado a lado |
| **C, En cada Anime** | Una línea pegada a la fila de cada Anime | Un aviso sobre la columna | Los dos Sitios apilados | Al principio del Detalle, comparadas por casillas |

- **A** no añade zonas nuevas, pero para elegir una Ficha hay que ir a Descargas o al Detalle: desde Inicio solo se ve "te esperan".
- **B** es la que mejor junta lo pendiente, pero empuja la lista en todas las pantallas y repite lo que ya dice Descargas. Los Sitios ocupan la franja aunque no pase nada.
- **C** explica cada espera donde está su Anime, pero repite el botón de la verificación por Anime, y pasarla una vez vale para todos. Las casillas pasan a significar también "este Sitio lo tiene".

Los textos y los estados son los mismos en las tres, salvo los títulos propios de cada una.

## Cómo se genera

`node build.mjs`, sobre el prototipo aprobado de F5 (`docs/design/f5/prototipo.html`), con `comun.js`, `a.js`, `b.js`, `c.js`, `barra.js` y sus estilos. `node build.mjs --final <ruta>` deja solo la A.

## Veredicto (2026-12-25): A

El dueño delegó la elección ese día: "Haz tu el prototipo y aprueba el que mas recomiendes". **La eligió Claude; el dueño no revisó las variantes.**

| Criterio | A | B | C |
|---|---|---|---|
| Claridad: se entiende qué pasa y qué hacer | Un aviso y un botón por causa | Lo mismo dicho en la franja, la bandeja y Descargas | El mismo botón repetido en varios Animes |
| Coherencia con F2 a F5 | Franja con un aviso a la vez, casillas con un solo significado, panel que cambia de contenido | Añade una bandeja y un diálogo sobre el panel | Da otro significado a las casillas |
| Que las Descargas no parezcan paradas | La que baja va primero, y se dice que lo demás sigue | Lo pendiente va antes que lo que baja | Las líneas de aviso pesan más que el avance |
| Accesibilidad | Un orden de lectura, y ningún diálogo sobre otro panel salvo confirmar | Más paradas de teclado antes del contenido, en todas las pantallas | Botones con el mismo nombre en cada fila |

El diseño final está en `docs/design/f6/` de la rama `f6/38`, que se integra en `feat/f6-multisitio`.
