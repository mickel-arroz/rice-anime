# Cómo funciona por dentro

Lo que hace la app y dónde está el código que lo decide. Es para quien va a cambiarla: para instalarla y usarla basta con el [README](../README.md). El vocabulario está en [`GLOSSARY.md`](../GLOSSARY.md) y las decisiones en [`adr/`](adr/).

## De dónde salen los Episodios

La app usa una lista de Sitios, por prioridad, y elige sola cuál. No hay nada que configurar. Hoy son dos: primero AnimeAV1 y después jkanime. AnimeFLV está escrito, entre los dos, pero apagado.

| Para                       | Primero                                                        | Y después                                                                                                      |
| -------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Buscar un Anime            | En el primero de la lista                                      | En los siguientes, si está caído o si pulsas "Buscar en otros sitios"                                          |
| Encontrar lo nuevo         | En el primero, en cada Revisión, cada 4 horas                  | En los siguientes, con los Animes que no están en él y con los que lleva 2 días atrasados                      |
| Bajar un Episodio          | En los que no piden verificación: a 1080p o, si no hay, a 720p | En los que la piden, si ninguno de aquellos lo da a 720p o más. Lo de menos calidad, solo si no hay nada mejor |
| Todo, si el primero se cae | La app lo vuelve a probar sola                                 | Mientras tanto usa el siguiente                                                                                |

jkanime suele pedir una verificación para comprobar que eres una persona. La app te avisa y solo tú puedes pasarla, con "Pasar verificación". Mientras tanto, los Episodios que la necesitan esperan y los demás siguen bajando.

## La lista de Sitios

Está en `packages/shared/src/constants/sitios.ts` ([ADR 0010](adr/0010-sitios-por-prioridad.md)). `sitiosConocidos` son todos los que la app ha usado, y no se quita ninguno: sin él no se entenderían los datos guardados. `sitiosActivos` son los que se usan, en su orden. La guía para cambiarla es [`guias/sitios.md`](guias/sitios.md).

- Manda la de la API: va en la respuesta al registrar el Dispositivo (`PUT /dispositivo`), que se repite en cada comprobación de la sesión. Dice cuáles, en qué orden y si cada uno es libre. El nombre y las direcciones son siempre los que trae la app.
- La app la recuerda en `sitios-activos.json`, uno por PC, para cuando no haya conexión (`apps/desktop/src/main/sitios/activos.ts`). La que trae ella solo vale hasta que conoce la de la API. Si no conoce ninguno de los que le llegan, sigue con la que tenía.
- Si cambia con la app abierta, se vuelven a cargar las listas y se prueban otra vez los Episodios apartados. Una Revisión en curso se corta y empieza otra con la lista nueva, sin repetir lo que ya leyó.
- En cada petición la app dice qué Sitios conoce (`x-sitios-conocidos`), y la API no le manda nada de los demás: rechazaría la respuesta entera. La 1.2.0 y las anteriores no lo dicen, y cuentan como que conocen AnimeAV1 y jkanime.

## Lectura de los Sitios

La app lee los Sitios en ventanas ocultas. Cada uno tiene su propia sesión. El que no es libre tiene además su propia Verificación anti-bots: pasar una no pasa la otra. Cuando la pide, se abre una ventana para que la resuelvas a mano, o llega una notificación si la app no está delante, y después sigue sola. El porqué está en el [ADR 0002](adr/0002-la-revision-corre-en-el-escritorio.md).

- Se busca en el primero de la lista. Si está caído, sigue sola en el siguiente; si espera la verificación, no. "Buscar en otros sitios" mira los que faltan, por orden, y para en el primero con resultados: si ninguno los tiene, se quedan los que ya se veían (`busqueda.ts`, en la ventana).
- Sobre los resultados sale cada Sitio con lo que dio. Los que se ven son siempre de uno solo, y volver a otro ya mirado no lo visita otra vez.
- Un resultado lleva "Solo en…" si no es del primer Sitio y la misma búsqueda, en todos los demás, no dio ninguno con esa dirección ni ese nombre. Si alguno no se leyó, le quedan páginas por cargar o no dice si las tiene, no se sabe y no se dice. De un Anime que sigues lo sabe la API, que ya lo buscó.
- "Cargar más" lee la página siguiente, solo cuando se pulsa. En AnimeAV1 y en AnimeFLV, que haya otra lo dicen los enlaces de la página. jkanime corta en 30 resultados sin decir si hay más, así que ahí no sale. Lo que llega se añade al final, sin repetir Animes y sin mezclar Sitios: si falla, lo cargado se queda y se ofrece reintentar. Los filtros miran solo lo que ya cargó.
- Los datos de AnimeAV1 vienen en un script, como un literal de JavaScript. Los de AnimeFLV, en variables de otro script. `literal.ts` los lee sin ejecutarlos.

Si un Sitio cambia su página, lo que hay que arreglar es su `reader.ts`, en `apps/desktop/src/main/sitios/`: funciones puras que se prueban con su HTML real ([AnimeAV1](../apps/desktop/src/main/sitios/animeav1/fixtures/README.md), [AnimeFLV](../apps/desktop/src/main/sitios/animeflv/fixtures/README.md), [jkanime](../apps/desktop/src/main/sitios/jkanime/fixtures/README.md)). Ningún test se conecta a ellos: los de la app compilada usan Sitios falsos, con una variable para cada uno (`RICE_ANIME_ANIMEAV1_URL`, `RICE_ANIME_ANIMEFLV_URL`, `RICE_ANIME_JKANIME_URL`), y tampoco preguntan a sitios reales si hay internet (`RICE_ANIME_ONLINE_URL`). Todos tienen su propia lista de activos, así que cambiar la de verdad no los hace fallar: los de Vitest, en `vitest.setup.ts`, y los de la app compilada, con `RICE_ANIME_SITIOS_ACTIVOS`, que leen la API local y la app. Una app instalada ignora todas estas variables.

## Catálogo

Lo leído de los Sitios se guarda en la API, una sola vez para todos los Usuarios ([ADR 0007](adr/0007-catalogo-compartido.md)). Como cualquiera puede escribir en él, el contrato (`packages/shared/src/contract/catalogo.ts`) limita los tamaños y solo acepta Sitios conocidos e imágenes de su propio Sitio. La URL de un Episodio no se sube: la API la saca de su Sitio, su slug y su número, así que no puede llevar a otro.

- Lo que se guarda es una Ficha por Sitio ([ADR 0009](adr/0009-una-ficha-por-sitio.md)): el mismo slug en dos Sitios son dos Fichas, cada una con sus Episodios.
- La página de un Anime en AnimeAV1 o en AnimeFLV trae todos sus Episodios. La de jkanime no: los entrega de 16 en 16, y la app los pide desde esa misma página, uno tras otro y con pausas.
- El Catálogo recuerda cuántos Episodios tenía la lista de cada Ficha la última vez que se leyó completa, y cuál era el último. Con eso, en jkanime se piden solo las páginas que faltan. Si algo no cuadra (menos Episodios que antes, o el último conocido en otro sitio), se lee la lista completa. Una lista que no cuadra con su propio total nunca se guarda.
- Abrir un Detalle, o leer una candidata, solo sube la Ficha si dice algo que el Catálogo no tenga: un Episodio nuevo, otro estado, otra descripción. Si todo sigue igual, no se escribe nada en la base. Los géneros y los relacionados no se guardan.
- Los Episodios se suben por partes, de menor a mayor. La fecha de primera detección la pone la API y no cambia.
- Riesgo aceptado: los Usuarios son de confianza, así que la API no comprueba en los Sitios lo que le suben. Un Usuario podría añadir un Episodio que no existe, y como nada se borra solo, quedaría para todos: con un 99999 falso, "Solo los nuevos" empezaría en el 100000. Se corrige a mano en la base (en Turso, o en `apps/api/local.db`): `delete from episodio where sitio = 'jkanime' and slug = '<slug>' and number = 99999;` y, para que la app relea la lista completa, `update ficha set listed_count = null, listed_last = null where sitio = 'jkanime' and slug = '<slug>';`. Quien ya eligió un inicio posterior al último Episodio tiene que volver a elegirlo.
- Nada se borra del Catálogo: si un Sitio quita un Episodio, sigue guardado. Esa Ficha se lee completa una vez, y después otra vez solo lo que falta.

## Animes en varios Sitios

Lo que se sigue desde otro Sitio pasa al primero de la lista cuando está claro que es el mismo Anime ([ADR 0009](adr/0009-una-ficha-por-sitio.md)). Lo busca la app de cualquier Usuario (`emparejador.ts`), y vale para todos.

- La app visita el primer Sitio de uno en uno, con las pausas de la Revisión y sin coincidir con ella: primero el mismo slug y, si no está, busca el título. No le pide la verificación al Usuario. La API recuerda cada resultado, así que lo interrumpido sigue donde quedó y nadie repite lo que otro ya buscó.
- En los siguientes no se busca de antemano, sino solo si hace falta para bajar un Episodio, si el Anime va atrasado o si se quedó sin ninguno porque los suyos se cayeron o se apagaron.
- La API solo empareja si coincide el slug o el título, sin otro candidato, y si la numeración cuadra: las dos Fichas empiezan en el mismo número y sus últimos Episodios no se separan más de 2 (`packages/shared/src/constants/emparejamiento.ts`). Lo que no empareja se busca otra vez si su lista de Episodios cambia, o a los 7 días (`busquedaValidMs`). Una Ficha que no se puede leer se salta, y se prueba tras la siguiente Revisión.
- Las Fichas de un Anime son un grupo, con una por Sitio como máximo, y se guardan todos sus pares (`apps/api/src/grupos.ts`): si falta la de un Sitio apagado, las otras siguen juntas. Al emparejar dos se unen sus grupos. Si en los dos hay una del mismo Sitio, no se unen y queda como dudoso.
- `apps/api/src/anime.ts` es el único lugar que sabe qué Fichas van juntas, también las que en los Animes nuevos se juntan solo por llamarse igual. Un Anime se muestra, se revisa y se descarga con la del primer Sitio que lo tiene, y el mismo número es el mismo Episodio en todas. Nada de lo registrado cambia de Ficha: si dos Seguimientos resultan ser del mismo Anime, se ve el más antiguo.

## Cuando un Sitio no está disponible

Si el primero no responde o cambió su página, la app sigue con el siguiente. Un Sitio libre que pide la verificación cuenta como que no responde (`sitios/browser.ts`), y al Usuario no se le ofrece pasarla. A uno con verificación solo le falta que la pase, y mientras tanto se usa otro. Lo decide un solo lugar, `apps/desktop/src/main/sitios/sitios.ts`, por el que pasan las lecturas de todos; quien quiera saberlo usa `noDisponible(sitios.getState()[id])`, y si además hay que tratarlo como caído, `isComoCaido` (`apps/desktop/src/shared/sitios.ts`).

- En el primero solo cuenta el inicio: si falla una búsqueda, o la página de un Episodio no responde, se comprueba con él. El de los demás no se visita solo para eso, así que ahí cuenta también la búsqueda. Que falle una Ficha, un Episodio o el horario no es una caída, ni tampoco no tener internet: se comprueba antes de darlo por caído.
- Tras un fallo, el primero no se visita en 15 minutos (`sitioRetryMs`): lo que se le pida termina enseguida con el mismo fallo. "Reintentar", en la búsqueda, el Detalle o al elegir una Ficha, sí lo visita, y si responde ya no está caído. Pasados los 15 minutos la app lo prueba sola leyendo su inicio, y sin pedir la verificación. La otra excepción es lo que faltó de una Revisión: si se repite y vuelve a fallar, el Sitio se prueba al acabar esa espera, que empieza en 1 minuto (`restUntil`, que solo usa `revision-espera.ts`).
- Los demás nunca se prueban solos: se usan siempre que haga falta, y su fallo se olvida a los 15 minutos.
- La búsqueda sigue en el siguiente sin preguntar. Si varios piden la verificación, se ofrece pasar la del que va antes en la lista, sin contar los libres.
- La Revisión lee del siguiente los Últimos agregados y las Fichas que cada Anime tenga ahí. Al volver uno de los que van antes lee en él los Últimos agregados y los Animes que faltaron, ya sin el candado.

## Apagar un Sitio

Se comenta su línea en `sitiosActivos` y se despliega la API. Las apps se enteran en la siguiente comprobación de la sesión, y al quitar el comentario todo vuelve. Los pasos están en [`guias/sitios.md`](guias/sitios.md#apagar-un-sitio).

- No se borra ni cambia nada: qué Fichas forman un Anime se decide al leer, y las del Sitio apagado se dejan fuera (`apps/api/src/vista.ts`). Cada Anime sigue en el siguiente Sitio activo que lo tenga, con sus Seguimientos, Vistos y Calificaciones.
- Los Episodios que solo tenía el apagado siguen en el Detalle, con lo que ya pasó con ellos, y el último de un Seguimiento no retrocede. Pero no entran en la Cola ni se pueden pedir hasta que la Ficha de otro Sitio los tenga (`noDisponibles`).
- Si la lista de Últimos agregados era de él, la app hace la siguiente Revisión sin esperar las 4 horas, y en ella lee los Animes en el siguiente Sitio.
- La API manda aparte esas Fichas (`apagadas`), solo para que la app reconozca lo que ya bajó de ellas: ni se repite ni cambia de carpeta. Nunca se muestran.
- La app no visita un Sitio apagado, y si tenía abierta su verificación la cierra. Solo termina la Descarga que ya estaba bajando; las demás se buscan en los otros Sitios.
- Lo que todavía suba de él una app que no se ha enterado se guarda sin mostrarlo.

## Sin sitio disponible

Es lo que se ve de un Anime que sigues, o de un Visto, cuando todos los Sitios que lo tienen están caídos o apagados. Lo apagado lo sabe la API; lo caído, cada PC. Lo decide un solo lugar, `sinSitioOf` (`apps/desktop/src/shared/sin-sitio.ts`).

- **Lo que ves:** la etiqueta "Sin sitio disponible" en "Estoy viendo", en Vistos y en el Detalle, que explica por qué y ofrece "Emparejar a mano". El Anime no cambia de sitio en la lista, y no se enseña su próximo Episodio. Un Sitio apagado no se nombra; con uno apagado y otro caído se nombra el caído, que es el que puede volver solo.
- **Antes se busca en los demás Sitios activos,** primero lo que sigues y después los Vistos (`emparejador.ts`), con las reglas de siempre: en la duda, no se empareja. La etiqueta sale cuando ya se buscó en todos (`buscadoEn`, de la API) y ninguno lo tiene. No sale si a uno de los suyos solo le falta la verificación, ni por quedarse sin internet.
- **Mientras tanto** no se revisa ni cuenta como atrasado. Puedes dejar de verlo o emparejarlo con otra Ficha.
- **Sus Descargas esperan aparte,** sin gastar reintentos, sin aviso y sin detener la cola. Siguen solas cuando un Sitio vuelve, cuando se encuentra otra Ficha o cuando cambian los Sitios activos.
- **Se quita sola.** Una caída se olvida a los 15 minutos, pero la etiqueta sigue hasta que una lectura diga si el Sitio volvió (`porComprobar`): así no parpadea.

## Últimos agregados

La columna de la derecha sale de la API y nunca visita un Sitio: la lista la lee cada Revisión en la página de inicio del primer Sitio disponible, antes que los Animes seguidos, y reemplaza entera a la anterior. Si no es la del primero de la lista porque no está disponible, la columna lo dice.

- La app la pide al entrar y cuando una Revisión la cambia. El estado de la Revisión dice cuándo se guardó la última, así que también se entera de la que dejó otro Dispositivo antes de cancelar.
- Van en el orden de la página, sin los Episodios que se repiten.
- Todos los Sitios tienen siempre alguno: si no se encuentra ninguno es que cambió su página, y la lista se lee en el siguiente.
- Lo que el Catálogo no tenía se añade. De lo que ya tenía solo se completa lo que faltaba, como la fecha en que se publicó un Episodio, y se pone al día el tipo. Del inicio solo se conoce un Episodio de cada Anime: ni su portada (la imagen es una miniatura), ni su descripción, ni hasta dónde llega su lista.
- De un Anime que solo se conoce así, el detalle dice "Solo conocemos 1 Episodio" si el Sitio falla, y no deja seguirlo hasta leer su lista.

## Animes nuevos

La sección de arriba sale de la API y nunca visita un Sitio: la Revisión lee las Altas en la misma página de inicio que los Últimos agregados, y las sube con ellos (`PUT /revision/inicio`). AnimeAV1 tiene una lista con la fecha de cada una, y AnimeFLV, una sin fechas y con temporadas antiguas: de ella solo cuentan los que marca como estreno o publican su Episodio 1. jkanime no tiene ninguna: mientras lleva la Revisión, son los que publican su Episodio 1.

- Un Anime es nuevo durante 7 días (`animeNuevoMs`) con el reloj de la API: una fecha futura cuenta como la de ese momento. Cuentan desde que su Sitio lo añadió o, si lo anunció antes de tener Episodios, desde que tuvo el primero. Si no dice cuándo, desde que se detectó. La regla está solo en `apps/api/src/animes-nuevos.ts`. Una Revisión suma los suyos a los que ya había, sin cambiarles la fecha, y abrir el Detalle de un Anime antiguo no lo hace nuevo.
- Hasta que no tiene algún Episodio no sale. Para saberlo, la Revisión lee al final, después de lo que alguien sigue, las Fichas que la API le pide (`GET /revision/animes-nuevos`): las de la lista que no tienen ninguno, las que saldrían sin carátula; una sola vez, las que saldrían sin tipo o, en un Sitio libre, sin Estado o sin cuántos Episodios tienen (uno que puede pedir la verificación no se visita solo por eso), así que cada Anime nuevo cuesta como mucho una visita más; y, aunque ya no estén en la lista, las que hacen falta para saber desde cuándo son nuevas. La primera puede leer hasta 20. Si una falla, la Revisión se completa y lo prueba la siguiente.
- Su tipo y su estado son los de su Ficha del primer Sitio que los diga, y sus Episodios, los que se le conocen entre todas. Un Anime cuya Ficha no hizo falta leer puede no tener estado, y no dice cuántos Episodios tiene: solo se conocen los que salieron en los Últimos agregados.
- Que AnimeAV1 deje de traer esa lista no es una caída: se registra, y la Revisión sigue.
- La app los pide en cada Sincronización, cuando una Revisión los cambia y al cambiar un Seguimiento. Los que sigue el Usuario no salen: el que empieza a seguir desaparece al pulsar, y vuelve si no se pudo guardar.

La notificación la decide `apps/desktop/src/main/avisos-animes-nuevos.ts`, con la lista que se carga tras completarse una Revisión, la haga quien la haga: como máximo una por Revisión. Si esa carga falla, espera a la siguiente que salga bien. Lo que llega sin que se complete ninguna se queda para la próxima.

- Cada Dispositivo recuerda, por Usuario (`animes-nuevos-<usuario>-<dispositivo>.json`), las Fichas de los que ya vio, de los que avisó y de los que sigue el Usuario. Con una que conozca, no avisa de ese Anime. Se escribe antes de avisar, y guarda 2000 como máximo (`maxFichasVistas`).
- De un Visto no avisa, aunque sí sale en la lista. Por eso, antes de decidir espera a que carguen los Vistos.
- Con la ventana delante no avisa, y toda la lista cuenta como vista, aunque se esté en otra vista. También lo que llegó sin ella, al volver.
- La primera vez da por visto todo hasta la primera lista tras una Revisión completada, incluida esa: justo después de actualizar a F7 la lista está vacía, y la llena esa Revisión.
- "Avisar de Animes nuevos" (`avisos.json`) es de la PC, sea quien sea el Usuario. Apagado, todo lo que llega se da por visto, y al encenderlo también lo que haya en ese momento: cada Usuario calla la primera lista que le llegue después.

## Seguimientos

- Son de cada Usuario, y la clave de la tabla permite uno solo por Usuario y Anime. Seguir otra vez un Anime ya seguido cambia su Episodio de inicio.
- "Solo los nuevos" guarda el último Episodio no especial más uno; en un Anime sin Episodios es el 1. La API no acepta un inicio posterior a ese. La app no lo ofrece si el Anime está finalizado; la API sí lo admite, porque la 1.1.1 lo manda.
- La app los vuelve a cargar cada vez que comprueba la sesión, así que lo cambiado en otro Dispositivo aparece al volver a la ventana o, como mucho, a los 15 minutos.
- Mientras no se sepa cuál es el último Episodio de la Ficha con la que se ve el Anime, la app no propone ninguno: hay que pulsar una casilla. Si el Usuario pulsó una antes de "Estoy viendo", se propone esa; la que abre la app sola no cuenta.
- Lo que dice cada opción, y lo que enseñan las casillas, sale de `planStart` (`apps/desktop/src/renderer/src/episodio-inicio.ts`), que repite en la app la regla de la Cola de la API: si una cambia, la otra también. Igual con la fecha en que se detectó cada Episodio, contando las otras Fichas de su Anime: `withEarliestDates` (`fichas.ts`, ahí mismo) y `detectedAtOf` (`apps/api/src/anime.ts`). Lo que esté en la carpeta sin registrar no se sabe hasta que se valida, al empezar a seguirlo: por eso el texto avisa de que no se repite.
- "Más reciente" usa lo último entre cuándo salió su último Episodio no especial, que lo dice la API si ninguna de sus Fichas lo tiene sin fecha, y cuándo terminó la última Descarga exitosa en esta PC, aunque su archivo ya no esté. Sin ninguna de las dos fechas, cuenta cuándo se empezó a seguir. No cuenta un video que ya estaba en el disco. Mientras un Episodio se vuelve a descargar, cuenta su Descarga anterior. Se ordena en la app, así que puede ser distinto en cada PC.
- El orden se guarda en esta PC (`orden.json`); los filtros duran hasta cerrar la app.

## Vistos

- Uno por Usuario y Anime, siempre con su Calificación, de 1 a 5 y de media en media: lo comprueban la API y la base. Si dos Fichas marcadas se emparejan después, cuenta la que se calificó más tarde (`isVistoOf`, en `apps/api/src/anime.ts`). Quitar la marca borra los dos y, si guardaban un Seguimiento, vuelve el más antiguo (`isVistoQueGuarda`), que es también el Episodio de inicio que da la lista. Al quitarle una Ficha a un Anime, su Visto pasa a la que sigue, con lo de los dos si había dos, en la misma escritura que su Seguimiento (`leave`, en `apps/api/src/correccion.ts`).
- Solo se marca un Anime Finalizado, con la regla de `estadoOf`; si no lo está, la API responde 409. Si después vuelve a emitirse, sigue siendo Visto.
- Marcar es una sola escritura (`apps/api/src/vistos.ts`): crea el Visto, guarda en él el Episodio de inicio y la fecha del Seguimiento, si lo había, y quita ese Seguimiento desde cualquiera de sus Fichas. Antes de quitarlo, lo que está en la cola de cada Dispositivo vinculado pasa a ser Solicitudes suyas (`keepCola`, en `apps/api/src/descargas.ts`), así que termina de bajar; si una falla, espera a "Reintentar". Repetirlo cambia la Calificación, pero no lo duplica ni olvida desde cuándo se seguía. No borra ningún video.
- Cambiar la Calificación es otra operación (`PATCH`), que no toca nada más y vale también si volvió a emisión. Si otro Dispositivo ya lo quitó de Vistos, la API responde 404, la app lo dice y no lo marca de nuevo.
- Un Visto se puede volver a seguir, y "Dejar de ver" no le quita la marca. "Ya lo terminé" es otra operación (`POST /vistos/<ficha>/terminado`): sale de "Estoy viendo" y pasa a recién marcado, con la Calificación que tenga en la API, aunque la haya cambiado otro Dispositivo. Si otro Dispositivo lo quitó de Vistos, responde 404: no lo marca otra vez ni lo deja de seguir. Solo se ofrece si está finalizado; si no, la API responde 409.
- Quitar la marca (`DELETE`) borra el Visto con su Calificación y, en la misma escritura, vuelve a crear el Seguimiento que se quitó al marcarlo, con su Episodio de inicio y su fecha. Por eso lo que salió mientras tanto cuenta como atrasado y baja, y lo que ya bajó no. Si ya se sigue otra vez, ese Seguimiento no cambia. La API responde con el Seguimiento que queda, y la app hace con él lo mismo que al empezar a seguirlo: antes de descargar, registra lo que ya esté en el disco.
- La app los carga como los Seguimientos: al entrar, en cada Sincronización y después de cada cambio.
- La lista "Vistos" se abre en el lugar de "Estoy viendo", y llega de la API de 20 en 20 (`GET /vistos/tanda`): la API ordena y filtra todos los Vistos, y devuelve solo la tanda. "Por nombre" sigue el orden del español, que SQLite no sabe hacer, así que para ese orden y el de "Mejor calificados" la API lee todas las claves en cada tanda; "Últimos marcados" sale de un índice. "Últimos marcados" usa cuándo se marcó cada uno por primera vez, o cuándo se terminó otra vez: cambiar su Calificación no lo mueve. Los empates de "Mejor calificados" van por nombre, y los que quedan, por su Ficha: siempre igual. Cada Usuario tiene una versión de sus Vistos (`version_de_vistos`), que sube en la misma escritura que cualquier cambio en ellos, también si cambian sus Fichas, su título, su portada, su tipo o su estado. Cada tanda dice de qué versión es y la siguiente la lleva: si ya es otra, la API responde 409 y la app lee otra vez desde el principio los que ya se veían, sin quitarlos mientras. Así no se repite ni falta ninguno (`tandas-de-vistos.ts`). Su orden se guarda en el mismo `orden.json`, y sus filtros también duran hasta cerrar la app.
- Las demás pantallas necesitan reconocer cualquier Visto, y no solo los que ya llegaron. Para eso está `GET /vistos`: todos, pero solo con sus Fichas, su Calificación, cuándo se marcaron y su Episodio de inicio. La app lo guarda en memoria y manda su versión en cada Sincronización. Si no cambió nada, la API responde 304 sin leer los Vistos ni enviarlos, y la lista no pide nada.

## Dispositivos

- La lista llega con cada Sincronización, y "Actualizar" pide una. Si un Dispositivo está activo lo calcula la API al responder: no se guarda.
- Cada instalación empieza con el nombre de red de la computadora. Desde ahí manda el que ponga el Usuario: registrarse otra vez, que se hace en cada Sincronización, solo actualiza el sistema operativo. Por eso, cambiar el nombre de la computadora no cambia el del Dispositivo.
- Cada sesión queda asociada a su Dispositivo cuando este se registra con ella. Desvincularlo (`apps/api/src/desvincular.ts`) marca su fila, revoca esas sesiones y suelta el candado de la Revisión si lo tenía. La fila se queda, con su historial, así que ese id no se puede volver a usar. Una sesión de antes de que existiera la asociación se revoca en la siguiente petición de ese Dispositivo.
- Desde ahí la API responde 401 con `{"reason":"Dispositivo desvinculado"}`. Como la sesión ya no existe, guarda los tokens revocados (`unlinked_session`) para distinguirlo de una sesión caducada. La app descarta el id de ese Usuario, prueba una vez con uno nuevo y, si tampoco vale, vuelve al login. Ese segundo intento solo sirve a quien acaba de iniciar sesión en una computadora que aún no sabía que se desvinculó: entra a la primera, como Dispositivo nuevo.
- Si dos Usuarios comparten la computadora, cada uno tiene su Dispositivo. Empiezan con el mismo id, el de la instalación, y la API los distingue por el Usuario; si uno desvincula el suyo, solo él pasa a otro (`dispositivo.json`). Por eso, al entrar la app pregunta primero quién es y después registra el Dispositivo.
- La cola y el registro que guarda cada Dispositivo (`cola-*.json` y `descargas-*.json`) llevan en el nombre el Usuario y el Dispositivo, para que uno nuevo no herede lo del anterior.

## Revisión

Una sola cada 4 horas para todo el sistema, o antes si alguien pulsa "Revisar ahora". También basta con 15 minutos si los Últimos agregados que se ven no son los de la última Revisión, porque se apagó su Sitio o porque la hizo una versión anterior con uno apagado; a esas versiones no se les adelanta. La API guarda la última y un candado de 30 minutos (`apps/api/src/revision.ts`), y la hace el primer Dispositivo que lo tome (`apps/desktop/src/main/revision.ts`).

- La app pregunta al abrir y, cuando ya toca una, cada 15 minutos hasta que alguien la completa. Antes solo pregunta si cambian los Sitios activos, una vez; si no, solo puede pedirla el Usuario. Mientras revisa otro Dispositivo, mira cada minuto si ya terminó.
- La lleva el primer Sitio disponible. Con el candado, lee en él los Últimos agregados, el horario, si lo publica, y los Animes seguidos que tenga, uno por uno, con 4 segundos de pausa. Después lee en los siguientes, por orden, los que no están en los anteriores. El que no tiene nada que leer no se visita. Si falla el que la lleva, sigue el siguiente. Al final, los Animes nuevos que falten (`revision-lectura.ts`).
- "Revisar ahora", en la franja, pide el candado por otra ruta, que lo concede si pasaron 15 minutos desde la última completada. El límite es de la API y vale para todos los Dispositivos: el estado de la Revisión dice desde cuándo se puede (`manualAt`). Es una Revisión como cualquier otra, y al completarse reinicia las 4 horas. Si se corta por la conexión o por la verificación, se retoma igual, aunque todavía no toque una.
- Cada parte que se sube renueva el candado: una Revisión larga no lo pierde, y si la computadora se apaga queda libre 30 minutos después de lo último que subió. Subir o terminar sin tenerlo responde 409, y la app se detiene.
- Solo una Revisión completada mueve la fecha, y la API no la acepta como completada si no subió los Últimos agregados. Si no se puede leer ningún Sitio, si nadie pasa la verificación en 10 minutos, o al cerrar la sesión o la app, se cancela y suelta el candado.
- Los Sitios que van después del que la lleva no la cancelan. Si falla uno, lo que le quedaba se lee en el siguiente que lo tenga o, si no hay, en la próxima Revisión. Si pide la verificación, la Revisión se completa sin esperarla, y al pasarla se lee lo que faltó, ya sin el candado. Eso no se recuerda al cerrar la app: lo lee la siguiente.
- Si al leer lo que faltó se va internet, no se intenta nada más hasta que vuelva: se mira cada 30 segundos (`revisionInternetMs`). Si falla el Sitio, se espera 1 minuto y cada vez el doble, hasta 15 (`revisionRetryMs`, `revisionMaxRetryMs`), también para probar si volvió. Al salir bien se empieza otra vez desde 1. Si se sabe antes que volvió, no se espera (`revision-espera.ts`).
- Si lo que falla es la API, al subir lo que faltó o a mitad de una pedida a mano, se repite con esa misma espera, y sin internet tampoco se intenta nada hasta que vuelva. Primero se le pregunta a la API, para no visitar un Sitio en vano. Si la sesión ya dice "Sin conexión", se retoma en cuanto vuelva. Si ya toca una Revisión, cuentan los 15 minutos de siempre.
- Con cada Ficha de AnimeAV1 se guarda la fecha prevista de su siguiente Episodio: la del último, que sale en `/horario`, más los días que AnimeAV1 deja entre uno y otro. Si el horario no se puede leer, la Revisión sigue y la fecha guardada no cambia. Si caería después del día en que el Anime termina, no hay fecha prevista. AnimeFLV también publica un horario y una fecha de "próximo episodio", pero de esa no sale la prevista: la sigue enseñando, ya pasada, cuando el Anime terminó. De su horario solo se toma cuándo salió el último Episodio.
- Un Anime va atrasado si pasaron 2 días (`atrasoMs`) de esa fecha y el primer Sitio que lo tiene no tiene el Episodio, o si se saltó un número y el siguiente salió hace 2 días. Si ese Sitio es el último de varios, no cuenta: detrás no hay dónde mirar. La regla está en la API (`apps/api/src/atraso.ts`), y solo cuenta lo que alguien sigue, desde su Episodio de inicio. La Revisión pregunta cuáles son después de leer los seguidos (`GET /revision/atrasados`) y mira en los Sitios siguientes, por orden, hasta el primero que tenga lo que falta: lee ahí su Ficha, o la busca si no la tiene. Si para eso uno pide la verificación no se notifica: lo dice la franja, y al pasarla se lee.
- Lo que alcanzó a leer una Revisión cancelada no se vuelve a leer durante una hora, la retome quien la retome. Lo que leyó una completada sí: "Revisar ahora" lee todos los Animes seguidos. Los Animes llegan en orden al azar, para que uno que falle siempre no deje sin leer a los demás.
- La primera vez que una Revisión espera la verificación, notifica si la app no está en primer plano, aunque ya la hubiera pedido una búsqueda.
- Si falla una sola Ficha la salta, y queda para la siguiente. Para saber si falló ella o el Sitio, lee otra vez el inicio.
- La franja dice cómo están los Sitios, no cómo terminó la Revisión.
- Si algún Sitio se puede leer después de cancelar, la Revisión se reintenta en ese momento. Hasta entonces, cada 15 minutos la app solo prueba.
- Las horas son las de la API. La app las traduce a su reloj, que puede estar mal.

## Descargas

- Qué le toca a cada Dispositivo lo calcula la API (`apps/api/src/descargas.ts`): los Episodios atrasados, si es un Dispositivo descargador, y sus Solicitudes, como los define el [glosario](../GLOSSARY.md). De los atrasados, los de un Anime que ya seguías cuentan solo si se detectaron después de activar "Esta PC descarga episodios"; los de uno que empiezas a seguir después, desde su Episodio de inicio.
- Bajar el Episodio de inicio de un Anime que ya seguías no añade los Episodios detectados antes de activar la descarga: el Seguimiento sigue siendo anterior. Quedan en "Los que faltan", y se piden desde el Detalle.
- La Sincronización va con la comprobación de la sesión: al abrir, cada 15 minutos, al volver a la ventana y con "Actualizar". También se repite al seguir o dejar de ver un Anime y cuando una lectura de un Sitio trae Episodios nuevos. Nunca consulta un Sitio.
- El registro de Descargas es de cada Usuario y Dispositivo, y no depende del Seguimiento: dejar de seguir un Anime no lo borra ([ADR 0004](adr/0004-registro-de-descargas-por-dispositivo.md)).
- Cada Dispositivo baja lo suyo de uno en uno (`apps/desktop/src/main/descargas/`). `gestor.ts` lleva la cola y los estados, `intento.ts` hace cada intento, `resolvedor.ts` saca el Enlace directo escuchando la red del reproductor en una ventana oculta, y `transporte.ts` lo baja.
- Cada video se baja con hasta 4 conexiones a la vez con su Servidor, y con hasta 8 si es MP4Upload, que reparte la velocidad entre ellas (`maxConexiones` y `conexionesPorServidor`; no se cambian desde Ajustes). De un MP4, cada una pide un tramo de 8 MB y lo escribe en su sitio (`transporte-tramos.ts`); de una lista HLS, un segmento por adelantado, y ffmpeg los recibe en orden. Un Servidor que no admite rangos, o que no dice cuánto pesa el video, se baja con una.
- Si una conexión falla habiendo otras, se usa una menos y se sigue, sin gastar un reintento (`conexiones.ts`). Mientras llegue video se recuperan de una en una: 15 s después de un corte, y 1 minuto después de un rechazo (429, 503, 403 o no dar el tramo que se le pide). Lo que cada Servidor admite se recuerda mientras la app siga abierta, también en el reintento y en el Episodio siguiente, para no volver a abrir todas donde ya nos rechazó. Si falla la única que queda, es un fallo pasajero como los demás.
- De HLS se adelantan como mucho 8 segmentos entre todas sus listas, y de 16 MB cada uno: lo adelantado nunca pasa de 128 MB en memoria. Uno que pese más se baja cuando ffmpeg lo pide.
- De dónde se baja un Episodio está en un solo lugar: `searchEnlaces` (`enlaces.ts`). Pesa más que un Sitio sea libre que su orden y que la calidad, y se pasa a lo siguiente solo si lo anterior no dio nada:
  1. 1080p en los Sitios libres, por su orden.
  2. 720p en los Sitios libres.
  3. 1080p en los Sitios con verificación, que no se visitan hasta aquí, aunque ya esté pasada, salvo para seguir una Descarga que quedó a medias en uno.
  4. 720p en los Sitios con verificación.
  5. Lo de menos de 720p, o que no se pudo medir.
- En qué orden se prueban los Servidores de cada Sitio lo dice `descargaPasosOf` (`packages/shared/src/constants/descargas.ts`). Primero va MP4Upload. En jkanime siguen, a la vez, VOE, Streamwish y los propios de jkanime. Los demás casi nunca dan un enlace: solo se prueban si ninguno de aquellos dio 720p o más en los Sitios de su clase, libres o con verificación. Con 1080p no se sigue mirando, y una dirección que ya se probó en un Sitio no se prueba en otro.
- Queda fallida solo si nada sirve en ningún Sitio, y el motivo dice qué pasó en cada uno.
- La Ficha que falta en un Sitio se busca la primera vez que hace falta, y nunca antes (`ficha-en-sitio.ts`). En el primero de la lista no se busca aquí si el Anime ya tiene otra en un Sitio activo: de eso se ocupa el emparejador. Si la coincidencia no es clara no se baja nada de ahí: si nadie más lo da, el Episodio se aparta hasta que el Usuario la elija, en este Dispositivo o en otro, y entonces siguen todos los de ese Anime.
- Lo que ya se encontró no espera al Usuario, aunque sea de menos de 720p: si otro Sitio pide la verificación, o su Ficha ahí es dudosa, se baja eso. Antes se prueban todos los Servidores que se puedan abrir.
- Un Episodio va a la misma carpeta que los demás de su Anime, baje del Sitio que baje. El registro guarda de cuál y con qué Servidor salió, y el Detalle lo dice. Un Sitio apagado no se nombra.
- De AnimeAV1 no se usan su reproductor propio ("HLS") ni Byse (`animeav1UnusedServidores`), ni nunca la versión doblada. De AnimeFLV tampoco Byse (`animeflvUnusedServidores`). Un Episodio que solo está doblado falla a la primera y lo dice.
- `calidad.ts` mide la resolución real. Entre los que llegan a 1080p, a 720p o a ninguna de las dos, manda el orden de los Sitios; en el mismo Sitio, el de más resolución, y a igual resolución, el orden de los pasos. Uno que no se puede medir va detrás de los medidos. Cada uno tiene 60 s para dar el enlace y otros 60 s para medirse: con 0,2 MB/s llegan a tardar 48 s (contando su turno) y 16 s. En cuanto uno da 1080p o más, los que faltan tienen 10 s, solo para que cuente ese orden; pasado ese margen se baja el mejor, y que otro tarde o falle no gasta un reintento. Si luego ese no sirve, se vuelve a preguntar a los que se dejaron. Los que casi nunca dan un enlace no se esperan: si fallan, se sigue sin ellos.
- Si nadie da 1080p, un fallo pasajero (la red, un 5xx, un 429, o que tarde demasiado, aunque su página cargue) no cambia de Servidor: se reintenta con el mismo. Solo se pasa a otro, que puede ser de otro Sitio, si se acabaron los reintentos de ese o si el fallo es definitivo (un 404, o algo que no es video). Ese otro empieza con un archivo nuevo, aunque hubiera uno a medias. Sin más reintentos se esperan hasta 5 minutos más las medidas que falten, para que uno lento no pierda contra otro de menos calidad; pasado ese tiempo se sigue sin él, y uno colgado no detiene la cola.
- Si el Sitio no dice cuánto pesa un Episodio (AnimeAV1 nunca lo dice), un video de un minuto o menos se toma por un anuncio. Uno de hasta 5 minutos (`maxDoubtfulSeconds`) puede ser un aviso de que se eliminó, o un Episodio corto: se compara con lo que duran los demás Episodios de ese Anime en esta PC. Si alguno es largo, se descarta; si son cortos, vale. Sin ninguno con qué comparar, solo se baja si nadie da otro.
- Los reproductores propios de jkanime se abren de uno en uno dentro de la página del Episodio: fuera de ella piden la Verificación anti-bots. Si la piden igual, el Episodio se aparta, como con cualquier página de jkanime. Si uno la vuelve a pedir en la misma Descarga, se sigue sin él; y si los demás no sirven, el motivo lo dice.
- Un Episodio que necesita la Verificación anti-bots se aparta, sin límite de tiempo, y la cola sigue con los demás. No gasta reintentos y conserva lo que llevaba. Con la verificación ya pendiente, los siguientes que la necesiten se apartan sin cargar ese Sitio, y se notifica una sola vez. Al pasarla, vuelven a la cola en su orden natural. Tras cada Revisión completada los apartados se prueban otra vez, por si ya los tiene otro Sitio. No salen del archivo de la cola, así que siguen ahí al reabrir la app.
- Si el reproductor no da el enlace, se le pregunta a yt-dlp, que solo lo busca: no baja nada. Nunca, si la página pide una persona o no se pudo descartar.
- Una lista HLS se une en un MP4 con ffmpeg (`transporte-hls.ts`). ffmpeg solo habla con un relevo en esta PC (`relevo.ts`, `hls.ts`), que baja cada segmento, le quita la imagen con la que algunos Servidores lo disfrazan y detiene la Descarga si falta uno: ffmpeg se lo saltaría sin avisar. El relevo solo sirve direcciones que la app sacó de la lista, después de validar cada una y sus atributos, y corta un segmento de más de 64 MB o una lista de más de 8 MB. Escribe en un archivo que ya abrió FileGuard, sin saber su ruta.
- Un corte no tira lo que lleva una lista HLS: la pausa. El relevo sigue pidiendo ese segmento, y ffmpeg, que no tiene límite de espera, aguarda su respuesta. Sin internet espera a que vuelva, con el mismo aviso que la cola; con internet, insiste hasta 10 minutos con ese segmento, sin contar lo que espera a que haya una conexión libre. Un 403, 404 o 410 la detiene enseguida; si llega después de un corte, el enlace pudo caducar y se pide otro al mismo Servidor. Si se detiene, por eso o al cerrar la app, empieza de nuevo: no se reanuda. El relevo nunca cierra una conexión por estar parada: ffmpeg deja a medio leer el audio mientras espera el video, Windows tiraría el resto y ffmpeg daría por bueno un segmento cortado.
- Un segmento que llega cortado, o que no es un video, se vuelve a pedir aunque el Servidor lo dé por bueno; si llega igual dos veces, es que lo tiene así. Al terminar, `mp4.ts` lee el índice del archivo, sin decodificarlo: cada pista tiene que durar lo que dice su lista, sin huecos de más de 3 s. Si no, es un fallo pasajero y se reintenta con el mismo Servidor; si vuelve a pasar, es que lo tiene así: esa Descarga lo descarta y sigue, sin gastar otro reintento, con el de más calidad de los demás. También se reintenta un MP4 cortado de un Servidor que no dice cuánto pesa.
- En los reproductores la app puede pulsar para que empiece el video, pero nunca en una página que pida demostrar que hay una persona, ni en la duda: ese Servidor se descarta. También el que dice, en español o en inglés, que el video se borró: MP4Upload lo hace con un 200 (`removal`, en `reproductor.ts`). No se le cree si su página cuenta mucho más o trae un video; si el video está vacío, se le dan 10 s para llenarlo.
- Un fallo pasajero se reintenta solo 3 veces con el mismo Servidor, a los 10 s, 40 s y 2 min (`reintentos.ts`). El siguiente tiene las suyas, hasta 9 por Descarga (`maxDescargaRetries`); después la Descarga queda fallida, con su motivo, y vuelve a la cola al completarse una Revisión posterior; si se pidió a mano de un Anime que no sigues, solo al reintentarla. Un archivo ajeno, una ruta demasiado larga, un Episodio solo doblado y uno que no está en ningún Sitio fallan a la primera: esperar unos segundos no los arregla.
- Con menos de 10 GB libres, si el video no cabe o sin la Carpeta raíz la cola espera, sin gastar reintentos: lo mira cada 30 s y al sincronizar. Avisa una vez.
- Sin internet también espera, pero sin notificación: vuelve solo. Se comprueba al fallar algo de la red, preguntando a dos sitios ajenos a las Descargas (`internet.ts`). Si alguno responde, el fallo es del Sitio o del Servidor de video, y sigue su camino normal.
- Una cancelada no vuelve sola. "Reintentar" es una solicitud a la API (`POST /descargas/solicitudes`), que la devuelve a la cola en su orden natural. Lo que falló o se canceló sin conexión se registra antes de pedirlo.
- Pausar y "Descargar ahora" son de este Dispositivo y no escriben en la API: se guardan en `pausa-….json` (`pausa.ts`) y duran aunque se cierre la app. La que está en curso se detiene como al cerrar la app: no gasta un reintento, no se registra, y al reanudarla sigue donde iba si es un MP4 y su Servidor admite rangos; de una lista HLS empieza de nuevo. Con todo en pausa tampoco baja lo que llegue después. "Reanudar todo" reanuda también los que se pausaron de uno en uno.
- "Descargar ahora" pone ese Episodio delante de la cola y lo empieza, sin esperar los 30 minutos de uno recién salido. El que estaba en curso vuelve a la cola, no a la pausa. Con todo en pausa baja solo ese. Si se piden varios, el último va primero. Si espera la verificación o una Ficha, no se ofrece: sin eso no puede bajar.
- La lista de Descargas enseña lo que terminó en los últimos 7 días (`descargasVisiblesDays`), contando desde lo último que pasó con cada Episodio, y siempre lo que sigue en la cola. Es solo lo que se ve: el registro, los archivos y el Detalle no cambian. Un video que se encontró al Validar cuenta desde que se encontró.
- "Descargar también aquí" pide un Episodio que ese Dispositivo no tiene, y "Descargar los que faltan aquí", de una vez, todos los que le faltan de un Anime que sigues. Sirven aunque el Dispositivo no descargue solo, si tiene una Carpeta raíz.
- Todo lo que se pide a mano mira antes si la Carpeta raíz sirve: si no, se abre Ajustes con el motivo y no se pide nada.
- Las Descargas que terminan se guardan en el disco y después se envían juntas, hasta 200 por petición (`maxDescargasPerReport`, a `POST /descargas/terminadas`). Validar puede encontrar cientos de Episodios de una vez, y una petición por cada uno gastaría de más en el plan de la API. Si la API no responde se vuelven a enviar en la siguiente Sincronización, y repetirlas no las duplica. Las que no puede registrar, porque el Catálogo no tiene ese Episodio, las devuelve aparte y no detienen a las demás. `POST /descargas`, que recibe una sola, queda para la 1.0.0.
- "Volver a descargar" es otra solicitud, para uno que ya bajó: reemplaza el archivo cuando el nuevo está entero, y solo si lo creó la app. Si falla o se cancela, la Descarga exitosa y su archivo siguen como estaban. Si falla por un archivo ajeno no vuelve sola a la cola; hay que pedirlo otra vez. Al dejar de seguir un Anime se retiran sus solicitudes, las de todos los Dispositivos del Usuario.
- En cada Sincronización, y al abrir el Detalle, se comprueba que los archivos de las exitosas sigan en su sitio y pesen lo mismo (`comprobacion.ts`). Solo se dice: nada se vuelve a bajar por eso.
- Un archivo a medias (`.part`) solo se sigue con el mismo Servidor, si admite rangos, pesa lo mismo, no cambió su ETag ni su fecha, y el último mega coincide byte a byte. Si no, empieza de cero. De qué video es cada uno se guarda en `descargas-a-medias.json` por su ruta y no por su Ficha, así que se sigue aunque el Episodio pase a tocar desde la de otro Sitio. Si se apagó el Sitio del que bajaba, empieza de cero en otro.
- Algunos AV1 (`av1_nvenc`) traen en cada imagen un código de tiempo mal escrito: quien lee con la tarjeta gráfica, como VLC, los rechaza y sale en negro. Antes de darle su nombre a un MP4 se revisan todas sus imágenes, y cada código malo se convierte en relleno cambiando un byte en su sitio (`codigos-de-tiempo.ts`): sin copia, sin recomprimir y sin tocar los que están bien ni los de HDR. Antes de tocarlo se anota que llegó entero (`completo`), así que si la app se cierra ahí, al reabrirla lo termina sin pedir nada. Un MP4 hecho de fragmentos no se revisa.
- Con varias conexiones, un `.part` tiene huecos, y desde el principio pesa lo que el video entero: su tamaño no dice cuánto se bajó. Por eso ahí se guardan también los tramos que ya tiene, cada 5 s y al detenerse, siempre después de asegurar en el disco lo que cuentan. Al seguirlo se compara el último mega de cada tramo. Uno sin tramos lo dejó una versión anterior, que escribía seguido: vale lo que pesa, salvo que ya pese lo que el video entero; en la duda, empieza de cero.
- La cola se guarda en el Dispositivo: si al abrir la app la sesión responde pero la cola no, sigue con la última que se supo. Si la API no responde nada, no hay sesión y las Descargas esperan a que vuelva.
- Solo `file-guard.ts` escribe en la Carpeta raíz. No borra nada, y solo sobrescribe archivos que creó la app. Antes de crear uno o de cambiarle el nombre lo anota, así que lo reconoce aunque la app muera en medio; uno vacío solo cuenta como suyo si su fecha está a menos de 10 s de lo anotado. Antes de seguir un archivo a medias o de darle su nombre comprueba otra vez que la carpeta no lleve fuera y que el archivo sea el suyo. Node no sabe renombrar dentro de una carpeta ya abierta, así que queda un instante sin cubrir entre la última comprobación y el cambio de nombre.
- Sus operaciones pasan por `archivos.ts`, que hace como mucho dos a la vez: Node busca los nombres de internet en los mismos cuatro hilos, y con todos ocupados la app creería que no hay conexión.

## Episodios sueltos

Son los que el Usuario elige de un Anime, lo siga o no. Se piden desde el Detalle, con "Elegir sueltos" o, uno solo, con "Descargar solo este" en su casilla.

- Se eligen con clic, arrastrando, con Mayús + clic o con el teclado (`apps/desktop/src/renderer/src/sueltos.ts`). Un rango salta los especiales y los que no se pueden elegir: los que ya están descargados o en la cola. Los fallidos, los cancelados y aquellos cuyo archivo falta o cambió sí se pueden.
- "Elegir sueltos" solo sale si la lista del Anime se leyó completa alguna vez.
- Van todos en una petición (`POST /descargas/solicitudes/sueltos`). La API crea una Solicitud por cada uno, en una sola escritura, y salta los que ya están en la cola y los que no están en el Catálogo. No pide que el Anime se siga ni que el Dispositivo descargue solo. Antes, la app se asegura de que la Ficha esté en el Catálogo.
- Con ellos ya en la cola, si el Anime no se sigue, se pregunta si se quiere hacerlo. Digas lo que digas, bajan igual. De uno que ya se sigue, no cambia el Episodio de inicio.
- "Dejar de ver" retira también estas Solicitudes, como las demás de ese Anime.

## Validar lo que ya está en el disco

"Validar" busca en la Carpeta raíz los Episodios de un Anime que sigues y los registra como Descargas exitosas, con su ruta. Sirve sobre todo al reinstalar la app: el Dispositivo es nuevo y su registro empieza vacío ([ADR 0004](adr/0004-registro-de-descargas-por-dispositivo.md)).

- **Cuándo:** con el botón del Detalle, que sale si a esta PC le falta algún Episodio; con "Validar todos", en Ajustes; al elegir una Carpeta raíz que sirve, todos; y al empezar a seguir un Anime, solo ese. Nunca al abrir la app ni en una Sincronización.
- **Qué reconoce** (`episodioOfFile`, en `descargas/nombres.ts`): un video que pese algo y cuyo nombre sea el número del Episodio, solo o detrás de "Episodio" o del título. Son las mismas reglas que ya se usan al descargar, y ante la duda no cuenta. No mira si está entero: uno cortado cuenta como descargado, y se arregla con "Volver a descargar". Cuentan también los especiales y los anteriores al Episodio de inicio.
- **Dónde busca** (`descargas/buscar-videos.ts`): en la carpeta que el Anime ya usaba y en las que llevan el título de cualquiera de sus Fichas. Lo siguiente baja a la que ya usaba, si tiene algo dentro; si no, a la primera que tenga un video suyo.
- **Qué cambia:** solo añade al registro. No visita ningún Sitio, no descarga lo que falta y no toca ningún archivo. Uno en cola, apartado, fallido o cancelado pasa a descargado. No registra otra vez lo que ya bajó, solo corrige dónde está si se había perdido, y no toca la Descarga en curso ni lo que se pidió con "Volver a descargar".
- Necesita la API, que es quien sabe qué Episodios hay y cuáles ya bajaron en este Dispositivo. Sin conexión no valida, y tampoco lo deja pendiente.
- Un video que ya estaba en el disco no dice de qué Ficha salió: la API lo apunta en una de su Anime que tenga ese Episodio.
- `validador.ts` los lleva de uno en uno. El que falla no detiene a los demás; si la que falta es la carpeta, se para y lo dice. Si se elige otra carpeta a la mitad, deja la anterior sin registrar nada más de ella y empieza de nuevo. Al cerrar la app, lo registrado queda y lo demás no sigue solo.
- Al empezar a seguir un Anime, primero se valida y después se le pregunta a la API qué toca: así lo que ya estaba no llega a la cola.

## Bandeja y segundo plano

La app vive en la bandeja del sistema: cerrar la ventana la oculta, y la Revisión, la Sincronización, las Descargas y las notificaciones siguen. Lo decide `apps/desktop/src/main/lifecycle.ts`, que no conoce Electron; la ventana (`main-window.ts`) y el icono (`tray.ts`) son adaptadores.

- Salir es siempre lo mismo, venga del menú de la bandeja, de Cmd+Q, del Dock o de apagar la computadora: se detienen la Sincronización, la Revisión, que suelta su candado, y la Descarga en curso, que sigue la próxima vez. Si algo tarda más de 3 segundos, la app se cierra igual. Windows no espera a nadie al apagarse: puede que el candado no llegue a soltarse, y entonces caduca solo.
- Si se abre la app mientras se detiene, termina de salir y se vuelve a abrir (`app.relaunch`). Una AppImage lo hace de otra forma (`reopenAppImage`, en `appimage.ts`): lo que abre `app.relaunch` no puede montarla.
- En Linux no todos los escritorios muestran iconos de bandeja. La app se lo pregunta por D-Bus (`tray-support.ts`), con `gdbus` o `dbus-send`, al abrir y cada vez que se cierra la ventana. Si no los hay, o no se puede saber, la ventana se minimiza y Ajustes lo explica.
- En los tests el icono nunca sale en la bandeja real (`e2e/tray.cjs`), y `RICE_ANIME_TRAY` decide si la hay. Una app instalada la ignora.

## Actualizaciones

`apps/desktop/src/main/actualizaciones.ts` decide cuándo buscar, qué bajar y cuándo avisar, sin conocer Electron. Solo busca la app instalada: `pnpm dev:desktop` y los tests de `e2e` nunca salen a la red por esto.

| Copia          | Quién busca y baja                 | Al haber una versión nueva                        |
| -------------- | ---------------------------------- | ------------------------------------------------- |
| Windows        | electron-updater                   | La baja, y la instala cuando se pide reiniciar    |
| AppImage       | electron-updater                   | Igual, y reemplaza su propio archivo              |
| macOS y `.deb` | `releases.ts`, en la API de GitHub | Ofrece la página de descarga, que es siempre fija |

- **Nunca reinicia ni instala sin permiso, tampoco al salir.** `autoInstallOnAppQuit` está apagado: instalaría algo que nadie pidió, y un apagado de la computadora podría cortar la instalación a medias.
- Con permiso, primero se hace el cierre ordenado de siempre (`lifecycle.ts`), que detiene la Descarga en curso y la deja en la cola, y solo entonces se instala. Si el instalador ya no está o no arranca, se vuelve a abrir la versión que había. Si arranca y falla después, la app ya está cerrada y hay que abrirla a mano. Si mientras tanto se apaga la computadora, no se instala.
- Las 24 horas se cuentan con el reloj, desde el último intento. Que no haya ningún Release publicado no es un fallo: es estar al día.
- Una AppImage en una carpeta en la que no puede escribir solo avisa. Al actualizarse, si el nombre del archivo lleva la versión, cambia a la nueva: un acceso directo hecho a mano deja de servir.
- Si al volver a abrirse sigue en la versión de antes, la instalación falló: lo dice y ofrece la página de descarga. Esa versión no la vuelve a instalar sola, que acabaría igual; la siguiente, sí.
- Una búsqueda sin respuesta se corta al minuto, y una descarga, a los dos minutos sin recibir nada. electron-updater no pone ningún límite.
- El aviso sale también antes de entrar, en las pantallas de login: si una versión no dejara iniciar sesión, no habría otra forma de instalar la que lo arregla.
- `actualizaciones.json`, en la carpeta de datos, recuerda cuándo se buscó, de qué versión se notificó, para hacerlo una sola vez, y cuál se quiso instalar.

## Iniciar con el sistema

El interruptor de Ajustes hace que la app arranque al iniciar sesión en la computadora, sin mostrar la ventana. Viene apagado, y la app no guarda el valor: se lo pregunta al sistema (`apps/desktop/src/main/autostart.ts`) al abrir Ajustes y al volver a la ventana, porque también se puede desactivar desde el Administrador de tareas o los ajustes del escritorio.

- **Windows:** `app.setLoginItemSettings`, que escribe en `HKCU\...\Run`, con el argumento `--hidden`.
- **macOS:** el mismo ajuste, que ahí no admite argumentos; la app sabe que la arrancó el sistema por `wasOpenedAtLogin`. Si macOS pide permiso, Ajustes lo dice. Solo funciona instalada, y Electron pide que esté firmada y notarizada: sin instalar, macOS arrancaría Electron sin la app, así que no se registra.
- **Linux:** crea `rice-anime.desktop` en `$XDG_CONFIG_HOME/autostart` (`~/.config/autostart`), y al apagarlo lo borra. No toca ningún otro archivo de esa carpeta. Lleva `TryExec`: si la app ya no está, el escritorio lo ignora.

El interruptor sale encendido si el sistema arranca la app, aunque sea con una ruta de antes. Al abrirla, si está encendido y cambió de sitio, se corrige; si está apagado no se toca nada. En Windows, Electron solo enseña lo anotado con la ruta por la que se le pregunta, así que la app recuerda la última en `inicio.json`. macOS anota la app, y no su ruta.

Arrancada así, solo sale el icono de la bandeja. En Linux el escritorio puede tardar en tenerla lista: se le pregunta cada segundo, unas 30 veces, y si no aparece la ventana queda minimizada. Volver a abrir la app a mano siempre muestra la ventana.

Sin instalar, se anota aparte (`rice-anime-dev`) y arranca lo último que se compiló con `pnpm build:desktop`, sin las variables de tu terminal. Los tests nunca tocan el inicio real: usan un doble (`e2e/login-items.cjs`) y, en Linux, una carpeta temporal.

## Iniciar sesión con Google

El login se abre en el navegador del sistema y vuelve a la app por un enlace `rice-anime://`. La última página lo abre cuando ya cargó, dice que se puede cerrar la pestaña y deja un botón por si el navegador no abrió la app. Una página no puede cerrar una pestaña que no abrió ella. Para probarlo con Google de verdad, sigue la [parte A de la guía](guias/configurar-f1.md#parte-a-probar-el-inicio-de-sesión-en-tu-pc). Sin esas credenciales la API lo avisa al arrancar, y la app dice que faltan.

En desarrollo, el enlace de vuelta **solo funciona en Windows**: macOS y Linux solo entregan los enlaces `rice-anime://` a una app instalada. En esos sistemas, sin instalar, la app lo explica en vez de abrir el navegador; entra con la sesión de prueba de `pnpm db:seed`.

En Windows, la app sin instalar se registra para abrir esos enlaces cada vez que arranca, así que queda asociada la última copia del repo que corriste. `RICE_ANIME_SKIP_PROTOCOL=1` lo evita, pero entonces el enlace solo llega si se lo entregas tú; los tests lo usan así. Es la única variable de los tests que también atiende una app empaquetada: solo evita ese registro.

## Cómo se mantiene la sesión

- El token se guarda cifrado en la carpeta de datos de la app (`session.bin`). En Linux, si ningún llavero responde, Electron cifra con una clave fija y pública: la app avisa que el cifrado es débil.
- En Windows, Chromium crea la clave de ese cifrado la primera vez que se abre la app, y tarda 10 segundos en escribirla. Si la app se cerraba de golpe antes, la sesión guardada ya no se podía leer. Por eso, si la clave no está, la app se abre antes a sí misma, sin ventana, solo para crearla y salir (`clave-de-cifrado.ts`). Son unas décimas de segundo, y solo esa vez.
- Con la app abierta, también en la bandeja, la sesión se comprueba cada 15 minutos y al volver a la ventana, como mucho una vez por minuto. Si falla, se intenta otra vez a los 2 segundos sin cambiar lo que se ve, y solo si también falla dice "Sin conexión". Mientras la API no responda se prueba cada minuto, también cuando la app abre sin conexión. Cada comprobación son seis peticiones, la de la sesión, la de los Seguimientos, la de los Vistos, la de los Animes nuevos, la de los Dispositivos y la de lo que le toca a ese Dispositivo, aunque no descargue solo: con la app siempre abierta, unas 600 al día de las 100.000 del plan gratuito de Workers, y unas pocas más por la Revisión y por cada Descarga.
- Si cierras sesión sin conexión, el token pasa, dentro del mismo archivo, a la lista de sesiones cerradas. No sirve para entrar: la app solo lo usa para revocar esa sesión en la API en cuanto puede.
- Si al cerrar sesión no se puede escribir el archivo, la app lo borra y sigue intentando escribirlo mientras esté abierta. Con el disco fallando y la API sin responder hasta que cierras la app, quedan dos límites: si el archivo se borró, esa sesión ya no se revoca sola; si tampoco se pudo borrar, al reabrir la app sigue iniciada.
- Un archivo dañado, o de un formato anterior, lleva al login.

## El registro local

Si la app gasta de más o pierde la conexión, queda anotado en esta PC para averiguar después qué pasó (`apps/desktop/src/main/registro-local.ts`). Está siempre activo, no tiene pantalla ni ajuste, y nunca se envía.

Son dos archivos en la carpeta de datos: `%APPDATA%\rice-anime` en Windows, `~/Library/Application Support/rice-anime` en macOS y `~/.config/rice-anime` en Linux. `registro-local.jsonl` es el actual. Al llegar a 4 MB pasa a ser `registro-local.anterior.jsonl` y reemplaza al que hubiera: entre los dos no pasan de 8 MB, y cubren al menos los últimos días de uso.

Cada línea es un JSON, con la hora en UTC y la versión de la app:

```json
{"hora":"2026-12-29T10:01:00.000Z","version":"1.2.0","procesos":[{"tipo":"Browser","cpu":3.1,"memoria":182},{"tipo":"GPU","cpu":12.4,"memoria":140}]}
{"hora":"2026-12-29T10:01:20.000Z","version":"1.2.0","corte":"empieza","clase":"tiempo agotado"}
{"hora":"2026-12-29T10:03:20.000Z","version":"1.2.0","corte":"termina"}
```

- **`procesos`**, cada minuto. `cpu` es la media desde la línea anterior, en % de un núcleo: 100 es un hilo al máximo. `memoria`, en MB, es la RAM que ocupa. `tipo` lo da Electron: `Browser` es el proceso principal, `Tab` cada ventana, también las ocultas de los Sitios, `GPU` la que dibuja, y `Utility` los servicios de Chromium, como la red. ffmpeg y yt-dlp no salen: no son procesos de Electron.
- **`corte`**, cuando la app da por perdida la conexión con la API y cuando deja de estarlo: porque volvió, porque se cerró la sesión o porque se salió de la app. La hora de inicio es la del segundo intento fallido. Si la app se cierra de golpe, el corte se queda sin su final.
- **`clase`**: `sin internet`; `tiempo agotado`, la API no respondió en 5 segundos; o `error de la API`, respondió mal o no se llegó a ella habiendo internet. Falta si el fallo fue de esta PC, o si la app se cerró antes de saberlo.

Un hueco sin líneas es que la app estaba cerrada, la computadora suspendida o el disco no dejaba escribir. Lo que no se pudo escribir se pierde, y al minuto se vuelve a probar.

No lleva nombres de Animes, rutas, direcciones, identificadores, datos del Usuario ni el texto de los errores. Para añadir algo, tiene que seguir siendo así: un test lo comprueba.

Para ver en PowerShell, con la hora de tu PC, cuándo gastó un proceso más de medio núcleo:

```powershell
Get-Content "$env:APPDATA\rice-anime\registro-local*.jsonl" | ConvertFrom-Json | ForEach-Object {
  $linea = $_
  $linea.procesos | Where-Object cpu -gt 50 |
    Select-Object @{ n = "hora"; e = { ([datetime]$linea.hora).ToLocalTime() } }, tipo, cpu, memoria
} | Sort-Object hora
```

Y los cortes:

```powershell
Get-Content "$env:APPDATA\rice-anime\registro-local*.jsonl" | ConvertFrom-Json | Where-Object corte |
  Select-Object @{ n = "hora"; e = { ([datetime]$_.hora).ToLocalTime() } }, corte, clase | Sort-Object hora
```

## Dónde escribe la app

En la Carpeta raíz y en su propia carpeta de datos, con estas excepciones, que no pasan por FileGuard porque solo gobierna las Descargas:

| Qué                                     | Dónde                                                                                    | Quién              |
| --------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------ |
| Inicio con el sistema                   | `$XDG_CONFIG_HOME/autostart/rice-anime.desktop`                                          | Los dos de Linux   |
| [Enlaces `rice-anime://`](instalar.md#linux)       | `$XDG_DATA_HOME/applications/rice-anime-appimage.desktop`                                | AppImage           |
| La versión nueva, mientras se actualiza | `%LOCALAPPDATA%\rice-anime-updater`, o `$XDG_CACHE_HOME/rice-anime-updater` (`~/.cache`) | Windows y AppImage |
| El propio programa, al actualizarse     | La carpeta del programa, o el archivo de la AppImage                                     | Windows y AppImage |

Además, al asociarse a los enlaces, el sistema lo anota: en el registro en Windows, y en `~/.config/mimeapps.list` en Linux.
