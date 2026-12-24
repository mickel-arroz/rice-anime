# PROTOTIPO DESECHABLE: dónde vive Descargas (#14)

**Pregunta:** ¿dónde vive Descargas en la Mesa única?

Tres variantes en la misma página, con `#variante=A|B|C`, las flechas del teclado o la barra de abajo:

- **A, Pie y pantalla:** barra fija abajo; pantalla con listas por estado.
- **B, Tablero por Anime:** entrada en la franja; pantalla a todo el ancho, una fila de casillas por Anime.
- **C, Columna fija:** Descargas en la columna derecha, alternando con Últimos agregados. Sin pantalla aparte.

`variantes.html` se abre con doble clic. 

**Veredicto (2026-12-24):** A, con el tablero de B en lugar de las listas "En cola" y "Recientes". El diseño está en `docs/design/f3/` de la rama `feat/f3-descargas`.

Para volver a generarlo: `node build.mjs <geist-mono-latin-wght-normal.woff2> variantes.html`.
