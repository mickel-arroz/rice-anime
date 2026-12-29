# Diseños de F7: Animes nuevos

Diseño para el spec F7 (#57) y su ticket (#58), elegido el 2026-12-25. El dueño está ausente y delegó la elección: "Haz tu el prototipo y aprueba el que mas recomiendes", dicho para F6 y extendido a F7 con "haz lo de F7 igual afk sin mi". **La eligió Claude; el dueño NO revisó las variantes.**

- **`prototipo.html`**: prototipo navegable. Se abre con doble clic. La barra amarilla cambia de escenario y no es parte del diseño. Los datos son inventados.
- **`capturas/`**: cada escenario como imagen, a 1100 × 720, con el mismo número que en la barra. Las que terminan en `-claro` son el tema claro; en `-completa`, con la ventana más alta (1100 × 1180); en `-estrecha`, a 700 × 600.
- **`implementado/`**: los estados que ya están en la app, con el mismo número y datos de prueba: de la 01 a la 03, 05, 06, de la 09 a la 15, 19, 20 y 22; la 28, con todas las [etiquetas](#estado-y-tipo); y de la 29 a la 33, los [relacionados](#relacionados). Estas seis no están en el prototipo. Las hace `apps/desktop/playwright.capturas.config.ts`.

Es referencia visual: la app lo implementa en React con los componentes que ya tiene. Los tokens y las reglas de [`f1`](../f1/README.md) a [`f6`](../f6/README.md) siguen vigentes. **No hay tokens nuevos**, salvo los de [los pétalos](#pétalos-de-cerezo).

## Cómo se eligió

Se compararon tres variantes: una fila baja en la que se decide en la card (A), carátulas grandes con un aspa (B) y una línea que obliga a decidir en el Detalle (C). Se eligió la A por cinco criterios:

- **Poca altura:** ocupa 181 px. Debajo se ve entero el primer Anime de "Estoy viendo" y parte del segundo. B ocupa 293 px.
- **Reconocerlo de un vistazo:** la carátula se ve vertical y entera, con dos líneas de nombre. C la deja en una tira de 44 px.
- **Decidir sin rodeos:** un clic, y el botón dice lo que hace. En C hay que abrir cada Detalle, que puede leer el Sitio; en B, interpretar un icono.
- **Corregir un error:** "Deshacer" sale donde estaba la card y nada se mueve bajo el ratón. En B y C solo se deshace el último.
- **Coherencia:** es la fila de "Estoy viendo", en pequeño.

Lo que cuesta: "No me interesa" se repite en cada card. Las tres están en la rama `prototype/f7-pantallas`, en `docs/design/f7/variantes/`.

## Estructura

**Desde F8**, el que se quita no deja un hueco: se queda su card, difuminada, con un ojo para deshacerlo. Ver [`docs/design/f8/`](../f8/README.md#comportamiento).

| Pieza | Dónde | Contenido |
|---|---|---|
| Animes nuevos | Entre la franja y las dos columnas, a todo el ancho | Título, flechas y una fila de cards |
| Card | En la fila | Carátula y nombre; "No me interesa" |
| Hueco | En el lugar de la card que se quitó | "Quitaste" y su nombre; "Deshacer" |
| Aviso de fallo | Arriba de la columna principal, con los de los Seguimientos | Qué no se guardó, y "Entendido" |
| Avisar de Animes nuevos | Ajustes, entre "Iniciar con el sistema" y "Actualizaciones" | El interruptor |
| Notificación | Del sistema | Una por Revisión como máximo |

- **Solo se ve en la vista "Estoy viendo".** Con una búsqueda abierta (`22`), en Descargas (`23`) y en Dispositivos no se pinta.
- **Sin nada que mostrar no se pinta nada** (`14`): ni al cargar por primera vez, ni si falla, ni si no hay ninguno. Sin skeleton, mensaje ni espacio.
- **Las cards no llevan enlaces a los Sitios.** Están en el Detalle.
- **No se dice** de qué Sitio son, la fecha ni cuántos hay. El tipo, sí: va en una [etiqueta](#estado-y-tipo).

## La sección

Capturas: `01` a `06`.

**Desde F8** cambian las flechas, que ya no son redondas, la forma de la card, "No me interesa", que es un ojo, y el hueco, que ya no existe: ver [`docs/design/f8/`](../f8/README.md#lo-elegido).

| Pieza | Medidas |
|---|---|
| Sección | Relleno vertical de 12 px y una línea de 1 px (`--line`) que la separa de lo de abajo: la de arriba de `.columns`, que ya existe. Lleva la suya arriba, como la franja. Fondo, el de la página |
| Cabecera | 44 px de alto como mínimo, también sin flechas, para que nada salte al quitar cards. Margen lateral de 32 px |
| Título | `h2` "Animes nuevos", 16 px, 700, como "Últimos agregados" |
| Flechas | A la derecha: dos botones redondos de 44 px con 8 px entre ellos, y dentro un ángulo de 16 px con trazo de 2 px |
| Fila | De borde a borde de la ventana, con 32 px de relleno a los lados y 6 px arriba y abajo, que dejan sitio al contorno del foco. 12 px entre cards. Las cards se cortan en el borde de la ventana: así se ve que hay más |
| Card | 300 × 100 px (`min(300px, 100%)` si no cabe), fondo `--surface`, borde de 1 px `--line` y radio de 12 px. Al pasar el ratón, el borde toma `--accent`, como en "Estoy viendo". Una sola no se estira |
| Carátula | 68 px de ancho y todo el alto, pegada al borde izquierdo y recortada por el radio, con `object-fit: cover` |
| Nombre | 14 px, 500, interlineado 1,4, a 11 px del borde de arriba y 14 px de la carátula y del borde derecho. **2 líneas como máximo**, con puntos suspensivos. Entero, al pasar el ratón (`title`) y en el Detalle |
| "No me interesa" | Botón `quiet`, 44 px de alto, pegado abajo. Su texto se alinea con el nombre |
| Hueco | Las mismas medidas, borde de 1 px discontinuo (`--line`) y sin fondo. 14 px de relleno a los lados. "Quitaste" en `--ink-secondary` y debajo el nombre en `--ink`, los dos a 13 px e interlineado 1,5; el nombre, en 2 líneas como máximo. A la derecha, centrado, "Deshacer" (`outline`) |

- **Un nombre de más de 200 letras** se corta como cualquier otro, en la card (`06`) y en el hueco (`10`). La card nunca crece.
- **Sin carátula, o si no carga** (`06`), queda el fondo liso de `AnimeImage` (`--skeleton`), sin icono ni texto.
- **Orden:** del más nuevo al más antiguo, como los da la API.
- **Pulsar la card**, en cualquier parte menos "No me interesa", abre su Detalle (`19`), que no cambia. "Estoy viendo" está ahí, como siempre.

## Flechas y desplazamiento

- **Solo salen si no caben todas** (`04`, `05`). Se comprueba al cargar, al cambiar la lista y al cambiar el ancho de la ventana.
- **En cada extremo, la que no lleva a nada se desactiva** (`01`, `03`) con `aria-disabled`: conserva el foco y sigue a la vista. En medio, las dos funcionan (`02`).
- **Cada pulsación avanza las cards que se ven enteras**, una como mínimo: 3 a 1100 px. La primera queda alineada con el título. Al llegar al final, se alinea la última con el borde derecho.
- Si se pulsa otra vez antes de que termine de moverse, cuenta desde donde iba a parar.
- **El movimiento es suave**; con "reducir movimiento", instantáneo.
- **Gesto lateral y Mayús + rueda:** el desplazamiento nativo de `overflow-x: auto`. La barra se oculta (`scrollbar-width: none`). La rueda normal sigue moviendo la página. Sin imán (`scroll-snap`): peleaba con el foco del teclado.
- **Nunca se mueve sola.** Si llegan Animes nuevos y la fila está al principio, salen a la vista. Si no, la primera card que se veía se queda donde estaba (hay que corregir `scrollLeft`: Chromium no lo hace en horizontal).
- Al volver al Inicio desde otra vista, la fila empieza por el principio.

## "No me interesa" y "Deshacer"

Capturas: `09`, `10`, `11`.

**Desde F8**, donde aquí dice "hueco" está la card difuminada, y "Deshacer" es su ojo abierto: ver [`docs/design/f8/`](../f8/README.md#comportamiento). El plazo y lo demás siguen igual.

1. Al pulsar "No me interesa", la card se cambia **en el momento** por el hueco, sin esperar a la API. Las demás no se mueven.
2. "Deshacer" devuelve la card a su sitio, también en el momento.
3. **La oferta dura 10 segundos** desde el último que se quitó. Al terminar, los huecos se cierran a la vez y sin animación.
4. **La cuenta se para mientras el ratón está sobre la fila o el foco del teclado está en ella** (`:focus-visible`, no el foco que deja un clic), y vuelve a empezar de 10 al salir. Así nada se mueve bajo la mano, y quien va con teclado no pierde la oferta.

- **Varios a la vez:** cada uno tiene su hueco y su "Deshacer" (`10`). El plazo es uno solo para todos.
- **Si era el último** (`11`), la sección sigue a la vista con su hueco, y desaparece entera al terminar la oferta.
- **También termina la oferta** al salir de la vista "Estoy viendo". Abrir un Detalle o Ajustes no la termina, y la cuenta sigue.
- **El descarte no espera a que termine la oferta:** se manda al pulsar. Terminarla solo quita el botón. Si se pulsa "Deshacer" antes de que la API responda, se mandan los dos en orden.
- **Si la lista se actualiza con un hueco a la vista,** el hueco se queda en su sitio, ordenado por la fecha de su Anime.
- **No pide confirmación.** El Anime descartado se puede buscar y seguir.
- **Seguirlo desde el Detalle** lo quita de la sección sin hueco ni "Deshacer" (`20`): para eso está "Dejar de ver".

## Avisos

### Si no se pudo guardar

Capturas: `12`, `13`, `21`. Todo vuelve a como estaba y se dice arriba de la columna principal, en la lista de `Notice` de `HomeScreen` donde ya salen los fallos de los Seguimientos. Lleva "Entendido". Uno por Anime. Si no se ve entero, porque la ventana es pequeña o la página está desplazada, se va hasta él; el pie no lo tapa.

| Qué falló | Qué se ve | Texto |
|---|---|---|
| "No me interesa" | La card vuelve a su sitio | "No pudimos quitar “El Sastre de Nubes: Segunda Temporada” de los Animes nuevos. Inténtalo de nuevo." |
| "Deshacer" | Vuelve el hueco, con otros 10 segundos | "No pudimos deshacerlo: “El Sastre de Nubes: Segunda Temporada” sigue fuera de los Animes nuevos. Inténtalo de nuevo, o búscalo." |
| Seguirlo | La card vuelve a su sitio | El de F2: "No pudimos marcar “…” como “Estoy viendo”. Ábrelo e inténtalo de nuevo." |

- El aviso se quita con "Entendido" o al volver a intentarlo con ese Anime.
- Sale también si ya se cambió de vista: esa lista está en todas.
- El nombre va entero, como en los avisos de F2: uno de 230 letras ocupa 6 líneas y no se corta nada.

### Con la franja

La franja no cambia: la sección no añade avisos a su orden. Convive con cualquiera, porque va debajo: pidiendo la verificación (`16`), con AnimeAV1 sin responder (`17`) y con los avisos sobre "Estoy viendo" (`18`), que siguen en su columna.

### Sin conexión con la API

Captura: `15`. Se ve lo último que cargó y las cards se abren. "No me interesa" y "Deshacer" se desactivan, y junto al título sale "Para quitar uno hace falta conexión con la API." (13 px, `--ink-secondary`). La cuenta de la oferta sigue.

## Teclado y foco

**Orden de Tab**, después de "Revisar ahora": "Saltar a Estoy viendo", flecha anterior, flecha siguiente y, por cada card, la card y su "No me interesa". Después sigue "Estoy viendo".

- **"Saltar a Estoy viendo"** (`08`) existe solo si hay flechas, y se ve solo con el foco del teclado: a principios de temporada, las cards son más de 20 paradas. Es un botón `secondary`, a la derecha de las flechas aunque vaya antes en el orden. Lleva el foco a `<main>`, que ya tiene `tabIndex={-1}`.
- **Al recibir el foco, la card entera queda a la vista** (`07`), también si el foco va a su "No me interesa". Hay que pedirlo (`scrollIntoView({ block: "nearest", inline: "nearest" })` sobre el `li`, con `scroll-padding-inline: 32px` en la fila): Chromium no mueve la fila si ya se ve un trozo. Solo con `:focus-visible`: con el ratón movería lo que se está pulsando.
- **Intro y Espacio** pulsan, como en cualquier botón. Las flechas del teclado desplazan la fila; no se programan.
- **El contorno** es el de siempre: 2 px `--focus`, separado 3 px. El de "No me interesa" va por dentro (−6 px), para no cortarse con la card.

| Qué pasa | Adónde va el foco |
|---|---|
| "No me interesa" | A "Deshacer", en el mismo sitio |
| "Deshacer" | A "No me interesa" de la card que volvió |
| Falló, y el foco seguía en lo que desaparece | A lo que ocupa su lugar: "No me interesa" o "Deshacer" |
| Termina la oferta con el foco en "Deshacer" (solo tras un clic) | A la card siguiente; si no hay, a la anterior; si no queda ninguna, a `<main>` |
| Se cierra el Detalle | A la card que lo abrió. Si ya no está, porque se siguió, igual que en la fila anterior |
| Se cierra un aviso con "Entendido" | Como hoy con los de los Seguimientos |

## Accesibilidad

| Pieza | Rol | Nombre accesible |
|---|---|---|
| Sección | `section` | "Animes nuevos", de su `h2` |
| Fila | `ul` | "Animes nuevos" |
| Card | `button` | El nombre entero del Anime, aunque se vea cortado. La carátula se oculta. Su tipo es la descripción (`aria-describedby`): se lee después |
| Quitar | `button` | "No me interesa: Cero Gravedad" (lo de después de "interesa", solo para lectores) |
| Deshacer | `button` | "Deshacer: Cero Gravedad", igual |
| Flechas | `button` | "Animes nuevos anteriores" y "Animes nuevos siguientes". Al pasar el ratón: "Anteriores" y "Siguientes" |
| Aviso de fallo | `alert` | |

- "Deshacer" se oye al recibir el foco: no hace falta otra región que lo anuncie. La sección tampoco se anuncia al aparecer.
- La card y "No me interesa" son botones hermanos, nunca uno dentro del otro.
- El hueco se distingue por la forma y el texto, no solo por el color. El texto secundario llega a 6,4:1 o más en los dos temas; los botones desactivados quedan fuera de esa regla.
- Todo lo que se pulsa mide 44 px de alto o más.

## Ajustes

Capturas: `24`, `25`, `26`. Una tarjeta más, con la forma de "Iniciar con el sistema": título, `Switch` y una línea. Orden: Carpeta raíz, Esta PC descarga episodios, Iniciar con el sistema, **Avisar de Animes nuevos**, Actualizaciones.

| Estado | Texto |
|---|---|
| Activado (así empieza) | "Cuando salga alguno y la app esté en segundo plano, te lo dice una notificación. Solo vale para esta PC." |
| Desactivado | "Los sigues viendo en el Inicio. Si lo activas, avisará de los que salgan desde ese momento." |
| Mientras se lee | Skeleton de 150 × 30 px en lugar del interruptor, como en "Iniciar con el sistema" |

- **Se puede usar siempre:** sin Carpeta raíz (`26-ajustes-sin-carpeta-completa`), aunque esta PC no descargue y sin conexión con la API.
- El interruptor dice "Activado" o "Desactivado". Es local e inmediato: no pasa por "Guardando" ni tiene aviso de fallo.

## Notificación del sistema

Captura: `27`. Solo con la app en segundo plano. Una por Revisión como máximo.

| Cuántos | Título | Texto |
|---|---|---|
| Uno | "Anime nuevo" | "Cero Gravedad" |
| Dos | "2 Animes nuevos" | "Cero Gravedad y Órbita Baja" |
| Tres o más | "5 Animes nuevos" | "Cero Gravedad, El Sastre de Nubes: Segunda Temporada y 3 más" |

- Los nombres son los de los más nuevos, en el orden de la sección. Cuentan solo los que se avisan esta vez, no todos los de la sección.
- Un nombre muy largo lo corta el sistema. Por eso cuántos son va en el título.
- **Al pulsarla** se abre la ventana en "Estoy viendo", arriba del todo y con la fila al principio. Cierra la búsqueda, Descargas, Dispositivos, el Detalle y Ajustes. Con uno solo tampoco abre su Detalle.

## Ventana estrecha

Capturas: `01`, `06`, `09`, `11`, `12`, `15`, `16` y `26`, con `-estrecha`. La sección no cambia de forma: caben menos cards y las flechas avanzan menos. Por debajo de 680 px, el texto de sin conexión pasa a una línea propia, bajo el título. La card solo se estrecha si la ventana mide menos de 364 px.

## Pétalos de cerezo

Los pidió el dueño el 2026-12-25 (#67): "un background animado en movimiento que haga como diminutas hojas de sakura, del árbol de cerezo, cayendo, pero detrás de todo el contenido […] que sean pequeñas y que no llamen mucho la atención". Tras ver una grabación en el tema oscuro los aprobó: "los petalos estan hermosos, aprobados, recuerda que tambien se debe ver bien en modo claro". Los tonos del claro son posteriores: **el dueño aún no los ha visto**. No están en el prototipo ni en las capturas: nunca caen igual, así que `playwright.capturas.config.ts` los apaga.

- **Dónde:** tras iniciar sesión, en todas las vistas, fijos detrás de todo. No en el login ni mientras carga la sesión. En los dos temas: al cambiarlo, los mismos pétalos cambian de color donde estaban. Con "reducir movimiento" no hay ninguno.
- **Cuántos:** uno por cada 28.000 px² de ventana, 28 en la inicial, y 60 como mucho. Entre 6 y 14 px de largo: los lejanos son más pequeños, tenues y lentos.
- **Cómo caen:** una brisa constante hacia la derecha, y cada 8 a 20 segundos una ráfaga que entra por la izquierda y los va alcanzando. Cada uno se mece, gira y se vuelca a su ritmo: de frente planea, de canto cae.
- **Detrás de un texto o un icono se atenúan** en 36 px, hasta un rosa cercano al fondo, y al alejarse recuperan su color. Con el de siempre, el texto secundario bajaría a 1,2:1 en oscuro. Cada cuarto de segundo se mira dónde hay textos sobre el fondo; los de las cards no cuentan, porque su relleno ya los tapa.

| Token | Claro | Oscuro | |
|---|---|---|---|
| `--petalo-base` | `#D9839D` | `#A8667C` | Donde empieza el degradado del pétalo |
| `--petalo-punta` | `#F0A9BE` | `#E3A5B9` | Donde termina. Entre el 20 % y el 80 % de opacidad, según lo lejos que esté |
| `--petalo-tras-texto` | `#F4D2DC` | `#583141` | Detrás de un texto. Opaco: dos que se cruzan no suman |

Contraste sobre `--petalo-tras-texto`, donde lo mínimo es 4,5:1:

| Tema | Tinta | Tinta secundaria | Acento | Alerta |
|---|---|---|---|---|
| Claro | 12,3:1 | 5,3:1 | 5,3:1 | 4,6:1 |
| Oscuro | 9,3:1 | 4,6:1 | 4,9:1 | 6,5:1 |

**Por qué un lienzo.** Se compararon tres formas de moverlos, con los mismos pétalos: un `<canvas>`, un elemento con `transform` por pétalo y animaciones de CSS. Las de CSS no admiten ráfagas ni atenuarse tras un texto, se repiten, y van a la frecuencia de la pantalla: a 144 Hz gastaban el doble. Con un elemento por pétalo, la página gastaba casi el doble que con el lienzo. El lienzo se limita a 30 imágenes por segundo, que a esta velocidad no se nota.

**Lo que gastan**, medido en la app el 2026-12-25, con la ventana fuera de la vista, en un Ryzen 5 7535HS (12 hilos) con su gráfica integrada y a 144 Hz. En dos mediciones, con la PC ocupada en otras cosas:

| Ventana | | CPU, sobre un hilo | CPU, sobre toda la PC | Gráfica |
|---|---|---|---|---|
| 1100 × 720 | Sin pétalos | menos del 1 % | 0 % | 0 % |
| | Con pétalos | 17 a 23 % | 1,5 a 1,9 % | 3 % |
| 1920 × 1080 | Sin pétalos | menos del 1 % | 0 % | 0 % |
| | Con pétalos | 18 a 26 % | 1,5 a 2,2 % | 5 a 7 % |
| Oculta o minimizada | Con pétalos | menos del 1 % | 0 % | 0 % |

En el tema claro gastan lo mismo.

**Con la ventana oculta, minimizada o en la bandeja no se mueve nada**, y al volver siguen donde estaban. No basta con `document.visibilityState`: Chromium dice que se ve si la app arrancó oculta y, a veces, minimizada. Lo dice el proceso principal (`isWindowShown`).

**Con otro programa delante siguen en movimiento**, en cualquier pantalla y sin el foco. Si otra ventana la tapa del todo (F9):

| Sistema | Qué pasa |
|---|---|
| Windows | Se paran: Chromium pasa la página a `hidden`. Comprobado el 2026-12-29 en Windows 11 con Electron 45: tapada del todo, 0 imágenes por segundo; con una parte a la vista, siguen; al destaparla, continúan. Una ventana transparente de otra app de Electron que la cubra entera también cuenta como taparla |
| macOS | La documentación de Electron dice que también pasa a `hidden`. Sin comprobar |
| Linux | Electron no lo avisa: siguen en movimiento |

Con Playwright no se nota: le dice a la página que siempre se ve. Tampoco con `e2e/offscreen.cjs`, que lo apaga.

El código está en `components/Petalos.tsx` y `petalos/`.

**Desde F8**, Ajustes deja quitarlos y cambiar su tamaño (del 50 al 250 %), cantidad (del 20 al 300 %), velocidad (del 20 al 300 %), transparencia (del 0 al 90 %; la original es el 50 %) y color (cinco preparados u otro cualquiera, con un selector propio: `ui/ColorPopover.tsx`), con una muestra a tamaño real y un botón para volver a los originales. Lo de aquí arriba son los originales. Con otro color, el de detrás de un texto se calcula para no pasar el contraste del original con el fondo (`petalos/colores.ts`), así que los textos se leen igual. Vale para esta PC (`petalos.json`).

## Estado y tipo

**Desde F8**, "En emisión" va en verde y "Finalizado" en rojo, con tokens propios, y las cards de la búsqueda llevan su tipo: ver [`docs/design/f8/`](../f8/README.md#colores). "Solo nuevos" se llama "Solo los nuevos" y es una de las dos opciones que salen al pulsar "Estoy viendo": sus textos son los de `episodio-inicio.ts`.

Los pidió el dueño el 2026-12-25 (#68): saber si un Anime que sigue ya terminó, y si es una serie, una película o una OVA, con etiquetas "que sigan el mismo estilo de mi proyecto". No están en el prototipo. **El dueño aún no ha visto cómo quedaron.** Captura: `implementado/28-etiquetas`.

| Etiqueta | Textos | Color |
|---|---|---|
| Estado | "En emisión" | `--accent`, como "Solo en jkanime" |
| | "Finalizado" | `--ink-secondary`, con borde `--line` |
| Tipo | "Serie", "Película", "OVA", "ONA", "Especial" | `--ink-secondary`, con borde `--line` |

- Es la etiqueta de siempre (`Tag`). Lo que las distingue es el texto; el color solo destaca los que siguen en emisión. **Sin tokens nuevos.**
- **En "Estoy viendo"** van en una línea propia bajo el título: estado, tipo y "Solo en jkanime", que antes iba a la derecha del título. Ahí, tres etiquetas dejaban al nombre sin sitio en una ventana estrecha. Si no caben, pasan a otra línea.
- **En Animes nuevos** solo va el tipo, a 11 px, abajo a la derecha (14 px del borde, 12 px de abajo): enfrente de "No me interesa". La card sigue midiendo 100 px, y la sección, 181.
- **Lo que no se sabe no lleva etiqueta:** si el Sitio no lo dice, si dice algo que la app no conoce o, el estado, si el Anime aún no tiene Episodios.
- **Con dos Fichas** vale lo que diga AnimeAV1 y, si no lo dice, lo de jkanime. Estado y tipo, cada uno por su lado.
- **Uno finalizado no tiene Episodio siguiente:** su card termina en el último, sin la casilla discontinua. Los demás, y los de estado desconocido, siguen igual.
- **"Solo nuevos" en uno finalizado ya no se puede elegir** (el dueño, 2026-12-29): casi nunca sale otro Episodio, y confundía. Sin opciones: el pie dice "Desde el Episodio 5" y qué bajará, y se elige en las casillas. El que ya se seguía así sigue igual: no baja nada y, si su Sitio saca otro, lo detecta y lo baja. Al elegir otra vez su inicio se propone el último. Nunca se nombra un Episodio que no existe:

| Dónde | En emisión | Finalizado |
|---|---|---|
| Al elegirlo | "Solo nuevos: nada de lo publicado, empieza en el 13" | No se ofrece |
| Su card | "Desde el 13. Último conocido: 12, ahora" | "Solo nuevos. Último conocido: 12, ahora" |
| Una casilla del Detalle | "Es anterior al 13, tu Episodio de inicio." | "Sigues solo los nuevos: lo ya publicado no se descarga." |

Al elegir otro inicio, "Descarga 3 ya publicados y los que salgan después" se queda en "Descarga 3 ya publicados".

- **En el Detalle**, desde F9 (el dueño, 2026-12-29), van en dos líneas: arriba, estado, tipo y "Solo en jkanime"; abajo, los géneros. El tipo va ahí en azul (`--accent`), para distinguirse de un género. La línea que no tenga nada no sale.
- **Últimos agregados no lleva estas etiquetas:** el ticket solo las pide en esos dos sitios.

## Relacionados

Los pidió el dueño el 2026-12-25 (#69): saber en el Detalle si un Anime tiene una precuela, una película o una secuela, como una línea de tiempo: "primero colocada la precuela. Después vendría la película y después vendría mi anime actual". Solo los directos: "Que se muestre entonces solo el relacionado directo, no hay problema". No están en el prototipo. **El dueño aún no ha visto cómo quedaron.** Capturas: `implementado/29` a `33`.

| Pieza | Medidas |
|---|---|
| Sección | Al final del Detalle, bajo "Fichas". Es el mismo carrusel de Animes nuevos, de borde a borde del panel, con su línea de arriba, sus flechas y su teclado. `h3` "Relacionados", 16 px |
| Línea | Sobre cada card, un punto de 9 px, su año (13 px) y un trazo de 2 px (`--line`) hasta el siguiente. El trazo es de puntos si no se sabe que el siguiente salió después |
| Card | 140 px de ancho, 12 px entre ellas: carátula de 176 px y, debajo, la relación (12 px, `--ink-secondary`), el nombre (13 px, 500, 3 líneas como máximo) y su [tipo](#estado-y-tipo) |
| Sin carátulas, como en jkanime | 200 px de ancho, solo con el texto. Tampoco la lleva el abierto |
| El Anime abierto | En su lugar. Punto con anillo, año, borde y "Este Anime" en `--accent`. No es un botón |

- **Va al final porque llega tarde:** sale al terminar la lectura, cuando lo guardado ya se está mirando. Más arriba, empujaría las casillas o los botones de las Fichas. El panel reserva el ancho de su barra de desplazamiento, para que tampoco se estrechen si aparece.
- **Orden:** del más antiguo al más nuevo. Los que no tienen fecha, al final. Los que aún no se estrenan no salen.
- **En jkanime, que no da fechas,** van en el orden de su página, con las precuelas delante del abierto y los demás detrás: es lo único que se sabe de cuándo salieron. Se dice junto al título: "Su Sitio no da las fechas: delante van solo las precuelas."
- **La fila empieza por el principio** si ahí ya se ve el abierto. Si no, lo deja en el centro, con el de antes y el de después a los lados (`31`).
- **Lo que no se sabe no se dice:** ni año, ni tipo, ni una relación que no se conoce. **Sin ninguno no hay sección** (`33`), y tampoco si la página no se pudo leer o mientras se elige el Episodio de inicio.
- **La relación** lleva el nombre que le da su Sitio: "Otro" en AnimeAV1 es "Adicional" en jkanime.
- **El tipo en AnimeAV1** no viene en su página: se busca aparte, con una sola visita, y sale cuando llega, en un sitio ya reservado. Si falla, no se dice nada. La búsqueda da 20 como mucho, así que con decenas algunos quedan sin él.
- **Pulsar uno** cambia el Detalle por el suyo, desde arriba y con el foco en "Cerrar". No hay "Volver": el anterior suele estar en su línea. Al cerrar, el foco vuelve a lo que abrió el primero.
- **Accesibilidad:** el nombre de cada botón es el del Anime, y su descripción, la relación, el año y el tipo. El abierto lleva `aria-current`. "Saltar los relacionados", con las flechas, lleva al pie.

## Qué se reutiliza

Los nombres son los de `apps/desktop/src/renderer/src/` al terminar F6.

| Pieza | Con qué se hace |
|---|---|
| Card | `AnimeCard`, con un `layout` nuevo: baja, con la carátula hasta el borde. Es un botón entero, así que "No me interesa" va fuera, en el `li`, colocado encima |
| Carátula | `AnimeImage` |
| Nombre en el hueco | `ShortTitle` |
| "No me interesa", "Deshacer", flechas, "Saltar a Estoy viendo", "Entendido" | `Button`: `quiet`, `outline`, `icon`, `secondary` y `secondary` |
| Aviso de fallo | `Notice` con `failure`, junto a los de `seguimientos.failures`; textos en `messages.ts`, con `closedChangeFailures` |
| Cambio optimista | El de `useSeguimientos`: se guarda, y si falla se dice |
| Interruptor | `Card` y `Switch`, en `AjustesPanel` |
| Notificación | `notify` (`main/notify.ts`) |
| Foco | `focusIfLost` y `useFocusOnRemoval`. `useModal` ya devuelve el foco a la card, salvo si desapareció |
| Marco | `DeskLayout`, encima de la columna principal (`above`). Desde F8, Últimos agregados ocupa toda la columna derecha, a su lado |

**Piezas nuevas:** el carrusel, en `components/ui`, que recibe el título, las cards y los nombres de las flechas, y no conoce los Animes; la sección, que lo usa; y el hueco con "Deshacer".

**Para los e2e:** Playwright deja el ratón donde pulsó, así que la oferta no termina hasta moverlo fuera de la fila.

## Lo que el spec no decía

Decidido al diseñar, sin que el dueño lo haya revisado:

- "No me interesa" está en la card, y no en el Detalle.
- "Deshacer" sale en el hueco, dura 10 segundos, se para con la mano encima y vale para varios a la vez.
- Qué se dice y qué se ve si falla "Deshacer".
- Sin conexión, "No me interesa" se desactiva y se explica junto al título.
- "Saltar a Estoy viendo", para no recorrer todas las cards con el teclado.
- Cuánto avanza cada flecha, y que la fila conserva su sitio cuando llegan nuevos.
- La notificación con varios añade los nombres de los dos más nuevos.
- Para no volver a avisar, cuentan como mostrados todos los de la sección si se pintó con la ventana en primer plano, aunque alguna card quedara fuera de la vista.
- El lugar de "Avisar de Animes nuevos" en Ajustes, y sus textos.
