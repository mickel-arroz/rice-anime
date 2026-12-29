# Diseño de F9: Visto

Aprobado por el dueño el 2026-12-29. [`elegido.html`](elegido.html) lo enseña junto y funcionando: se abre con doble clic, sin conexión. La barra amarilla no es parte del diseño: cambia de escenario y de tema. Los datos son inventados.

Es un prototipo desechable: vale lo que se ve y cómo responde, no su código. Donde este documento y el prototipo no coincidan, manda este documento. Los términos son los de [`GLOSSARY.md`](../../../GLOSSARY.md).

## El botón, en el Detalle

- **Dónde:** en su propia fila, debajo de los géneros y encima de la descripción, alineado a la derecha.
- **Sin marcar:** "¿Visto?" y una flecha hacia abajo.
- **Marcado:** un visto bueno, "Visto", las cinco estrellas, el número y la flecha.
- **Aspecto:** borde y texto con el azul de "Solo en jkanime", sin relleno. Tiene que verse como un botón, no como una etiqueta: 34 px de alto, letra de 14 px y esquinas de 8 px. Se puede pulsar en 44 px de alto.
- **Al pasar el ratón y con la ventana abierta:** un tinte del mismo azul al 12 %.
- **En emisión y sin marcar:** no hay botón. El pie dice "Podrás marcarlo como Visto cuando termine: su Sitio dice que sigue en emisión."
- **Visto que volvió a emisión:** el botón sigue, con su Calificación.

## La ventana

Se abre debajo del botón, alineada con su borde derecho. Mide 300 px de ancho.

- **Título**, a la izquierda: "¿Cuántas estrellas le das?" al marcar, y "Tu calificación" si ya es Visto.
- **Estrellas**, centradas: cinco de 36 px, cada una en 48 px. La mitad izquierda da la media. La Calificación mínima es 1.
- **Un clic guarda y cierra.** No hay botón de guardar. Al pasar el ratón, las estrellas enseñan la Calificación que quedaría.
- **Si está en "Estoy viendo"**, al marcar se avisa debajo: "Sale de “Estoy viendo”." y, si los hay, cuántos Episodios de la Cola terminan de bajar.
- **"Quitar de Vistos"**, a la derecha, si ya es Visto.
- **"Ya lo terminé"**, a la izquierda de "Quitar de Vistos", solo si es Visto y además está en "Estoy viendo". Lo saca de "Estoy viendo". Mientras tanto, pulsar una estrella cambia solo la Calificación.

### Quitar de Vistos

La misma ventana pregunta "¿Quitarlo de Vistos?". Dice que se borra la Calificación, y si vuelve a "Estoy viendo", desde qué Episodio. Los botones son "No, dejarlo" y "Sí, quitarlo", este en ámbar.

### Si algo falla

- **No se pudo guardar:** la ventana sigue abierta con la Calificación elegida, y lo dice en ámbar.
- **Sin conexión:** el botón está desactivado, y el pie dice "Sin conexión no se puede cambiar lo que has visto."

### Con teclado y lector de pantalla

- Al abrir, el foco va a las estrellas. Las flechas cambian de media en media, Inicio y Fin van a 1 y a 5, y los números del 1 al 5 eligen esa Calificación. **Intro** guarda.
- **Escape** cierra la ventana sin guardar, no el Detalle. El foco vuelve al botón.
- Las estrellas son un `slider` que se lee "3,5 de 5 estrellas". Marcar, cambiar y quitar se anuncian.

## La lista "Vistos"

En el lugar de "Estoy viendo", como Dispositivos: la abre "Ver vistos", junto a ese título, y se cierra con "Volver a Estoy viendo". Los Últimos agregados siguen al lado. Primero iba debajo, en la misma página (así está en el prototipo); el dueño lo cambió el 2026-12-29, para no alargarla con lo que no siempre se quiere ver.

- **Cada Anime:** su portada, su título, sus estrellas y el número. Al pulsarlo se abre su Detalle.
- **Portada:** del mismo tamaño que en el Detalle, 177 × 252 px, sin estirarse. **Por fila:** las que quepan, y 7 como mucho, centradas en su columna.
- **Cuántos:** todos, sin botón ni páginas, de 20 en 20. Al llegar al último se piden a la API los 20 siguientes, y mientras tanto se ven sus huecos, tantos como vayan a llegar y del tamaño de las cards. Nunca se piden dos tandas a la vez. Si una falla, lo que ya se ve sigue ahí, con "Reintentar" debajo. Las portadas se piden al acercarse a ellas. Lo eligió el dueño el 2026-12-29; antes eran 8 y un botón.
- **Orden:** Últimos marcados, que es el inicial, Mejor calificados o Por nombre.
- **Filtros:** por Calificación (5; 4 y 4,5; 3 y 3,5; menos de 3) y por Tipo. Un filtro activo se avisa con un punto, como en el buscador.
- **Estados:** vacía, cargando, no se pudo cargar y sin resultados con esos filtros.

## En otras pantallas

Un visto bueno, "Visto" y las estrellas, sin borde, en los resultados de la búsqueda, Animes nuevos y Relacionados. Desde ahí no se marca ni se cambia.
