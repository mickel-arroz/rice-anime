# rice-anime

App de escritorio que sigue los animes que un **Usuario** está viendo en uno o varios **Sitios** y descarga sus **Episodios** nuevos en sus **Dispositivos**.

## Catálogo

**Sitio**:
La web de la que la app saca los **Animes** y sus **Episodios**, como AnimeAV1, AnimeFLV o jkanime.
_Avoid_: fuente, proveedor, página

**Sitio activo**:
Un **Sitio** que la app usa. Todos juntos forman una lista ordenada por prioridad, y cada **Anime** usa el primero que lo tiene.
_Avoid_: habilitado, encendido

**Sitio apagado**:
Un **Sitio** que la app conoce pero no usa ni muestra. Lo que se guardó de él se conserva, y vuelve si se activa otra vez.
_Avoid_: desactivado, eliminado; no es lo mismo que uno caído, que falla y se vuelve a probar solo

**Sitio libre**:
Un **Sitio** que no pide la **Verificación anti-bots**. Si empieza a pedirla, cuenta como caído.

**Sitio con verificación**:
Un **Sitio** que puede pedir la **Verificación anti-bots**. En las **Descargas** se prueba después de todos los libres.

**Sitio principal**:
El primero de los **Sitios activos**. No es siempre el mismo: cambia con la lista.

**Sitio de respaldo**:
Cualquiera de los demás **Sitios activos**. La app recurre a ellos, por orden, cuando los anteriores no pueden dar algo.
_Avoid_: secundario, alternativo

**Anime**:
Una serie, una película o cualquier otra obra de las que dice su **Tipo**, con una **Ficha** por **Sitio** como máximo.
_Avoid_: serie (salvo como **Tipo**), show, título

**Tipo**:
Qué es un **Anime** según su **Sitio**: Serie, Película, OVA, ONA o Especial. Si no lo dice, o dice otro, no se muestra ninguno.
_Avoid_: categoría, formato, género

**Estado**:
Si se espera otro **Episodio** de un **Anime** según su **Sitio**: En emisión o Finalizado. Uno sin ningún **Episodio** no tiene estado. Uno finalizado se sigue revisando, y su **Seguimiento** no cambia.
_Avoid_: terminado, concluido, completo, status

**Relacionado**:
Un **Anime** que el **Sitio** de otro nombra en su página, y qué es para él: su precuela, su secuela, un resumen… Solo los directos: la tercera temporada puede no nombrar a la primera. En el Detalle van en una línea de tiempo.
_Avoid_: saga, franquicia, temporadas, recomendado

**Ficha**:
Lo que un **Sitio** publica de un **Anime**, identificada por su slug en ese **Sitio** (no por su título).
_Avoid_: entrada, publicación

**Emparejar**:
Decir que las **Fichas** de varios **Sitios** son el mismo **Anime**. Corregir a mano la de uno no cambia las demás.
_Avoid_: enlazar, vincular, fusionar

**Sin sitio disponible**:
Cómo está un **Anime** con **Seguimiento** o **Visto** al que ningún **Sitio** puede darle nada, porque todos los que lo tienen están caídos o apagados. No lo está si solo falta que el **Usuario** pase una **Verificación anti-bots**.
_Avoid_: huérfano, perdido

**Episodio**:
Una entrega numerada de un **Anime**. Con el mismo número, es el mismo en todos los **Sitios**.
_Avoid_: capítulo, cap

**Episodio especial**:
Un **Episodio** cuyo número no es entero (por ejemplo 6.5). No es un **Anime** de **Tipo** Especial. No cuenta como **Episodio atrasado**.
_Avoid_: OVA, extra

**Catálogo**:
Las **Fichas** y los **Episodios** sacados de los **Sitios**, guardados una sola vez y compartidos por todos los **Usuarios**.
_Avoid_: base de animes, índice

**Últimos agregados**:
La lista pública de un **Sitio** con los **Episodios** publicados más recientemente.
_Avoid_: estrenos, novedades, recientes

**Alta**:
Un **Anime** que un **Sitio** acaba de sumar a los suyos, tal como lo encuentra la **Revisión**. Puede no tener ningún **Episodio** todavía, y entonces no es un **Anime nuevo**.
_Avoid_: agregado, añadido, estreno

**Anime nuevo**:
Un **Anime** que ya tiene algún **Episodio** y que un **Sitio** añadió, o que tuvo el primero, hace 7 días o menos.
_Avoid_: estreno, novedad, recién agregado

**Descartar**:
Decir que un **Anime nuevo** no interesa. Deja de salir entre los Animes nuevos de ese **Usuario**, en todos sus **Dispositivos**, y se puede deshacer. En la interfaz es "No me interesa".
_Avoid_: ocultar, bloquear, eliminar

**Servidor de video**:
Un servicio que aloja el video de un **Episodio** y que un **Sitio** muestra en un reproductor.
_Avoid_: reproductor, host, mirror

**Enlace directo**:
La URL del archivo de video (o de su lista HLS) que se obtiene a partir de un **Servidor de video**.
_Avoid_: link de descarga, URL del reproductor

## Usuarios y dispositivos

**Usuario**:
Una persona que inicia sesión en la app con su cuenta de Google.
_Avoid_: cuenta, perfil

**Dispositivo**:
Una instalación de la app en una computadora, vinculada a un **Usuario**, que puede cambiarle el nombre y **desvincularla**. La interfaz, y el código que la sirve, llaman "esta PC" al Dispositivo en el que se está.
_Avoid_: PC (salvo "esta PC"), máquina, equipo, cliente

**Desvincular**:
Quitar un **Dispositivo** desde otro del mismo **Usuario**: se cierran sus sesiones y deja de recibir **Descargas**, pero su historial se conserva. Es definitivo: si se vuelve a entrar desde esa computadora, es un **Dispositivo** nuevo. Del **Dispositivo** en el que se está se sale con "Cerrar sesión".
_Avoid_: eliminar, borrar, revocar (salvo las sesiones)

**Dispositivo descargador**:
Un **Dispositivo** que tiene activado el ajuste "Esta PC descarga episodios".
_Avoid_: PC principal, servidor

**Dispositivo activo**:
Un **Dispositivo** que habló con la API en las últimas 24 horas.
_Avoid_: en línea, conectado

**Carpeta raíz**:
La carpeta que un **Dispositivo** eligió para guardar sus descargas; la app solo escribe dentro de ella.
_Avoid_: directorio de descargas, ruta destino

## Seguimiento y descargas

**Seguimiento**:
La marca de que un **Usuario** está viendo un **Anime**, con su **Episodio de inicio**. En la interfaz se muestra como "Estoy viendo".
_Avoid_: lista, watchlist, favorito, "Estoy viendo" (fuera de la interfaz)

**Episodio de inicio**:
El primer **Episodio** de un **Seguimiento** que la app descarga sola; el **Usuario** lo elige al seguir el **Anime** y puede cambiarlo después.
_Avoid_: episodio base, punto de partida

**Visto**:
La marca de que un **Usuario** ya vio un **Anime**, siempre con su **Calificación**. Solo se pone si su **Estado** es Finalizado, y se conserva si vuelve a emisión. Ponerla quita su **Seguimiento**; quitarla lo devuelve como estaba. Si después lo sigue otra vez, tiene las dos cosas, y quitar una no cambia la otra. Es del **Anime** entero, no de cada **Episodio**, y no dice si está descargado.
_Avoid_: terminado, completado, finalizado (es un **Estado**), historial

**Calificación**:
Las estrellas que un **Usuario** da a un **Visto**: de 1 a 5, con medias. Es solo suya, se puede cambiar, y se va con la marca.
_Avoid_: puntuación, nota, rating, valoración

**Episodio atrasado**:
Un **Episodio** no especial de un **Seguimiento**, desde su **Episodio de inicio**, que le toca descargar a un **Dispositivo descargador**: allí no tiene una **Descarga exitosa** ni una cancelada, y se detectó después de que ese **Dispositivo** empezó a descargar, o el **Seguimiento** es posterior a ese momento.
_Avoid_: pendiente, faltante

**Descarga**:
El intento de guardar un **Episodio** en la **Carpeta raíz** de un **Dispositivo**, porque le toca solo o porque el **Usuario** lo pidió.
_Avoid_: job, tarea de descarga

**Descarga exitosa**:
Una **Descarga** que terminó y quedó registrada, o un video que ya estaba en la **Carpeta raíz** y se encontró al **Validar**; ese **Episodio** no se vuelve a descargar solo en ese **Dispositivo**, aunque el archivo se borre o se mueva.
_Avoid_: completado, bajado

**Descarga fallida**:
Una **Descarga** que agotó sus reintentos automáticos, o que falló por algo que esperar no arregla, como un archivo ajeno. Se vuelve a intentar en la siguiente **Revisión** o cuando el **Usuario** pide reintentar. Solo cuando lo pide si el **Anime** no tiene **Seguimiento**, o si venía de una **Solicitud** y estorba un archivo ajeno.
_Avoid_: error, rota

**Descarga cancelada**:
Una **Descarga** que el **Usuario** detuvo; ese **Episodio** no se vuelve a descargar solo en ese **Dispositivo**, salvo que pida reintentar.
_Avoid_: abortada, detenida

**Descarga pausada**:
Una **Descarga** de la **Cola** que el **Usuario** detuvo hasta que la reanude, sola o con toda la **Cola**. Conserva su lugar y lo que llevaba, no gasta reintentos, y no es una **Descarga fallida** ni una **Descarga cancelada**. Es solo de ese **Dispositivo**. En pantalla se dice "en pausa".
_Avoid_: detenida, suspendida; no es lo mismo que un **Episodio apartado**, que espera algo del **Usuario**

**Cola**:
Las **Descargas** que le tocan a un **Dispositivo** y todavía no terminan, en orden: sus **Episodios atrasados**, si es un **Dispositivo descargador**, y sus **Solicitudes**. Marcar un **Anime** como **Visto** no saca los suyos: terminan de bajar. Se hacen de una en una. El **Usuario** puede pausarla, entera o por **Episodios**, y poner uno el primero con "Descargar ahora". Un **Episodio atrasado** que acaba de publicarse espera en ella 30 minutos desde que salió o, si su **Sitio** no dice cuándo, desde que se detectó: los **Sitios** lo publican antes de tener todos sus reproductores. Una **Solicitud** no espera, ni tampoco uno que se pidió descargar ahora.
_Avoid_: lista de pendientes, backlog

**Episodio apartado**:
Un **Episodio** de la **Cola** que espera algo del **Usuario** mientras los demás siguen: pasar la **Verificación anti-bots** de un **Sitio**, o elegir qué **Ficha** tiene ahí su **Anime**. Conserva su lugar, no gasta reintentos y no es una **Descarga fallida**. En pantalla se dice "te espera".
_Avoid_: bloqueado, pausado, fallido

**Solicitud**:
Lo que un **Usuario** pide a mano para un **Episodio** en un **Dispositivo**: reintentar una **Descarga** que no salió bien, volver a descargar una exitosa, o descargar también ahí uno que no tiene. Lo pone en la **Cola**, aunque no sea un **Dispositivo descargador**. También lo son, sin pedirlos uno a uno, los **Episodios atrasados** que ya estaban en la **Cola** al marcar su **Anime** como **Visto**: así terminan de bajar.
_Avoid_: petición, orden

**Los que faltan**:
Los **Episodios** no especiales de un **Seguimiento**, desde su **Episodio de inicio**, que un **Dispositivo** no tiene: allí no hay una **Descarga exitosa** ni están en su **Cola**. Cuenta también los que fallaron, los cancelados y los detectados antes de que descargara. El **Usuario** los pide todos a la vez, con una **Solicitud** para cada uno.
_Avoid_: faltantes, pendientes; no son lo mismo que los **Episodios atrasados**

**Episodios sueltos**:
Los **Episodios** que el **Usuario** elige de un **Anime** para descargar solo esos, seguidos o salteados, con una **Solicitud** para cada uno. No necesitan **Seguimiento** ni cambian el **Episodio de inicio**.
_Avoid_: capítulos sueltos, selección

**Validar**:
Buscar en la **Carpeta raíz** los **Episodios** de un **Anime** que ya están ahí y registrarlos como **Descargas exitosas**, con su ruta. Solo añade: no quita ninguna, no descarga los que falten y no toca los archivos.
_Avoid_: escanear, importar, comprobar, **Revisión** (que mira los **Sitios**, no el disco)

**Revisión**:
Una pasada en la que un **Dispositivo** consulta en los **Sitios** cada **Anime** con algún **Seguimiento** para actualizar el **Catálogo**; hay una cada 4 horas para todo el sistema, y el **Usuario** puede pedirla antes.
_Avoid_: cron, escaneo, chequeo, scraping

**Anime atrasado**:
Uno con **Seguimiento** al que le debe un **Episodio** el primer **Sitio activo** que lo tiene: pasaron 2 días de su fecha prevista, o desde que salió el siguiente, y no lo tiene. La **Revisión** lo busca entonces también en los que van después, por orden. Es cosa del **Sitio**, no del **Dispositivo**: no confundir con **Episodio atrasado**.
_Avoid_: retrasado, en pausa

**Paso a AnimeAV1**:
El cambio, una sola vez, de los **Animes** que un **Usuario** ya seguía desde otro **Sitio** a su **Ficha** del primero de los **Sitios activos**, que hoy es AnimeAV1. Los que no están ahí, o no se sabe cuál son, siguen como estaban. En el código, `Paso`; no tiene que ver con `descargaPasosOf`, el orden en que se prueban los **Servidores de video** de un **Episodio**.
_Avoid_: migración, traslado

**Sincronización**:
La consulta de un **Dispositivo** a la API para saber qué **Descargas** le tocan y cuáles son los **Dispositivos** de su **Usuario**; ocurre al abrir la app, al volver a su ventana, cada 15 minutos, con el botón de actualizar, y cuando cambia un **Seguimiento** o el **Catálogo** gana **Episodios**. No consulta ningún **Sitio**.
_Avoid_: actualizar, refrescar (fuera de la interfaz). En el código, el verbo es `sync`.

**Verificación anti-bots**:
El reto de Cloudflare que un **Sitio** pide antes de dejar ver sus páginas; lo resuelve el **Usuario** a mano.
_Avoid_: captcha, Turnstile, challenge
