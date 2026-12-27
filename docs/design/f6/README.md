# Diseños de F6: AnimeAV1 principal y jkanime de respaldo

Diseño para el spec F6 (#37) y su ticket (#38), elegido el 2026-12-25. Ese día el dueño delegó la elección: "Haz tu el prototipo y aprueba el que mas recomiendes". **La eligió Claude; el dueño no revisó las variantes.**

- **`prototipo.html`**: prototipo navegable. Se abre con doble clic. La barra amarilla cambia de escenario y no es parte del diseño. Los datos son inventados.
- **`capturas/`**: cada escenario como imagen, a 1100 × 720, con el mismo número que en la barra. Las que terminan en `-claro` son el tema claro; en `-completa`, con la ventana más alta (1100 × 1180); en `-estrecha`, a 700 × 600.
- **`implementado/`**: los estados principales en la app, con el mismo número y datos de prueba: 01, 08, 09, 13 a 16, 19, 23, 27, 31, 33 y 37. Las terminaciones significan lo mismo que en `capturas/`.

Es referencia visual: la app lo implementa en React con los componentes que ya tiene. Los tokens y las reglas de [`f1`](../f1/README.md), [`f2`](../f2/README.md), [`f3`](../f3/README.md), [`f4`](../f4/README.md) y [`f5`](../f5/README.md) siguen vigentes, salvo lo que aquí se cambia.

## Cómo se eligió

Se compararon tres variantes: cada cosa en su sitio (A), una bandeja con todo lo pendiente (B) y los avisos pegados a cada Anime (C). Se eligió la A por cuatro criterios:

- **Claridad:** un aviso y un botón por causa. B lo repetía en tres sitios, y C repetía el mismo botón en cada Anime.
- **Coherencia con F2 a F5:** la franja da un aviso a la vez, una casilla tiene un solo significado y el panel cambia de contenido sin abrir otro encima.
- **Que las Descargas no parezcan paradas:** la que baja va primero, y se dice que lo demás sigue.
- **Accesibilidad:** un solo orden de lectura y botones con nombres distintos.

Las tres están en la rama `prototype/f6-pantallas`, en `docs/design/f6/variantes/`.

## Estructura

| Pieza | Dónde | Contenido |
|---|---|---|
| Estado de los Sitios | La franja | Solo cuando no es el de siempre: verificación, respaldo, paso de Animes |
| Revisar ahora | La franja, siempre al final | El botón y, si no se puede, por qué |
| Lo que te espera | Descargas, entre la que baja y Fallidas | Un grupo por causa, con su botón y sus casillas |
| Buscar en jkanime | Al final de los resultados | Un botón. Los de jkanime sustituyen a los de AnimeAV1 |
| Fichas | Detalle de Anime, después de los Episodios | Una fila por Sitio, con Cambiar, Quitar o Elegir |
| Elegir la Ficha | En el mismo panel del Detalle | Candidatas de un Sitio, comparadas con la Ficha que ya hay |
| Avisos de un Anime | Detalle, sobre los Episodios | Va atrasado; volver a descargar |

- **No hay selector de Sitio.** Se nombra el Sitio cuando explica algo: una espera, un fallo o de dónde salió un video.
- **Se dice "te espera", nunca "apartado"**, "bloqueado" ni "pausado". En el código es Episodio apartado.
- **El acento pide algo; el tono de aviso dice que algo falló.** Esperar no es fallar: no usa el color de Fallidas.

### Casilla "Te espera"

**Desde F8** es de la familia "Necesita atención", en ámbar, igual que los textos que la acompañan en Estoy viendo, el pie y su detalle: ver [`docs/design/f8/`](../f8/README.md#familias-de-las-casillas). La franja no cambia.

Es un estado nuevo de `Casilla`: el borde de "En cola" y, arriba a la derecha, un cuadro lleno de 8 px con radio de 2 px, el mismo de la franja. Se distingue por la forma y no solo por el color. En la leyenda dice "Te espera"; para los lectores de pantalla, "Episodio 6, Te espera". Se suma a la barra del Episodio de inicio y a las marcas de F4. Sale en Estoy viendo, el Detalle, Descargas y el pie.

En Estoy viendo, la segunda línea del Anime termina con "2 te esperan" en acento (`08`).

## La franja

Un aviso a la vez. El primero que se cumpla:

| # | Situación | Tono | Título | Detalle | Botón | Captura |
|---|---|---|---|---|---|---|
| 1 | Reiniciando (F5) | `busy` | Como en F5 | | | |
| 2 | Sin API | `problem` | "Se perdió la conexión con la API" | "Ves lo último que cargó. La app se reconectará sola." | | `07` |
| 3 | AnimeAV1 pide la verificación | `action` | "AnimeAV1 pide una verificación" | "Mientras no la pases, usamos jkanime." | Pasar verificación | `11` |
| 3 | La piden los dos | `action` | "AnimeAV1 pide una verificación" | "jkanime también. Pasa primero esta: con ella casi nunca hace falta la otra." | Pasar verificación | `49` |
| 4 | La pide jkanime y hay Episodios esperándola | `action` | "jkanime pide una verificación" | "3 Episodios la esperan. Lo demás sigue bajando." Con uno, "1 Episodio la espera." La segunda frase, solo si hay algo bajando o en cola | Pasar verificación | `08`, `24` |
| 4 | La pide jkanime, sin Episodios esperando | `action` | El mismo | "Hace falta para lo que solo está en jkanime. Lo demás sigue con AnimeAV1." | Pasar verificación | `20` |
| 4 | La pide jkanime y AnimeAV1 no está disponible | `action` | El mismo | "AnimeAV1 no responde, así que sin ella no podemos buscar, revisar ni descargar." Si cambió: "AnimeAV1 cambió su página, así que…" | Pasar verificación | `12` |
| 5 | "Revisar ahora" no llegó a la API | `problem` | "No pudimos empezar la Revisión" | "La API no respondió. Inténtalo de nuevo." | | `06` |
| 6 | Revisando aquí | `busy` | "Revisando AnimeAV1", o "Revisando jkanime" cuando lee ese Sitio | "2 de 5 Animes" | | `03` |
| 6 | Revisa otro Dispositivo | `busy` | "Otro Dispositivo está revisando" | "Cuando termine verás aquí lo nuevo." | | `04` |
| 7 | No responde ninguno | `problem` | "AnimeAV1 y jkanime no responden" | "Lo intentaremos otra vez en unos 15 min. Lo que sigues está guardado." | | `13` |
| 8 | AnimeAV1 cambió su página | `problem` | "AnimeAV1 cambió su página: usamos jkanime" | "Hace falta una versión nueva de rice-anime para volver a leerlo." | | `10` |
| 9 | AnimeAV1 no responde | `problem` | "AnimeAV1 no responde: usamos jkanime" | "Volvemos a probar en 12 min. No tienes que hacer nada." | | `09` |
| 10 | Los Animes pasan a AnimeAV1 | `busy` | "Pasando tus Animes a AnimeAV1" | "3 de 12. Puedes seguir usando la app." | | `14` |
| 11 | Versión nueva (F5) | `update` | Como en F5 | | Como en F5 | `48` |
| 12 | Recién terminada | `quiet` | "Revisión terminada" | "La próxima es en 4 h." Durante 1 minuto | | `05` |
| 13 | Nada que contar | `quiet` | "Próxima Revisión en 1 h 50 min" | | | `01` |

- **Si hay una versión nueva, el 8 no sale** y se muestra el 11: actualizar puede ser lo que lo arregle.
- Los textos de F2 para la primera Revisión y la que ya toca siguen igual, en el puesto 13. "La Revisión se canceló: faltó pasar la verificación" ya no sale: la de jkanime no la cancela, y si AnimeAV1 tampoco está, lo dice el 4.
- Los tiempos salen de su constante o del estado: "unos 15 min", "4 h" y "12 min" son ejemplos.
- **Solo el tono `action` rellena el fondo.** Ahí el botón del aviso va relleno, y "Revisar ahora", con borde.

### Revisar ahora

Orden: aviso, su botón si lo hay, "Última Revisión: Hoy, 20:41" y "Revisar ahora". El porqué va debajo de "Última Revisión", y el botón lo apunta con `aria-describedby`.

| Estado | Botón | Porqué | Captura |
|---|---|---|---|
| Disponible | "Revisar ahora" | | `01` |
| Pasaron menos de 15 minutos | Desactivado | "Podrás revisar desde las 23:00" | `02`, `05` |
| Revisando aquí | "Revisando", desactivado | Lo dice el aviso | `03` |
| Revisa otro Dispositivo | Desactivado | "Ya revisa otro Dispositivo" | `04` |
| Sin conexión con la API | Desactivado | "Sin conexión no se puede revisar" | `07` |
| jkanime pide la verificación | **Disponible**: se revisa AnimeAV1 | | `08` |
| La pide jkanime y AnimeAV1 no está disponible | Desactivado | "Antes, pasa la verificación" | `12`, `49` |

"Actualizar", en Descargas, sigue haciendo solo la Sincronización.

## Inicio

- **Últimos agregados**, con AnimeAV1 no disponible: bajo el título, "De jkanime, mientras AnimeAV1 no está disponible." (`09`). No sale si tampoco responde jkanime (`13`).
- **Al terminar el paso a AnimeAV1**, un aviso sobre "Estoy viendo", hasta pulsar "Entendido" (`15`): "Tus Animes ya usan AnimeAV1" "Pasaron 9 de 12, con su Episodio de inicio y su historial. Siguen con jkanime, como antes: El Club de Astronomía No Mira las Estrellas y 2 más. Si alguno sí está en AnimeAV1, ábrelo y elige su Ficha." Si pasaron todos: "Pasaron los 12, con su Episodio de inicio y su historial."
- **"Solo en jkanime"** es una etiqueta con borde: en los resultados, en la fila de Estoy viendo y bajo el título del Detalle. Solo sale si la app ya buscó ese Anime en AnimeAV1 y no está, no porque aún falte buscarlo.

## Búsqueda

El campo dice "Buscar un Anime", sin nombrar el Sitio. Los resultados son siempre de uno solo.

| Situación | Texto | Botón | Captura |
|---|---|---|---|
| Hay resultados de AnimeAV1 | Al final: "¿No es ninguno de estos?" "jkanime tiene Animes que AnimeAV1 no tiene. Puede pedirte una verificación." | Buscar en jkanime | `16` |
| AnimeAV1 no da ninguno | "AnimeAV1 no tiene ningún Anime con “…”. Prueba con menos palabras, o búscalo en jkanime." Debajo, "Puede que esté en jkanime" y el mismo texto | Buscar en jkanime | `17` |
| Buscando en jkanime | Skeletons de las cards. "Buscando en jkanime", solo para lectores | | `18` |
| Resultados de jkanime | "Son de jkanime." | Enlace "Volver a los de AnimeAV1" | `19` |
| jkanime pide la verificación | "jkanime pide una verificación" "Ábrela, resuélvela y volvemos aquí solos, sin que tengas que repetir nada." | Pasar verificación | `20` |
| jkanime no responde | "jkanime no respondió" "El Sitio puede estar caído o tu conexión puede estar fallando. Lo que sigues está guardado y no se pierde." | Reintentar | `21` |
| AnimeAV1 no disponible | "Son de jkanime, porque AnimeAV1 no responde." O "porque AnimeAV1 cambió su página", o "porque AnimeAV1 pide una verificación que falta pasar" | | `22` |
| jkanime no da ninguno | "jkanime no tiene ningún Anime con “…”. Prueba con menos palabras." | | |

"Volver a los de AnimeAV1" muestra los que ya se leyeron, sin buscar otra vez. Una búsqueda nueva empieza en AnimeAV1.

## Descargas

### Te esperan

Capturas: `23`, `24`. No sale si no hay ninguno. Bajo el título:

- Si algo baja o está en cola: "Necesitan algo de ti. Los demás siguen bajando, y estos no cuentan como fallidos."
- Si no: "Necesitan algo de ti. No hay nada más en cola."

| Causa | Texto | Botón |
|---|---|---|
| Verificación, un grupo para todos | "jkanime pide una verificación" "Pásala una vez y siguen solos los 3. En cada Revisión miramos también si ya salieron en AnimeAV1." Con uno, "sigue solo" | Pasar verificación |
| Elegir, un grupo por Anime | "¿Cuál es Los Mil Mares en jkanime?" "Hay varios parecidos y no queremos bajar otro Anime. Al elegirlo sigue solo su Episodio 1124." Con varios, "siguen solos sus 3 Episodios" | Elegir Ficha |

Debajo, las casillas y el nombre de cada Anime, que abre su Detalle. Al pasar la verificación, los Episodios vuelven a la cola y el grupo desaparece.

La Descarga en curso ya nunca espera una verificación: ese estado de F3 se quita. En "Por Anime", la explicación añade "Los que te esperan no la detienen." mientras haya alguno.

### En curso, terminadas y fallidas

| Situación | Texto | Captura |
|---|---|---|
| Buscando el enlace en AnimeAV1 | "Buscando el enlace del video" "Probamos MP4Upload en AnimeAV1. Cada Servidor de video puede tardar hasta 25 segundos." | |
| Buscando en el respaldo | "Buscando el enlace del video" "AnimeAV1 no lo dio. Probamos MP4Upload en jkanime. Cada Servidor de video puede tardar hasta 25 segundos." | `25` |
| Bajando | "143 MB de 310 MB. Quedan unos 35 s. De AnimeAV1, con MP4Upload." | `23` |
| Menos de 10 GB libres | "Queda poco espacio en D:" "Faltan 3,8 GB para llegar a 10 GB libres" "Con menos no empezamos otra Descarga, para no llenarte el disco. Libera espacio y la cola sigue sola." Botón: Comprobar de nuevo | `27` |
| Descargado, también en el Detalle | "Bajó hoy, 20:44, de AnimeAV1 con MP4Upload." Debajo, la dirección del video es un enlace: abre su carpeta con el video seleccionado (pedido el 2026-12-25). Las de antes de F6, si no se sabe el Servidor: "de jkanime" | `28` |
| Solo está doblado | "Solo está doblado" "AnimeAV1 lo tiene doblado y jkanime no lo tiene. La app solo baja la versión subtitulada." Botón: Reintentar | `26` |
| Ningún enlace | "Ningún Servidor de video dio un enlace" "Probamos 2 en AnimeAV1 y 5 en jkanime." Botón: Reintentar | `23` |
| Falló el respaldo | "jkanime no respondió" "AnimeAV1 no tiene este Episodio, y jkanime puede estar caído." Botón: Reintentar | |
| Un Servidor de video falla, quizá solo por ahora | "Falló la conexión con el Servidor de video" "Reintento 2 de 3 en 40 s" "AnimeAV1 solo tiene este Episodio doblado. No tienes que hacer nada." Sin más reintentos, "Pasó en los 4 intentos." Sustituye a "Se cortó la conexión", de F3, que parecía culpar al internet del Usuario | |
| Cualquier Episodio: en la que baja, en Fallidas y bajo las casillas, también en el Detalle de un Anime que no sigue | "Ver en AnimeAV1 o en jkanime": un enlace por cada Sitio donde se conoce su Anime. Abre la página de ese Episodio en el navegador (pedido el 2026-12-25) | |
| Acaba de publicarse | "En cola" "Acaba de salir. Bajará solo a partir de las 13:20, para dar tiempo a que estén todos sus reproductores." Son 30 minutos. En el pie: "Acaba de salir. Bajará a partir de las 13:20". Si no hay nada más en cola, sobre el tablero: "Lo que acaba de salir espera 30 minutos, para dar tiempo a que estén todos sus reproductores." (pedido el 2026-12-25) | |

Si el video cabe en los 10 GB pero no en el disco, sigue el texto de F3.

### El pie

- Con algo en curso: "2 en cola", "3 te esperan", "1 falló", en ese orden (`08`). "Te esperan" va en acento.
- Buscando el enlace: "Buscando el enlace en jkanime".
- Sin nada más que hacer: la casilla del primero que te espera, "6 Episodios te esperan" y "No hay nada más en cola." (`12`). Nunca "Al día".

## Detalle de Anime

### Un Episodio que te espera

| Causa | Texto | Botón | Captura |
|---|---|---|---|
| Verificación | "Episodio 6. Espera la verificación de jkanime" "AnimeAV1 no lo tiene todavía. Al pasarla baja solo, y en cada Revisión miramos si ya salió ahí." | Pasar verificación | |
| Elegir | "Episodio 1124. Espera que elijas la Ficha" "AnimeAV1 no lo tiene, y en jkanime hay varios Animes parecidos." | Elegir Ficha | `29` |

### Avisos sobre los Episodios

| Situación | Texto | Botón | Captura |
|---|---|---|---|
| Va atrasado, con Ficha de jkanime | "AnimeAV1 va atrasado con este Anime" "Esperábamos el Episodio 9 el 21 dic y todavía no lo tiene. En cada Revisión lo buscamos también en jkanime." | | `31` |
| Va atrasado y falta elegirla | El mismo título. "Esperábamos el Episodio 1125 el 21 dic y todavía no lo tiene. Elige cuál es en jkanime y lo buscamos también ahí." | Elegir Ficha | `32` |
| Hay Descargas de una Ficha que ya no está | "2 Episodios salieron de la Ficha que quitaste" (o "que cambiaste") "El 9 y el 10 pueden ser de otro Anime. Al volver a descargarlos, cada archivo se reemplaza cuando el nuevo está entero." | Dejarlos así, Volver a descargar los 2 | `45` |

- Con un Episodio: "1 Episodio salió de la Ficha que quitaste" "El 9 puede ser de otro Anime. Al volver a descargarlo, el archivo se reemplaza cuando el nuevo está entero." y "Volver a descargarlo". Con más de tres: "Del 9 al 14". Si no son seguidos, se nombran todos.
- La oferta sigue al cerrar y abrir el Detalle, hasta que se responda. Cuenta solo las Descargas exitosas de este Dispositivo. Nada se baja sin pulsar.

### Títulos largos

Un título ocupa 3 líneas como máximo sobre su imagen, en los resultados, y 2 en las demás listas. Entero sale al pasar el ratón y arriba del Detalle (pedido el 2026-12-25: uno de 230 letras tapaba la imagen).

### Fichas

Capturas: `30`, `33`, `34`, `35`. Bajo el título, "Lo que publica cada Sitio de este Anime." y, si hay dos, "Si una es de otro, cámbiala o quítala."; si solo está la de jkanime, "El nombre y la portada salen de jkanime."

Una fila por Sitio, en el orden de la lista de Sitios, con portada, nombre del Sitio, título en ese Sitio y una línea. El nombre del Sitio es un enlace: abre en el navegador la página del Anime, donde está su lista de Episodios (pedido el 2026-12-25). Sin Ficha es texto.

| Estado | Línea | Botones |
|---|---|---|
| Emparejada sola | "Episodios del 1 al 12. Emparejada sola." | Cambiar y Quitar, si hay dos |
| Elegida a mano | "Episodios del 1 al 12. La elegiste tú." | Los mismos |
| Aún sin usar | "Todavía no ha hecho falta. Si AnimeAV1 no tiene un Episodio, la buscamos solos." | Elegir |
| Dudosa | "Hay varias parecidas. Elige cuál es." | Elegir, resaltado |
| AnimeAV1 no lo tiene | "No la encontramos. Este Anime sigue con jkanime." | Elegir |
| Quitada, o "No está en…" | "Dijiste que no está aquí." | Elegir |

- **Con una sola Ficha no hay Cambiar ni Quitar:** el Anime se quedaría sin ninguna. Para corregirla se elige antes la del otro Sitio; para dejarlo, está "Dejar de ver".
- Sin conexión con la API los botones se desactivan, y el pie dice "Para seguir, dejar de ver, cambiar una Ficha o pedir una Descarga hace falta conexión con la API." (`35`).
- Cargando: el título "Fichas" y dos skeletons del alto de una fila (`46`).

### Quitar una Ficha

Captura: `44`. "¿Quitar la Ficha de jkanime?" "La app deja de buscar ahí los Episodios de Faro de Sal, y no vuelve a emparejarla sola. Tus archivos y tu historial se conservan." "Puedes elegir otra cuando quieras." Botones: Cancelar, Quitar Ficha.

Para la de AnimeAV1: "El nombre, la portada y los Episodios de Faro de Sal pasan a salir de jkanime, y la app no vuelve a emparejarla sola. Tus archivos y tu historial se conservan."

## Elegir la Ficha

Ocupa el panel del Detalle, como elegir el Episodio de inicio. Se llega desde Descargas, desde un aviso, desde un Episodio o desde "Fichas". De arriba abajo: "¿Cuál es este Anime en jkanime?"; la Ficha que ya hay ("Los Mil Mares" "En AnimeAV1 hay Episodios del 1 al 1124. El último se detectó ayer, 20:51."); un buscador con el título ya escrito, y las candidatas.

Cada candidata lleva portada, título y dirección, que distingue las que se llaman igual. Al elegir una se lee su Ficha y se dice hasta dónde llega. **Ninguna viene elegida.**

| Situación | Texto | Captura |
|---|---|---|
| Buscando | Tres skeletons. "Buscando en jkanime", solo para lectores | `36` |
| Leyendo la elegida | Skeleton de una línea. "Leyendo sus Episodios", solo para lectores | `38` |
| La numeración cuadra | "Episodios del 1 al 1124, igual que en AnimeAV1." | `37` |
| No cuadra | "Episodios del 1 al 24. En AnimeAV1 llega al 1124: puede ser otra temporada." Se puede usar igual | `39` |
| Sin candidatas | "jkanime no tiene ningún Anime con ese nombre. Prueba con menos palabras, o con el nombre original." | `41` |
| Pide la verificación, o no responde | Los mismos avisos que en la búsqueda, en lugar de las candidatas | `40` |
| No se guardó | "No pudimos guardar la Ficha" "La API no respondió. Inténtalo de nuevo." La elegida se conserva | `42` |

- "Cuadra" usa el mismo margen que emparejar sola: 2 Episodios. Si la diferencia no es cero, se dice sin "igual": "Episodios del 1 al 1123. En AnimeAV1 llega al 1124."
- Pie: "Lo que elijas solo te afecta a ti." y Volver, "No está en jkanime" y "Usar esta Ficha". Este último se activa cuando la elegida ya se leyó, y dice "Guardando" mientras guarda.
- **Leer una candidata visita el Sitio.** Se lee cuando lleva 1 segundo elegida, para no visitar cada una al recorrerlas con las flechas, y no se vuelve a leer la que ya se leyó.
- Al guardar se vuelve al Detalle, en "Fichas", y los Episodios que esperaban vuelven a la cola.
- **"No está en jkanime"** también los devuelve a la cola: se prueba lo que queda de AnimeAV1 y, si nada sirve, fallan con su motivo. Si ya había una Ficha de ese Sitio, equivale a quitarla.

### Elegir otra vez el Episodio de inicio

**Desde F8**, "Solo nuevos" se llama "Solo los nuevos" y es una de las dos opciones de arriba, no un botón del pie: ver [`docs/como-funciona.md`](../../como-funciona.md#seguimientos).

Captura: `43`. Sale al pulsar "Usar esta Ficha" si su último Episodio es menor que el de inicio, **antes de guardar nada**. Es el `StartPanel` de F2, con estos textos:

- "La Ficha de AnimeAV1 llega al Episodio 12, y tú empiezas en el 25. Nada cambia hasta que guardes."
- "¿Desde qué Episodio lo descargamos ahora? Pulsa su casilla." Viene elegido el último.
- Pie: "Descarga 1 ya publicado y los que salgan después. Lo que ya tienes no se repite." y Volver, Solo nuevos, "Guardar desde el 12". Con "Solo nuevos": "Solo nuevos: nada de lo publicado, empieza en el 13."

"Volver" regresa a las candidatas, con la elegida. "Guardar" guarda la Ficha y el Episodio de inicio a la vez.

## Notificaciones del sistema

Captura: `47`, con las dos primeras. Solo con la ventana cerrada o detrás de otra, como las de F3.

| Cuándo | Título | Texto | Al pulsarla |
|---|---|---|---|
| Una vez por verificación, no por Episodio | "Hay que pasar la verificación de jkanime" | "3 Episodios la esperan. Lo demás sigue bajando." | Abre la verificación |
| Una vez por Anime | "Elige cuál es Los Mil Mares" | "En jkanime hay varios parecidos, y su Episodio 1124 espera." | Abre la elección de la Ficha |
| Una vez por espera de espacio | "Queda poco espacio en D:" | "Faltan 3,8 GB para llegar a 10 GB libres. La cola sigue sola cuando los haya." | Abre Descargas |

Si ningún Episodio espera la verificación, o la pide AnimeAV1, queda el texto de F2 con el nombre del Sitio: "Pulsa para abrirla. Después seguimos solos."

## Teclado y foco

- **"Revisar ahora" conserva el foco** al desactivarse (`aria-disabled`, como `Button`), y dice "Revisando" sin cambiar de ancho.
- **Al abrir la elección de la Ficha**, el foco va a su título. Tab lleva al buscador, a las candidatas y al pie. Las candidatas son un `radiogroup`: las flechas cambian la elegida.
- **Al volver o guardar**, el foco va al botón que la abrió o, si ya no está, al título de la sección.
- **Escape** cierra el panel, como hoy. En la confirmación de quitar, cancela y deja el Detalle abierto.
- **Al quitar una Ficha**, el foco empieza en Cancelar. Al cancelar vuelve a "Quitar"; al confirmar, va al título "Fichas".
- **Cuando desaparece lo que se pulsó**, el foco va a lo que ocupa su lugar: de "Pasar verificación" en la franja, a "Revisar ahora"; en Descargas, al título "Te esperan" o, si no queda ninguno, al de la vista; de "Buscar en jkanime", a "Son de jkanime".
- Todo título que recibe el foco lleva `tabindex="-1"`.

## Accesibilidad

- La franja usa `role="status"`. El avance ("2 de 5 Animes", "3 de 12") y los minutos no se anuncian cada vez.
- Los fallos usan `role="alert"`; lo leído de una candidata y la inspección de un Episodio, `role="status"`.
- Los botones repetidos dicen a qué se refieren para los lectores: "Cambiar la Ficha de jkanime", "Quitar la Ficha de AnimeAV1", "Elegir Ficha de Los Mil Mares".
- Nada depende solo del color. Los textos nuevos llegan a 4,5:1 en los dos temas, salvo en los botones desactivados.

## Ventana estrecha

Capturas: `08`, `19`, `33`, `37` y `48`, con `-estrecha`. En la franja, "Última Revisión" y "Revisar ahora" bajan juntos a una segunda línea, a la derecha. Lo demás se reparte como en F2 a F5.

## Qué se reutiliza

Los nombres son los de `apps/desktop/src/renderer/src/` al terminar F5. Los comunes pasan a `components/ui` en F6.

| Pieza | Con qué se hace |
|---|---|
| Franja | `StatusStrip` y `StripButton`, con el orden en `stripFor` (`strip.ts`) y los textos en `messages.ts`. "Revisar ahora" va junto a `aside` |
| Avisos que ocupan el lugar de algo | `JkanimeNotice` y `jkanimeProblems`, que pasan a recibir el nombre del Sitio |
| Avisos del Detalle y de Inicio | `Notice`, con uno o dos botones |
| Casilla y leyenda | `Casilla`, `CasillaButton` y `CasillaLegend`, con el estado nuevo |
| Te esperan | Lista como `FallidasList`, dentro de `DescargasView` |
| En curso y pie | `enCursoInfo`, `DescargaEnCursoCard` y `DescargasDock` |
| Motivos de fallo | `falloTitle` (`shared/avisos-descargas.ts`) y `fallos.ts` |
| Fichas y elegir | `AnimePanel` y `SidePanel`; portadas con `AnimeImage`; buscador con el input de `SearchForm` |
| Episodio de inicio | `StartPanel`, en `EpisodioPanel.tsx` |
| Quitar | `ConfirmDialog` con `danger` |
| Botones | `Button`: `primary` para confirmar, `outline` para lo que se pide, `secondary` para lo demás, `quiet` para Quitar, Volver y Dejarlos así |
| Cargas | `Skeleton` |
| Foco | `useModal`, `focusIfLost` y `useFocusOnRemoval` |

**Piezas nuevas:** la etiqueta "Solo en jkanime", la fila de una Ficha y la candidata. En los botones que cambian de texto ("Revisando", "Guardando"), `SteadyButton`.

## Lo que el spec no decía

Decidido al diseñar, sin que el dueño lo haya revisado:

- La notificación "Elige cuál es…". El spec solo pide la de la verificación.
- Cambiar y Quitar no están si el Anime tiene una sola Ficha.
- "AnimeAV1 cambió su página" cede ante una versión nueva, y el aviso de respaldo, ante la Revisión en curso.
- Avisar cuando la candidata elegida numera distinto, lo que obliga a leer su Ficha.
- Qué pasa con los Episodios que esperaban al decir "No está en jkanime".
- El aviso al terminar el paso a AnimeAV1.
