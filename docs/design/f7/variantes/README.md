# PROTOTIPO DESECHABLE: las pantallas de F7 (#57, #58)

**Pregunta:** ¿cómo se ven los Animes nuevos encima de lo que ya sigues, y se decide sobre ellos, sin apartarlo?

`variantes.html` se abre con doble clic, sin conexión. La barra amarilla no es parte del diseño: elige la variante (también con las flechas del teclado, si el foco no está en la fila) y el escenario. El tema se cambia en la cabecera. Los datos son inventados y los botones funcionan. También por URL: `#variante=A|B|C&e=<escenario>&tema=claro|oscuro`; con `&limpio=1` se quita la barra.

| | La card | Flechas | "No me interesa" | "Deshacer" | Alto de la sección |
|---|---|---|---|---|---|
| **A, Fila baja** | Carátula a la izquierda y nombre a la derecha, 300 × 100 | Junto al título | Escrito en cada card | En el hueco del que se quitó, uno por cada uno | 181 px |
| **B, Carátulas** | La carátula entera con el nombre encima, 148 × 212 | Sobre los bordes de la fila | Un aspa en la esquina | Junto al título, solo el último | 293 px |
| **C, Una línea** | Miniatura y nombre, como en Últimos agregados | Bajo el título, a la izquierda de la fila | Solo en el Detalle, junto a "Estoy viendo" | Bajo el título, en lugar de las flechas | 97 px |

- **A** deja a la vista el primer Anime entero de "Estoy viendo" y parte del segundo. Repite "No me interesa" en cada card.
- **B** es la que mejor luce las carátulas, pero ocupa más de la mitad de lo que queda entre la franja y el pie, y un aspa sola no dice si quita la card o el Anime. Con el ratón, dos clics seguidos en el mismo sitio quitan dos.
- **C** es la que menos aparta, pero la carátula queda en una tira de 44 px, y para descartar hay que abrir cada Detalle: a principios de temporada son más de diez visitas al Sitio solo para decir que no.

Los textos y los estados son los mismos en las tres. Lo de Ajustes y las notificaciones no cambia entre ellas.

## Cómo se genera

`node build.mjs`, sobre el prototipo aprobado de F6 (`docs/design/f6/prototipo.html`), con `comun.js`, `a.js`, `b.js`, `c.js`, `barra.js` y sus estilos. `node build.mjs --final <ruta>` deja solo la A.

## Veredicto (2026-12-25): A

El dueño está ausente y delegó la elección: "Haz tu el prototipo y aprueba el que mas recomiendes", dicho para F6 y extendido a F7 con "haz lo de F7 igual afk sin mi". **La eligió Claude; el dueño no revisó las variantes.**

| Criterio | A | B | C |
|---|---|---|---|
| Poca altura, sin apartar "Estoy viendo" (a 1100 × 720) | Un Anime entero y parte de otro | Uno, sin su borde de abajo | Dos y parte de otro |
| Reconocerlo de un vistazo | Carátula vertical de 68 × 98 y dos líneas de nombre | La mejor | Una tira de la carátula |
| Decidir sin rodeos | Un clic, y se lee qué hace | Un clic, con un icono que hay que interpretar | Abrir, leer del Sitio y pulsar |
| Corregir un error | Cada uno en su sitio, y nada se mueve bajo el ratón | Solo el último, y la fila se corre | Solo el último, y desaparecen las flechas |
| Coherencia con F1 a F6 | Como la fila de "Estoy viendo", en pequeño | Como los resultados de una búsqueda | Como Últimos agregados |

El diseño final está en `docs/design/f7/` de la rama `f7/58-diseno`, que se integra en `feat/f7-animes-nuevos`.
