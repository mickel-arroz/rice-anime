# PROTOTIPO DESECHABLE: Dispositivos y segundo plano (#21)

**Pregunta:** ¿dónde viven los Dispositivos, y cómo se ve en el Detalle qué tiene cada uno?

Tres variantes en la misma página, con `#variante=A|B|C`, las flechas del teclado o la barra de abajo:

- **A, Marcas en la casilla:** pantalla Dispositivos en lista, desde el avatar. En el Detalle, la cuadrícula de F3 con una marca por cada otro Dispositivo.
- **B, Tabla por Episodio:** botón en la cabecera; pantalla a todo el ancho con una tarjeta por Dispositivo. En el Detalle, una fila por Episodio y una columna por Dispositivo.
- **C, Cambiar de Dispositivo:** sin pantalla propia, dentro de Ajustes. En el Detalle, pestañas: la cuadrícula muestra un Dispositivo a la vez.

"Iniciar con el sistema", la bandeja y sus avisos son iguales en las tres.

`variantes.html` se abre con doble clic. Se genera sobre el prototipo aprobado de F3 (`docs/design/f3/prototipo.html`) con `node build.mjs`.

**Veredicto (2026-12-24):** A, y además el título de la cabecera lleva a "Estoy viendo". El diseño final está en `docs/design/f4/` de la rama `feat/f4-dispositivos-y-segundo-plano`.
