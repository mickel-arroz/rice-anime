# Diseño de F10: Sitios por prioridad

Aprobado por el dueño el 2026-12-29. [`elegido.html`](elegido.html) lo enseña junto y funcionando: se abre con doble clic, sin conexión. La barra amarilla no es parte del diseño. Los datos son inventados.

Es un prototipo desechable: vale lo que se ve y cómo responde, no su código. Donde este documento y el prototipo no coincidan, manda este documento. Los términos son los de [`GLOSSARY.md`](../../../GLOSSARY.md).

## "Sin sitio disponible"

- **Qué es:** una etiqueta más, con la misma forma que las otras y en ámbar (`--alert`), sin relleno.
- **En "Estoy viendo" y en el Detalle:** la primera, delante del Estado y del Tipo. La card no cambia de sitio ni de aspecto, y no hay casilla del próximo Episodio.
- **En Vistos:** bajo el título, encima de las estrellas.
- **En el Detalle, bajo las casillas:** "No se puede descargar más por ahora.", por qué y "Emparejar a mano".
  - **Caído:** "AnimeAV1 no responde, y ningún otro sitio lo tiene. La app vuelve a probar sola."
  - **Apagado:** "Ninguno de los sitios que usa la app lo tiene ahora. Lo sigue buscando sola." Un Sitio apagado no se nombra.

## El buscador

- **Recorrido:** un recuadro bajo el título con los Sitios activos, por orden, unidos por una línea. Cada uno dice cómo va: cuántos resultados dio, "ninguno", "no responde", "buscando…", "pide verificación" o "sin mirar".
- **El que se ve** lleva el borde y el texto del acento. Uno ya visto es un botón, y al pulsarlo se vuelve a sus resultados sin buscar otra vez. Los demás son solo texto.
- **"Buscar en otros sitios",** a la derecha del recorrido. Sigue por el siguiente y para en el primero con resultados. Cuando ya se miraron todos, desaparece.
- **La verificación no se anuncia antes.** Nunca se dice que un Sitio "puede pedir verificación". Solo si la pide de verdad sale su aviso, con "Pasar verificación", y al pasarla la búsqueda sigue sola.
- **Ventana estrecha:** el recorrido pasa a varias líneas.

## Descartado

- **La etiqueta en la portada, sin color:** llama demasiado la atención para algo que puede durar un rato.
- **Los Animes sin Sitio aparte, al final:** la lista se movería con cada caída.
- **El botón al pie de los resultados:** hay que bajar para verlo.
- **Los resultados de cada Sitio, uno debajo de otro:** la página se alarga.

Las variantes están en la rama local `prototype/f10-pantallas`, en `docs/design/f10/variantes/prototipo.html`.
