# Product

<!-- impeccable:product-schema 1 -->

Los términos en mayúscula (Anime, Episodio, Seguimiento, Descarga…) son los de [`GLOSSARY.md`](GLOSSARY.md): ahí están sus definiciones y las palabras que no se usan.

## Platform

web

La app es de escritorio, hecha con Electron: su interfaz es web, y se instala en Windows, macOS y Linux. No hay versión para el navegador ni para el teléfono.

## Users

**Quien sigue la temporada.** Ve varios Animes a la vez, uno o más Episodios por semana, y quiere tenerlos en su computadora sin revisar los Sitios a mano. No tiene por qué saber de programación. Cuando dos necesidades chocan, decide la suya.

- Abre la ventana un momento, para ver qué salió, qué está bajando o buscar algo. El resto del tiempo la app trabaja en la bandeja.
- Puede usar varias computadoras con la misma cuenta, y no todas tienen por qué descargar.
- El dueño del proyecto es el primero de ellos. El código es público, y cada persona entra con su propia cuenta.

Quien quiere ante todo completar y ordenar una colección también puede usarla, pero no es para quien se decide.

## Product Purpose

Dile qué Animes estás viendo y los Episodios nuevos bajan solos a tu computadora.

Funciona si el Usuario, al sentarse a ver un Episodio, ya lo tiene en su carpeta, y si no ha tenido que ocuparse de la app para conseguirlo.

## Positioning

- **Lee los Sitios desde la computadora del Usuario, no desde un servidor.** Por eso puede seguir cuando un Sitio pide la Verificación anti-bots, que solo una persona pasa ([ADR 0002](docs/adr/0002-la-revision-corre-en-el-escritorio.md)).
- **Lo que lee uno sirve a todos.** El Catálogo es compartido: menos visitas a los Sitios y menos verificaciones para cada persona ([ADR 0007](docs/adr/0007-catalogo-compartido.md)).
- **Elige sola de dónde bajar**, entre dos Sitios y varios Servidores de video, buscando 1080p ([ADR 0008](docs/adr/0008-animeav1-principal-jkanime-de-respaldo.md)).

## Operating Context

- Vive en la bandeja del sistema, puede arrancar con la computadora y avisa con notificaciones.
- Los videos son archivos normales, en una carpeta por Anime. Se ven con el reproductor que cada uno tenga: la app no reproduce.
- Se entra con Google, en el navegador del sistema ([ADR 0005](docs/adr/0005-login-de-google-en-el-navegador.md)).
- Se instala desde los Releases de GitHub. Windows y macOS avisan la primera vez, porque no lleva una firma de pago ([ADR 0006](docs/adr/0006-firma-gratuita.md)).

## Capabilities and Constraints

Qué hace está en el [README](README.md#qué-hace), y cómo lo hace, en [`docs/como-funciona.md`](docs/como-funciona.md). Lo que todo diseño debe respetar:

- **Depende de Sitios ajenos** que pueden caerse, cambiar su página, tardar o no decir un dato. Que falte algo es normal, y la interfaz tiene que contar con ello.
- **Depende de la API para casi todo.** Sin conexión con ella tiene que decirlo y recuperarse sola.
- **Es por computadora:** cada Dispositivo tiene su carpeta y su historial de Descargas. Los Seguimientos son de la cuenta y valen en todos.
- **Cada computadora baja los Episodios de uno en uno.**
- **Prioriza Windows**, sin dejar de funcionar en macOS y Linux ([ADR 0003](docs/adr/0003-electron-en-vez-de-tauri.md)).
- **Es gratuita y usa planes gratuitos:** Workers y Turso ([ADR 0001](docs/adr/0001-turso-y-api-en-cloudflare-workers.md)).
- **Solo en español.**
- **No aloja ni distribuye videos**, y no tiene relación con los Sitios ni con los dueños de las series.

Decidido para F9, todavía sin hacer:

- **Un Anime Finalizado se puede marcar como Visto**, siempre con su Calificación. Es de la cuenta, como los Seguimientos, y vale en todos los Dispositivos.
- **Gastar menos sin que se note:** ninguna optimización cambia lo que se ve ni cómo se usa la app. Los pétalos se mueven mientras se vean en alguna pantalla, aunque se esté usando otro programa.
- **La app guarda en la computadora un registro de su CPU, su memoria y sus cortes de conexión**, de tamaño limitado, sin nombres de Animes ni rutas. No se envía a ningún lado.

## Brand Commitments

- El nombre es **rice-anime**, en minúsculas y con guion.
- El icono es [`apps/desktop/build/icon.png`](apps/desktop/build/icon.png).
- Habla de tú, en español claro y con frases cortas. Dice "esta PC" para la computadora en la que se está, y en la interfaz un Seguimiento es "Estoy viendo".

## Evidence on Hand

- Capturas en [`docs/imagenes/`](docs/imagenes/). Sus Animes y carátulas son inventados, y así deben seguir en todo lo que se publique.
- Diseños aprobados, uno por entrega, en [`docs/design/`](docs/design/).
- Lo publicado en cada versión, en [`CHANGELOG.md`](CHANGELOG.md).

No hay testimonios, cifras de uso ni analíticas: no se inventan.

## Product Principles

1. **Trabaja sola.** Sigue en segundo plano, y solo pide algo cuando nadie más puede hacerlo, como pasar una verificación.
2. **Tus archivos son tuyos.** Nunca borra tus videos ni toca archivos ajenos, y no se reinicia ni se instala sin permiso.
3. **Dice lo que pasa.** Explica qué falló y qué se puede hacer. Si no sabe algo, lo dice o lo calla, pero no lo inventa.
4. **Gasta poco.** Poco consumo en la computadora, pocas visitas a los Sitios, y todo dentro de los planes gratuitos.

## Accessibility & Inclusion

El objetivo es **WCAG 2.2 AA** para todo lo que se diseñe desde ahora. No se ha auditado la app entera ni se ha probado con un lector de pantalla.

- Todo se puede hacer con el teclado, con el foco siempre visible.
- Nada depende solo del color.
- Con "reducir movimiento" en el sistema, no hay animaciones de adorno.
- Los cambios de estado se anuncian a los lectores de pantalla, sin repetir cada porcentaje.
