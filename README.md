# rice-anime

App de escritorio que sigue los Animes que estás viendo en AnimeAV1 o jkanime y descarga sus Episodios nuevos. El vocabulario está en [`GLOSSARY.md`](GLOSSARY.md) y las decisiones en [`docs/adr/`](docs/adr/).

## Instalar la app

Baja el archivo de tu sistema de la [página de Releases](https://github.com/mickel-arroz/rice-anime/releases/latest), y de ningún otro sitio:

| Sistema                      | Archivo                                      | La primera vez                                  |
| ---------------------------- | -------------------------------------------- | ----------------------------------------------- |
| Windows 10 y 11 (x64)        | `rice-anime-<versión>-win-x64.exe`           | [Pasar la advertencia de SmartScreen](#windows) |
| macOS, Intel y Apple Silicon | `rice-anime-<versión>-mac-universal.dmg`     | [Abrirla aunque no esté notarizada](#macos)     |
| Debian y Ubuntu (x64)        | `rice-anime-<versión>-linux-amd64.deb`       | [Instalarlo con `apt`](#linux)                  |
| Otros Linux (x64)            | `rice-anime-<versión>-linux-x86_64.AppImage` | [Darle permiso de ejecución](#linux)            |

La app busca versiones nuevas al abrirse y cada 24 horas, y se ve en Ajustes. En Windows y con la AppImage la baja sola y se instala al pulsar **Reiniciar para actualizar**. En macOS y con el `.deb` solo avisa: hay que bajarla otra vez de esa página.

Los demás archivos de la página (`latest.yml`, `latest-linux.yml` y `.blockmap`) los usa la app para actualizarse.

### Windows

La app no lleva una firma de pago, así que SmartScreen puede mostrar **"Windows protegió su PC"**. Pulsa **Más información** y después **Ejecutar de todas formas**. Si no sale esa opción, o el navegador se queja del archivo, lo explica [`docs/guias/firma-windows.md`](docs/guias/firma-windows.md#cómo-pasar-la-advertencia-de-smartscreen).

### Verificar la descarga

`SHA256SUMS`, en la misma página, lleva el SHA-256 de cada archivo. Bájalo a la misma carpeta que el instalador, y ahí:

```bash
sha256sum --check --ignore-missing SHA256SUMS      # Linux
shasum -a 256 --check --ignore-missing SHA256SUMS  # macOS
```

Tiene que decir `OK` junto al nombre del archivo. En Windows, con PowerShell, compara a ojo el resultado con la línea de `SHA256SUMS`, sin importar las mayúsculas:

```powershell
Get-FileHash .\rice-anime-*-win-x64.exe
Select-String win-x64.exe .\SHA256SUMS
```

Si no coinciden, no lo abras: bórralo y bájalo otra vez.

## De dónde salen los Episodios

La app usa dos Sitios, y elige sola cuál. No hay nada que configurar.

| Para                     | Se usa AnimeAV1                | Se usa jkanime                                                                         |
| ------------------------ | ------------------------------ | -------------------------------------------------------------------------------------- |
| Buscar un Anime          | Siempre primero                | Si pulsas "Buscar en jkanime"                                                          |
| Encontrar lo nuevo       | En cada Revisión, cada 4 horas | Con los Animes que solo están ahí, y con los que AnimeAV1 lleva 2 días atrasados       |
| Bajar un Episodio        | Si da 1080p o más              | Si AnimeAV1 no lo tiene, su video no sirve o da menos de 1080p. Gana el de más calidad |
| Todo, si AnimeAV1 se cae | La app lo vuelve a probar sola | Mientras tanto                                                                         |

jkanime suele pedir una verificación para comprobar que eres una persona. La app te avisa y solo tú puedes pasarla, con "Pasar verificación". Mientras tanto, los Episodios que la necesitan esperan y los demás siguen bajando.

### Si un video no se reproduce bien

Los videos de AnimeAV1 pueden usar el códec AV1. Ocupan menos, pero no todos los reproductores lo traen, y sin una tarjeta gráfica que lo decodifique le cuestan más a la computadora. Si se oye sin imagen, da un error de códec o va a tirones:

- **Cualquier sistema:** ábrelo con [VLC](https://www.videolan.org/vlc/) o [mpv](https://mpv.io), al día. Traen AV1 y no hay que instalar nada más.
- **Windows, con su propio reproductor:** instala gratis "AV1 Video Extension" desde Microsoft Store.
- **macOS:** QuickTime solo lo reproduce en los Mac que lo decodifican por hardware (M3 y posteriores). En los demás, usa VLC.
- **Si va a tirones también en VLC,** la computadora no puede con él, y a algunas TV les pasa lo mismo: míralo en otra, o conviértelo a H.264, por ejemplo con [HandBrake](https://handbrake.fr). En la app no se puede elegir la calidad ni el códec.

El archivo no está dañado: "Volver a descargar" baja otro igual.

## Estructura

- `apps/desktop`: app de escritorio (Electron, React y Vite).
- `apps/api`: API (Hono sobre Cloudflare Workers).
- `packages/shared`: lo que comparten las dos: el contrato de la API (`src/contract`) y las constantes, por temas (`src/constants`). Los tiempos, los límites y los órdenes de la API y del escritorio van ahí, aunque los use un solo módulo. Lo que solo cambia cómo se ve algo, como los fotogramas de una animación, se queda junto a su dibujo.

## Desarrollo

Necesitas la versión de Node de `.node-version` y la de pnpm de `package.json`.

```bash
pnpm install
pnpm dev:api      # API local en http://localhost:8787
pnpm dev:desktop  # en otra terminal: la app, apuntando a la API local
```

`pnpm dev:desktop` baja antes ffmpeg y yt-dlp (`pnpm tools`, unos 200 MB en Windows, solo la primera vez) a `apps/desktop/tools/`, fuera de git. `pnpm check` no los baja: sin ellos omite los tests que los usan y lo dice; en CI, fallan. Las versiones y sus SHA-256 están en `apps/desktop/scripts/herramientas.json`, y si uno no coincide el script falla.

- ffmpeg no publica ejecutables. Se usan los que enlaza ffmpeg.org para Windows y Linux ([BtbN](https://github.com/BtbN/FFmpeg-Builds), LGPL); para macOS, donde no enlaza ninguno para Apple Silicon, los de [martin-riedl.de](https://ffmpeg.martin-riedl.de).
- BtbN borra sus versiones a los dos años: hay que fijar otra antes de finales de 2028. Que sea la última de un mes, porque las diarias duran dos semanas.

`PORT` cambia el puerto de la API local, y `RICE_ANIME_API_URL` la API a la que apunta la app sin instalar.

### Base de datos local

La API local guarda sus datos en `apps/api/local.db` (`LOCAL_DB_PATH` lo cambia) y aplica las migraciones pendientes al arrancar.

```bash
pnpm db:migrate   # crea la base local, o la pone al día, sin arrancar la API
pnpm db:generate  # crea una migración a partir de los cambios en apps/api/src/db/schema.ts
pnpm db:seed      # siembra un Usuario de prueba con una sesión nueva
```

`pnpm db:seed` imprime una línea `RICE_ANIME_SESSION_TOKEN=…`. Define esa variable y corre `pnpm dev:desktop` para entrar con esa sesión, sin Google. La app la guarda cifrada, así que después puedes abrirla sin la variable.

### Iconos

El icono de la app, los de la bandeja y el favicon salen de `apps/desktop/brand/logo.svg`. Los archivos generados (`apps/desktop/build/` y `favicon.svg`) se versionan: si cambias el logo o la paleta, corre `pnpm --filter @rice-anime/desktop icons` y súbelos también.

### Bandeja y segundo plano

La app vive en la bandeja del sistema: cerrar la ventana la oculta, y la Revisión, la Sincronización, las Descargas y las notificaciones siguen. Lo decide `apps/desktop/src/main/lifecycle.ts`, que no conoce Electron; la ventana (`main-window.ts`) y el icono (`tray.ts`) son adaptadores.

- Salir es siempre lo mismo, venga del menú de la bandeja, de Cmd+Q, del Dock o de apagar la computadora: se detienen la Sincronización, la Revisión, que suelta su candado, y la Descarga en curso, que sigue la próxima vez. Si algo tarda más de 3 segundos, la app se cierra igual. Windows no espera a nadie al apagarse: puede que el candado no llegue a soltarse, y entonces caduca solo.
- Si se abre la app mientras se detiene, termina de salir y se vuelve a abrir (`app.relaunch`). Una AppImage lo hace de otra forma (`reopenAppImage`, en `appimage.ts`): lo que abre `app.relaunch` no puede montarla.
- En Linux no todos los escritorios muestran iconos de bandeja. La app se lo pregunta por D-Bus (`tray-support.ts`), con `gdbus` o `dbus-send`, al abrir y cada vez que se cierra la ventana. Si no los hay, o no se puede saber, la ventana se minimiza y Ajustes lo explica.
- En los tests el icono nunca sale en la bandeja real (`e2e/tray.cjs`), y `RICE_ANIME_TRAY` decide si la hay. Una app instalada la ignora.

### Actualizaciones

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

### Iniciar con el sistema

El interruptor de Ajustes hace que la app arranque al iniciar sesión en la computadora, sin mostrar la ventana. Viene apagado, y la app no guarda el valor: se lo pregunta al sistema (`apps/desktop/src/main/autostart.ts`) al abrir Ajustes y al volver a la ventana, porque también se puede desactivar desde el Administrador de tareas o los ajustes del escritorio.

- **Windows:** `app.setLoginItemSettings`, que escribe en `HKCU\...\Run`, con el argumento `--hidden`.
- **macOS:** el mismo ajuste, que ahí no admite argumentos; la app sabe que la arrancó el sistema por `wasOpenedAtLogin`. Si macOS pide permiso, Ajustes lo dice. Solo funciona instalada, y Electron pide que esté firmada y notarizada: sin instalar, macOS arrancaría Electron sin la app, así que no se registra.
- **Linux:** crea `rice-anime.desktop` en `$XDG_CONFIG_HOME/autostart` (`~/.config/autostart`), y al apagarlo lo borra. No toca ningún otro archivo de esa carpeta. Lleva `TryExec`: si la app ya no está, el escritorio lo ignora.

El interruptor sale encendido si el sistema arranca la app, aunque sea con una ruta de antes. Al abrirla, si está encendido y cambió de sitio, se corrige; si está apagado no se toca nada. En Windows, Electron solo enseña lo anotado con la ruta por la que se le pregunta, así que la app recuerda la última en `inicio.json`. macOS anota la app, y no su ruta.

Arrancada así, solo sale el icono de la bandeja. En Linux el escritorio puede tardar en tenerla lista: se le pregunta cada segundo, unas 30 veces, y si no aparece la ventana queda minimizada. Volver a abrir la app a mano siempre muestra la ventana.

Sin instalar, se anota aparte (`rice-anime-dev`) y arranca lo último que se compiló con `pnpm build:desktop`, sin las variables de tu terminal. Los tests nunca tocan el inicio real: usan un doble (`e2e/login-items.cjs`) y, en Linux, una carpeta temporal.

### Dónde escribe la app

En la Carpeta raíz y en su propia carpeta de datos, con estas excepciones, que no pasan por FileGuard porque solo gobierna las Descargas:

| Qué                                     | Dónde                                                                                    | Quién              |
| --------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------ |
| Inicio con el sistema                   | `$XDG_CONFIG_HOME/autostart/rice-anime.desktop`                                          | Los dos de Linux   |
| [Enlaces `rice-anime://`](#linux)       | `$XDG_DATA_HOME/applications/rice-anime-appimage.desktop`                                | AppImage           |
| La versión nueva, mientras se actualiza | `%LOCALAPPDATA%\rice-anime-updater`, o `$XDG_CACHE_HOME/rice-anime-updater` (`~/.cache`) | Windows y AppImage |
| El propio programa, al actualizarse     | La carpeta del programa, o el archivo de la AppImage                                     | Windows y AppImage |

Además, al asociarse a los enlaces, el sistema lo anota: en el registro en Windows, y en `~/.config/mimeapps.list` en Linux.

### Iniciar sesión con Google

El login se abre en el navegador del sistema y vuelve a la app por un enlace `rice-anime://`. Para probarlo con Google de verdad, sigue la [parte A de la guía](docs/guias/configurar-f1.md#parte-a-probar-el-inicio-de-sesión-en-tu-pc). Sin esas credenciales la API lo avisa al arrancar, y la app dice que faltan.

En desarrollo, el enlace de vuelta **solo funciona en Windows**: macOS y Linux solo entregan los enlaces `rice-anime://` a una app instalada. En esos sistemas, sin instalar, la app lo explica en vez de abrir el navegador; entra con la sesión de prueba de `pnpm db:seed`.

En Windows, la app sin instalar se registra para abrir esos enlaces cada vez que arranca, así que queda asociada la última copia del repo que corriste. `RICE_ANIME_SKIP_PROTOCOL=1` lo evita, pero entonces el enlace solo llega si se lo entregas tú; los tests lo usan así. Es la única variable de los tests que también atiende una app empaquetada: solo evita ese registro.

### Cómo se mantiene la sesión

- El token se guarda cifrado en la carpeta de datos de la app (`session.bin`). En Linux, si ningún llavero responde, Electron cifra con una clave fija y pública: la app avisa que el cifrado es débil.
- Con la app abierta, también en la bandeja, la sesión se comprueba cada 15 minutos y al volver a la ventana, como mucho una vez por minuto. Si la API no responde se prueba cada minuto, también cuando la app abre sin conexión. Cada comprobación son cinco peticiones, la de la sesión, la de los Seguimientos, la de los Animes nuevos, la de los Dispositivos y la de lo que le toca a ese Dispositivo, aunque no descargue solo: con la app siempre abierta, unas 500 al día de las 100.000 del plan gratuito de Workers, y unas pocas más por la Revisión y por cada Descarga.
- Si cierras sesión sin conexión, el token pasa, dentro del mismo archivo, a la lista de sesiones cerradas. No sirve para entrar: la app solo lo usa para revocar esa sesión en la API en cuanto puede.
- Si al cerrar sesión no se puede escribir el archivo, la app lo borra y sigue intentando escribirlo mientras esté abierta. Con el disco fallando y la API sin responder hasta que cierras la app, quedan dos límites: si el archivo se borró, esa sesión ya no se revoca sola; si tampoco se pudo borrar, al reabrir la app sigue iniciada.
- Un archivo dañado, o de un formato anterior, lleva al login.

### Lectura de los Sitios

La app lee AnimeAV1 y jkanime en ventanas ocultas. Cada uno tiene su propia sesión y su propia Verificación anti-bots: pasar una no pasa la otra. Cuando un Sitio la pide, se abre una ventana para que la resuelvas a mano y después sigue sola. El porqué está en el [ADR 0002](docs/adr/0002-la-revision-corre-en-el-escritorio.md).

- Se busca en AnimeAV1. jkanime solo se visita al pulsar "Buscar en jkanime", y sus resultados llevan "Solo en jkanime" si la misma búsqueda en AnimeAV1 no dio ninguno con esa dirección ni ese nombre. Si dio la página llena (20), puede haber más y no se dice.
- Los datos de AnimeAV1 vienen en un script, como un literal de JavaScript. `animeav1/literal.ts` lo lee sin ejecutarlo.

Si un Sitio cambia su página, lo que hay que arreglar es su `reader.ts`, en `apps/desktop/src/main/sitios/`: funciones puras que se prueban con su HTML real ([AnimeAV1](apps/desktop/src/main/sitios/animeav1/fixtures/README.md), [jkanime](apps/desktop/src/main/sitios/jkanime/fixtures/README.md)). Ningún test se conecta a ellos: los de la app compilada usan Sitios falsos, con `RICE_ANIME_ANIMEAV1_URL` y `RICE_ANIME_JKANIME_URL`, y tampoco preguntan a sitios reales si hay internet (`RICE_ANIME_ONLINE_URL`). Una app instalada ignora las tres.

### Catálogo

Lo leído de los Sitios se guarda en la API, una sola vez para todos los Usuarios ([ADR 0007](docs/adr/0007-catalogo-compartido.md)). Como cualquiera puede escribir en él, el contrato (`packages/shared/src/contract/catalogo.ts`) limita los tamaños y solo acepta Sitios conocidos e imágenes de su propio Sitio. La URL de un Episodio no se sube: la API la saca de su Sitio, su slug y su número, así que no puede llevar a otro.

- Lo que se guarda es una Ficha por Sitio ([ADR 0009](docs/adr/0009-una-ficha-por-sitio.md)): el mismo slug en dos Sitios son dos Fichas, cada una con sus Episodios.
- La página de un Anime en AnimeAV1 trae todos sus Episodios. La de jkanime no: los entrega de 16 en 16, y la app los pide desde esa misma página, uno tras otro y con pausas.
- El Catálogo recuerda cuántos Episodios tenía la lista de cada Ficha la última vez que se leyó completa, y cuál era el último. Con eso, en jkanime se piden solo las páginas que faltan. Si algo no cuadra (menos Episodios que antes, o el último conocido en otro sitio), se lee la lista completa. Una lista que no cuadra con su propio total nunca se guarda.
- Los Episodios se suben por partes, de menor a mayor. La fecha de primera detección la pone la API y no cambia.
- Riesgo aceptado: los Usuarios son de confianza, así que la API no comprueba en los Sitios lo que le suben. Un Usuario podría añadir un Episodio que no existe, y como nada se borra solo, quedaría para todos: con un 99999 falso, "Solo nuevos" empezaría en el 100000. Se corrige a mano en la base (en Turso, o en `apps/api/local.db`): `delete from episodio where sitio = 'jkanime' and slug = '<slug>' and number = 99999;` y, para que la app relea la lista completa, `update ficha set listed_count = null, listed_last = null where sitio = 'jkanime' and slug = '<slug>';`. Quien ya eligió un inicio posterior al último Episodio tiene que volver a elegirlo.
- Nada se borra del Catálogo: si un Sitio quita un Episodio, sigue guardado. Esa Ficha se lee completa una vez, y después otra vez solo lo que falta.

### Animes en los dos Sitios

Lo que se seguía en jkanime pasa a AnimeAV1 cuando está claro que es el mismo Anime ([ADR 0009](docs/adr/0009-una-ficha-por-sitio.md)). Lo busca la app de cualquier Usuario, y vale para todos.

- La app visita AnimeAV1 de uno en uno, con las pausas de la Revisión y sin coincidir con ella: primero el mismo slug y, si no está, busca el título. No le pide la verificación al Usuario. La API recuerda cada resultado, así que lo interrumpido sigue donde quedó y nadie repite lo que otro ya buscó.
- La API solo empareja si coincide el slug o el título, sin otro candidato, y si la numeración cuadra: las dos Fichas empiezan en el mismo número y sus últimos Episodios no se separan más de 2 (`packages/shared/src/constants/emparejamiento.ts`). Lo que no empareja se busca otra vez si su lista de Episodios cambia, o a los 7 días (`busquedaValidMs`). Una Ficha que no se puede leer se salta, y se prueba tras la siguiente Revisión.
- `apps/api/src/anime.ts` es el único lugar que sabe qué Fichas van juntas, también las que en los Animes nuevos se juntan solo por llamarse igual. Un Anime se muestra, se revisa y se descarga con la de AnimeAV1, y el mismo número es el mismo Episodio en las dos. Nada de lo registrado cambia de Ficha: si dos Seguimientos resultan ser del mismo Anime, se ve el más antiguo.

### AnimeAV1 no disponible

Si AnimeAV1 no responde, cambió su página o pide una verificación sin pasar, la app sigue con jkanime. Lo decide un solo lugar, `apps/desktop/src/main/sitios/sitios.ts`, por el que pasan las lecturas de los dos Sitios; quien quiera saberlo usa `noDisponible(sitios.getState().animeav1)`.

- En AnimeAV1 solo cuenta el inicio: si falla una búsqueda, o la página de un Episodio no responde, se comprueba con él. El de jkanime no se visita solo para eso, así que ahí cuenta también la búsqueda. Que falle una Ficha, un Episodio o el horario no es una caída, ni tampoco no tener internet: se comprueba antes de darlo por caído.
- Tras un fallo no se visita en 15 minutos (`sitioRetryMs`): lo que se le pida termina enseguida con el mismo fallo. Después la app lo prueba sola leyendo su inicio, y sin pedir la verificación.
- La búsqueda sigue en jkanime sin preguntar. Si los dos piden la verificación, solo se pide la de AnimeAV1.
- La Revisión lee de jkanime los Últimos agregados y las Fichas que cada Anime tenga ahí. Al volver AnimeAV1 lee en él los Últimos agregados y los Animes que faltaron, ya sin el candado.
- jkanime nunca se prueba solo: se usa siempre que haga falta, y su fallo se olvida a los 15 minutos.

### Últimos agregados

La columna de la derecha sale de la API y nunca visita un Sitio: la lista la lee cada Revisión en la página de inicio de AnimeAV1, o de jkanime si AnimeAV1 no está disponible, antes que los Animes seguidos, y reemplaza entera a la anterior.

- La app la pide al entrar y cuando una Revisión la cambia. El estado de la Revisión dice cuándo se guardó la última, así que también se entera de la que dejó otro Dispositivo antes de cancelar.
- Van en el orden de la página, sin los Episodios que se repiten.
- AnimeAV1 siempre tiene alguno: si no se encuentra ninguno es que cambió su página, y la lista se lee en jkanime.
- Lo que el Catálogo no tenía se añade. De lo que ya tenía solo se completa lo que faltaba, como la fecha en que se publicó un Episodio, y se pone al día el tipo. Del inicio solo se conoce un Episodio de cada Anime: ni su portada (la imagen es una miniatura), ni su descripción, ni hasta dónde llega su lista.
- De un Anime que solo se conoce así, el detalle dice "Solo conocemos 1 Episodio" si el Sitio falla, y no deja seguirlo hasta leer su lista.

### Animes nuevos

La sección de arriba sale de la API y nunca visita un Sitio: la Revisión lee las Altas en la misma página de inicio que los Últimos agregados, y las sube con ellos (`PUT /revision/inicio`). AnimeAV1 tiene una lista con la fecha de cada una. jkanime no: mientras lleva la Revisión, son los que publican su Episodio 1.

- Un Anime es nuevo durante 7 días (`animeNuevoMs`) con el reloj de la API: una fecha futura cuenta como la de ese momento. Cuentan desde que su Sitio lo añadió o, si lo anunció antes de tener Episodios, desde que tuvo el primero. Si no dice cuándo, desde que se detectó. La regla está solo en `apps/api/src/animes-nuevos.ts`. Una Revisión suma los suyos a los que ya había, sin cambiarles la fecha, y abrir el Detalle de un Anime antiguo no lo hace nuevo.
- Hasta que no tiene algún Episodio no sale. Para saberlo, la Revisión lee al final, después de lo que alguien sigue, las Fichas que la API le pide (`GET /revision/animes-nuevos`): las de la lista que no tienen ninguno, las que saldrían sin carátula o sin tipo y, aunque ya no estén en la lista, las que hacen falta para saber desde cuándo son nuevas. La primera puede leer hasta 20. Si una falla, la Revisión se completa y lo prueba la siguiente.
- Que AnimeAV1 deje de traer esa lista no es una caída: se registra, y la Revisión sigue.
- La app los pide en cada Sincronización, cuando una Revisión los cambia y al cambiar un Seguimiento. Los que sigue el Usuario no salen: el que empieza a seguir desaparece al pulsar, y vuelve si no se pudo guardar.

La notificación la decide `apps/desktop/src/main/avisos-animes-nuevos.ts`, con la lista que se carga tras completarse una Revisión, la haga quien la haga: como máximo una por Revisión. Si esa carga falla, espera a la siguiente que salga bien. Lo que llega sin que se complete ninguna se queda para la próxima.

- Cada Dispositivo recuerda, por Usuario (`animes-nuevos-<usuario>-<dispositivo>.json`), las Fichas de los que ya vio, de los que avisó y de los que sigue el Usuario. Con una que conozca, no avisa de ese Anime. Se escribe antes de avisar, y guarda 2000 como máximo (`maxFichasVistas`).
- Con la ventana delante no avisa, y toda la lista cuenta como vista, aunque se esté en otra vista. También lo que llegó sin ella, al volver.
- La primera vez da por visto todo hasta la primera lista tras una Revisión completada, incluida esa: justo después de actualizar a F7 la lista está vacía, y la llena esa Revisión.
- "Avisar de Animes nuevos" (`avisos.json`) es de la PC, sea quien sea el Usuario. Apagado, todo lo que llega se da por visto, y al encenderlo también lo que haya en ese momento: cada Usuario calla la primera lista que le llegue después.

### Seguimientos

- Son de cada Usuario, y la clave de la tabla permite uno solo por Usuario y Anime. Seguir otra vez un Anime ya seguido cambia su Episodio de inicio.
- "Solo nuevos" guarda el último Episodio no especial más uno; en un Anime sin Episodios es el 1. La API no acepta un inicio posterior a ese.
- La app los vuelve a cargar cada vez que comprueba la sesión, así que lo cambiado en otro Dispositivo aparece al volver a la ventana o, como mucho, a los 15 minutos.
- Mientras no se sepa cuál es el último Episodio de la Ficha con la que se ve el Anime, la app no sugiere ninguno: hay que pulsar una casilla.

### Dispositivos

- La lista llega con cada Sincronización, y "Actualizar" pide una. Si un Dispositivo está activo lo calcula la API al responder: no se guarda.
- Cada instalación empieza con el nombre de red de la computadora. Desde ahí manda el que ponga el Usuario: registrarse otra vez, que se hace en cada Sincronización, solo actualiza el sistema operativo. Por eso, cambiar el nombre de la computadora no cambia el del Dispositivo.
- Cada sesión queda asociada a su Dispositivo cuando este se registra con ella. Desvincularlo (`apps/api/src/desvincular.ts`) marca su fila, revoca esas sesiones y suelta el candado de la Revisión si lo tenía. La fila se queda, con su historial, así que ese id no se puede volver a usar. Una sesión de antes de que existiera la asociación se revoca en la siguiente petición de ese Dispositivo.
- Desde ahí la API responde 401 con `{"reason":"Dispositivo desvinculado"}`. Como la sesión ya no existe, guarda los tokens revocados (`unlinked_session`) para distinguirlo de una sesión caducada. La app descarta el id de ese Usuario, prueba una vez con uno nuevo y, si tampoco vale, vuelve al login. Ese segundo intento solo sirve a quien acaba de iniciar sesión en una computadora que aún no sabía que se desvinculó: entra a la primera, como Dispositivo nuevo.
- Si dos Usuarios comparten la computadora, cada uno tiene su Dispositivo. Empiezan con el mismo id, el de la instalación, y la API los distingue por el Usuario; si uno desvincula el suyo, solo él pasa a otro (`dispositivo.json`). Por eso, al entrar la app pregunta primero quién es y después registra el Dispositivo.
- La cola y el registro que guarda cada Dispositivo (`cola-*.json` y `descargas-*.json`) llevan en el nombre el Usuario y el Dispositivo, para que uno nuevo no herede lo del anterior.

### Descargas

- Qué le toca a cada Dispositivo lo calcula la API (`apps/api/src/descargas.ts`): los Episodios atrasados, si es un Dispositivo descargador, y sus Solicitudes, como los define el [glosario](GLOSSARY.md). De los atrasados, los de un Anime que ya seguías cuentan solo si se detectaron después de activar "Esta PC descarga episodios"; los de uno que empiezas a seguir después, desde su Episodio de inicio.
- Bajar el Episodio de inicio de un Anime que ya seguías no añade los Episodios detectados antes de activar la descarga: el Seguimiento sigue siendo anterior. Para pedirlos, deja de seguirlo y síguelo otra vez.
- La Sincronización va con la comprobación de la sesión: al abrir, cada 15 minutos, al volver a la ventana y con "Actualizar". También se repite al seguir o dejar de ver un Anime y cuando una lectura de un Sitio trae Episodios nuevos. Nunca consulta un Sitio.
- El registro de Descargas es de cada Usuario y Dispositivo, y no depende del Seguimiento: dejar de seguir un Anime no lo borra ([ADR 0004](docs/adr/0004-registro-de-descargas-por-dispositivo.md)).
- Cada Dispositivo baja lo suyo de uno en uno (`apps/desktop/src/main/descargas/`). `gestor.ts` lleva la cola y los estados, `intento.ts` hace cada intento, `resolvedor.ts` saca el Enlace directo escuchando la red del reproductor en una ventana oculta, y `transporte.ts` lo baja.
- Cada video se baja con hasta 4 conexiones a la vez con su Servidor (`maxConexiones`; no se cambia desde Ajustes). De un MP4, cada una pide un tramo de 8 MB y lo escribe en su sitio (`transporte-tramos.ts`); de una lista HLS, un segmento por adelantado, y ffmpeg los recibe en orden. Si el Servidor responde 429 o 503, no da el tramo que se le pide o corta una conexión habiendo otras, se usa una menos y se sigue, sin gastar un reintento; en ese intento no se vuelve a subir, salvo que lo que faltara fuera internet. Solo si falla la única que queda es un fallo pasajero como los demás. Un Servidor que no admite rangos, o que no dice cuánto pesa el video, se baja con una.
- De HLS se adelantan como mucho 8 segmentos entre todas sus listas, y de 16 MB cada uno: lo adelantado nunca pasa de 128 MB en memoria. Uno que pese más se baja cuando ffmpeg lo pide.
- De dónde se baja un Episodio está en un solo lugar: el orden, en `descargaPasos` (`packages/shared/src/constants/descargas.ts`), y cómo se recorre, en `searchEnlaces` (`enlaces.ts`). Primero va MP4Upload en AnimeAV1: si da 1080p o más, jkanime ni se visita. Si no, sigue MP4Upload en jkanime y después, a la vez, VOE, Streamwish y los propios de jkanime; si nadie llega a 1080p gana el de más resolución. Los demás Servidores, primero los de jkanime y después los de AnimeAV1, solo se prueban si ninguno de aquellos sirve. Queda fallida solo si nada sirve en los dos Sitios, y el motivo dice qué pasó en cada uno.
- La Ficha de jkanime se busca la primera vez que hace falta, y nunca antes (`ficha-en-sitio.ts`). Si la coincidencia no es clara no se baja nada de ahí: el Episodio se aparta hasta que el Usuario la elija, en este Dispositivo o en otro, y entonces siguen todos los de ese Anime.
- Lo que ya se encontró en AnimeAV1 con menos de 1080p no espera al Usuario: si jkanime pide la verificación, o su Ficha es dudosa, se baja eso.
- Un Episodio que se baja de jkanime va a la misma carpeta que los demás de su Anime. El registro guarda de qué Sitio y con qué Servidor salió, y el Detalle lo dice.
- De AnimeAV1 no se usan su reproductor propio ("HLS") ni Byse (`animeav1UnusedServidores`), ni nunca la versión doblada. Un Episodio que solo está doblado falla a la primera y lo dice.
- `calidad.ts` mide la resolución real; a igual resolución, el orden de los pasos desempata. Uno que no se puede medir va detrás de los medidos. Cada uno tiene 60 s para dar el enlace y otros 60 s para medirse: con 0,2 MB/s llegan a tardar 48 s (contando su turno) y 16 s. En cuanto uno da 1080p o más, los que faltan tienen 10 s, solo para que cuente ese orden; pasado ese margen se baja el mejor, y que otro tarde o falle no gasta un reintento. Si luego ese no sirve, se vuelve a preguntar a los que se dejaron. Los que casi nunca dan un enlace se prueban uno a uno, si ninguno de aquellos sirve.
- Si nadie da 1080p, un fallo pasajero (la red, un 5xx, un 429, o que tarde demasiado, aunque su página cargue) no cambia de Servidor: se reintenta con el mismo. Solo se pasa a otro, que puede ser del otro Sitio, si se acabaron los reintentos de ese o si el fallo es definitivo (un 404, o algo que no es video). Ese otro empieza con un archivo nuevo, aunque hubiera uno a medias. Sin más reintentos se esperan hasta 5 minutos más las medidas que falten, para que uno lento no pierda contra otro de menos calidad; pasado ese tiempo se sigue sin él, y uno colgado no detiene la cola.
- Si el Sitio no dice cuánto pesa un Episodio (AnimeAV1 nunca lo dice), un video de un minuto o menos se toma por un anuncio. Uno de hasta 5 minutos (`maxDoubtfulSeconds`) puede ser un aviso de que se eliminó, o un Episodio corto: se compara con lo que duran los demás Episodios de ese Anime en esta PC. Si alguno es largo, se descarta; si son cortos, vale. Sin ninguno con qué comparar, solo se baja si nadie da otro.
- Los reproductores propios de jkanime se abren de uno en uno dentro de la página del Episodio: fuera de ella piden la Verificación anti-bots. Si la piden igual, el Episodio se aparta, como con cualquier página de jkanime. Si uno la vuelve a pedir en la misma Descarga, se sigue sin él; y si los demás no sirven, el motivo lo dice.
- Un Episodio que necesita la Verificación anti-bots se aparta, sin límite de tiempo, y la cola sigue con los demás. No gasta reintentos y conserva lo que llevaba. Con la verificación ya pendiente, los siguientes que la necesiten se apartan sin cargar jkanime, y se notifica una sola vez. Al pasarla, vuelven a la cola en su orden natural. Tras cada Revisión completada los apartados se prueban otra vez, por si AnimeAV1 ya los tiene. No salen del archivo de la cola, así que siguen ahí al reabrir la app.
- Si el reproductor no da el enlace, se le pregunta a yt-dlp, que solo lo busca: no baja nada. Nunca, si la página pide una persona o no se pudo descartar.
- Una lista HLS se une en un MP4 con ffmpeg (`transporte-hls.ts`). ffmpeg solo habla con un relevo en esta PC (`relevo.ts`, `hls.ts`), que baja cada segmento, le quita la imagen con la que algunos Servidores lo disfrazan y detiene la Descarga si falta uno: ffmpeg se lo saltaría sin avisar. El relevo solo sirve direcciones que la app sacó de la lista, después de validar cada una y sus atributos, y corta un segmento de más de 64 MB o una lista de más de 8 MB. Escribe en un archivo que ya abrió FileGuard, sin saber su ruta.
- Un corte no tira lo que lleva una lista HLS: la pausa. El relevo sigue pidiendo ese segmento, y ffmpeg, que no tiene límite de espera, aguarda su respuesta. Sin internet espera a que vuelva, con el mismo aviso que la cola; con internet, insiste hasta 10 minutos con ese segmento, sin contar lo que espera a que haya una conexión libre. Un 403, 404 o 410 la detiene enseguida; si llega después de un corte, el enlace pudo caducar y se pide otro al mismo Servidor. Si se detiene, por eso o al cerrar la app, empieza de nuevo: no se reanuda. El relevo nunca cierra una conexión por estar parada: ffmpeg deja a medio leer el audio mientras espera el video, Windows tiraría el resto y ffmpeg daría por bueno un segmento cortado.
- Un segmento que llega cortado, o que no es un video, se vuelve a pedir aunque el Servidor lo dé por bueno; si llega igual dos veces, es que lo tiene así. Al terminar, `mp4.ts` lee el índice del archivo, sin decodificarlo: cada pista tiene que durar lo que dice su lista, sin huecos de más de 3 s. Si no, es un fallo pasajero y se reintenta con el mismo Servidor; si vuelve a pasar, es que lo tiene así: esa Descarga lo descarta y sigue, sin gastar otro reintento, con el de más calidad de los demás. También se reintenta un MP4 cortado de un Servidor que no dice cuánto pesa.
- En los reproductores la app puede pulsar para que empiece el video, pero nunca en una página que pida demostrar que hay una persona, ni en la duda: ese Servidor se descarta. También el que dice, en español o en inglés, que el video se borró: MP4Upload lo hace con un 200 (`removal`, en `reproductor.ts`). No se le cree si su página cuenta mucho más o trae un video; si el video está vacío, se le dan 10 s para llenarlo.
- Un fallo pasajero se reintenta solo 3 veces con el mismo Servidor, a los 10 s, 40 s y 2 min (`reintentos.ts`). El siguiente tiene las suyas, hasta 9 por Descarga (`maxDescargaRetries`); después la Descarga queda fallida, con su motivo, y vuelve a la cola al completarse una Revisión posterior; si se pidió a mano de un Anime que no sigues, solo al reintentarla. Un archivo ajeno, una ruta demasiado larga, un Episodio solo doblado y uno que no está en ningún Sitio fallan a la primera: esperar unos segundos no los arregla.
- Con menos de 10 GB libres, si el video no cabe o sin la Carpeta raíz la cola espera, sin gastar reintentos: lo mira cada 30 s y al sincronizar. Avisa una vez.
- Sin internet también espera, pero sin notificación: vuelve solo. Se comprueba al fallar algo de la red, preguntando a dos sitios ajenos a las Descargas (`internet.ts`). Si alguno responde, el fallo es del Sitio o del Servidor de video, y sigue su camino normal.
- Una cancelada no vuelve sola. "Reintentar" es una solicitud a la API (`POST /descargas/solicitudes`), que la devuelve a la cola en su orden natural. Lo que falló o se canceló sin conexión se registra antes de pedirlo.
- "Descargar también aquí" pide un Episodio que ese Dispositivo no tiene, y "Descargar los que faltan aquí", de una vez, todos los que le faltan de un Anime que sigues. Sirven aunque el Dispositivo no descargue solo, si tiene una Carpeta raíz.
- "Volver a descargar" es otra solicitud, para uno que ya bajó: reemplaza el archivo cuando el nuevo está entero, y solo si lo creó la app. Si falla o se cancela, la Descarga exitosa y su archivo siguen como estaban. Si falla por un archivo ajeno no vuelve sola a la cola; hay que pedirlo otra vez. Al dejar de seguir un Anime se retiran sus solicitudes, las de todos los Dispositivos del Usuario.
- En cada Sincronización, y al abrir el Detalle, se comprueba que los archivos de las exitosas sigan en su sitio y pesen lo mismo (`comprobacion.ts`). Solo se dice: nada se vuelve a bajar por eso.
- Un archivo a medias (`.part`) solo se sigue con el mismo Servidor, si admite rangos, pesa lo mismo, no cambió su ETag ni su fecha, y el último mega coincide byte a byte. Si no, empieza de cero. De qué video es cada uno se guarda en `descargas-a-medias.json` por su ruta y no por su Ficha, así que se sigue aunque el Episodio pase a tocar desde la del otro Sitio.
- Algunos AV1 (`av1_nvenc`) traen en cada imagen un código de tiempo mal escrito: quien lee con la tarjeta gráfica, como VLC, los rechaza y sale en negro. Antes de darle su nombre a un MP4 se revisan todas sus imágenes, y cada código malo se convierte en relleno cambiando un byte en su sitio (`codigos-de-tiempo.ts`): sin copia, sin recomprimir y sin tocar los que están bien ni los de HDR. Antes de tocarlo se anota que llegó entero (`completo`), así que si la app se cierra ahí, al reabrirla lo termina sin pedir nada. Un MP4 hecho de fragmentos no se revisa.
- Con varias conexiones, un `.part` tiene huecos, y desde el principio pesa lo que el video entero: su tamaño no dice cuánto se bajó. Por eso ahí se guardan también los tramos que ya tiene, cada 5 s y al detenerse, siempre después de asegurar en el disco lo que cuentan. Al seguirlo se compara el último mega de cada tramo. Uno sin tramos lo dejó una versión anterior, que escribía seguido: vale lo que pesa, salvo que ya pese lo que el video entero; en la duda, empieza de cero.
- La cola se guarda en el Dispositivo: si al abrir la app la sesión responde pero la cola no, sigue con la última que se supo. Si la API no responde nada, no hay sesión y las Descargas esperan a que vuelva.
- Solo `file-guard.ts` escribe en la Carpeta raíz. No borra nada, y solo sobrescribe archivos que creó la app. Antes de crear uno o de cambiarle el nombre lo anota, así que lo reconoce aunque la app muera en medio; uno vacío solo cuenta como suyo si su fecha está a menos de 10 s de lo anotado. Antes de seguir un archivo a medias o de darle su nombre comprueba otra vez que la carpeta no lleve fuera y que el archivo sea el suyo. Node no sabe renombrar dentro de una carpeta ya abierta, así que queda un instante sin cubrir entre la última comprobación y el cambio de nombre.

### Revisión

Una sola cada 4 horas para todo el sistema, o antes si alguien pulsa "Revisar ahora". La API guarda la última y un candado de 30 minutos (`apps/api/src/revision.ts`), y la hace el primer Dispositivo que lo tome (`apps/desktop/src/main/revision.ts`).

- La app pregunta al abrir y, cuando ya toca una, cada 15 minutos hasta que alguien la completa. Antes no pregunta: solo puede pedirla el Usuario. Con el candado, lee en AnimeAV1 los Últimos agregados, el horario y los Animes seguidos, uno por uno, con 4 segundos de pausa. Después lee en jkanime los que solo se siguen ahí. Si no hay ninguno, ni un Anime que vaya atrasado, no lo visita. Al final, los Animes nuevos que falten. Mientras revisa otro Dispositivo, mira cada minuto si ya terminó.
- "Revisar ahora", en la franja, pide el candado por otra ruta, que lo concede si pasaron 15 minutos desde la última completada. El límite es de la API y vale para todos los Dispositivos: el estado de la Revisión dice desde cuándo se puede (`manualAt`). Es una Revisión como cualquier otra, y al completarse reinicia las 4 horas. Si se corta por la conexión o por la verificación, se retoma igual, aunque todavía no toque una.
- Cada parte que se sube renueva el candado: una Revisión larga no lo pierde, y si la computadora se apaga queda libre 30 minutos después de lo último que subió. Subir o terminar sin tenerlo responde 409, y la app se detiene.
- Solo una Revisión completada mueve la fecha, y la API no la acepta como completada si no subió los Últimos agregados. Si no se puede leer ninguno de los dos Sitios, si nadie pasa la verificación en 10 minutos, o al cerrar la sesión o la app, se cancela y suelta el candado.
- Con AnimeAV1 disponible, jkanime no la cancela. Si falla, lo suyo queda para la siguiente. Si pide la verificación, la Revisión se completa sin esperarla, y al pasarla se lee lo que faltó, ya sin el candado. Eso no se recuerda al cerrar la app: lo lee la siguiente.
- Con cada Ficha de AnimeAV1 se guarda la fecha prevista de su siguiente Episodio: la del último, que sale en `/horario`, más los días que AnimeAV1 deja entre uno y otro. Si el horario no se puede leer, la Revisión sigue y la fecha guardada no cambia. Si caería después del día en que el Anime termina, no hay fecha prevista.
- Un Anime va atrasado si pasaron 2 días (`atrasoMs`) de esa fecha y AnimeAV1 no tiene el Episodio, o si se saltó un número y el siguiente salió hace 2 días. La regla está en la API (`apps/api/src/atraso.ts`), y solo cuenta lo que alguien sigue, desde su Episodio de inicio. La Revisión pregunta cuáles son después de leer AnimeAV1 (`GET /revision/atrasados`) y lee su Ficha de jkanime, o la busca si no la tiene. Si para eso jkanime pide la verificación no se notifica: lo dice la franja, y al pasarla se lee.
- Lo que alcanzó a leer una Revisión cancelada no se vuelve a leer durante una hora, la retome quien la retome. Lo que leyó una completada sí: "Revisar ahora" lee todos los Animes seguidos. Los Animes llegan en orden al azar, para que uno que falle siempre no deje sin leer a los demás.
- La primera vez que una Revisión espera la verificación, notifica si la app no está en primer plano, aunque ya la hubiera pedido una búsqueda.
- Si falla una sola Ficha la salta, y queda para la siguiente. Para saber si falló ella o el Sitio, lee otra vez el inicio.
- La franja dice cómo están los Sitios, no cómo terminó la Revisión.
- Si uno de los dos Sitios se puede leer después de cancelar, la Revisión se reintenta en ese momento. Hasta entonces, cada 15 minutos la app solo prueba.
- Las horas son las de la API. La app las traduce a su reloj, que puede estar mal.

## Producción

La guía [`docs/guias/configurar-f1.md`](docs/guias/configurar-f1.md) explica paso a paso cómo crear las cuentas de Google, Turso y Cloudflare, y dónde va cada valor. Una vez configurado:

```bash
pnpm db:migrate:production  # aplica en Turso las migraciones pendientes
pnpm deploy:api             # despliega el Worker con sus secretos
pnpm build:desktop          # compila la app contra la API de producción
pnpm start:desktop          # la compila y la abre
```

Los dos primeros leen `apps/api/.env.production`. La URL de la API queda fija al compilar: es `MAIN_VITE_API_URL`, en `apps/desktop/.env.production`, y sin ella la compilación falla. Los dos archivos tienen un `.example` y no se versionan.

## Publicar una versión

Empujar un tag `v*` compila la app para los tres sistemas y deja un Release **en borrador**. Nadie lo ve hasta que el dueño del repo lo publica.

### Antes de la primera

Son pasos del dueño del repo, y se hacen una vez:

1. Pon la API en producción, con la parte B de [`docs/guias/configurar-f1.md`](docs/guias/configurar-f1.md).
2. Guarda su dirección en GitHub, la misma de `apps/desktop/.env.production`. No es un secreto. Sin ella no se publica nada, porque una app instalada no puede cambiar de API:

   ```bash
   gh variable set MAIN_VITE_API_URL --body https://rice-anime-api.<tu-subdominio>.workers.dev
   ```

3. Crea el certificado de Windows con [`docs/guias/firma-windows.md`](docs/guias/firma-windows.md#crear-el-certificado-dueño-del-repo). Sin él se publica igual, con el instalador sin firmar, y lo dicen la ejecución y las notas.
4. Comprueba que el repo sigue siendo público: las actualizaciones se leen de sus Releases sin ninguna cuenta.

Conviene ensayar con una versión de prueba, como `v0.0.1-test`. Después se borran a la vez el borrador y el tag con `gh release delete v0.0.1-test --cleanup-tag`.

### Cada vez

1. Desde el commit que se publica:

   ```bash
   git tag v1.2.0
   git push origin v1.2.0
   ```

   La versión de la app sale del tag. Con un guion (`v1.2.0-beta.1`) es de prueba, y sale marcada como _pre-release_.

2. Espera a que termine **Publicar** en la pestaña Actions. Pasa los tests, prueba la app empaquetada en cada sistema y solo entonces crea el borrador. Si algo falla, no lo crea.
3. En [Releases](https://github.com/mickel-arroz/rice-anime/releases), abre el borrador y revisa las notas. Las novedades son los commits `feat` y `fix` desde la última versión publicada, sin los de la API: reescríbelas para quien usa la app. Baja al menos un instalador y pruébalo.
4. Pulsa **Publish release**, con _Set as the latest release_ marcado: es la versión a la que se actualizan las copias instaladas.

### Si algo falla

- **Un fallo pasajero**, como una descarga cortada: en la página de la ejecución, _Re-run failed jobs_. Pasados tres días ya no están los instaladores, y hay que usar _Re-run all jobs_.
- **Un fallo del código:** arréglalo y publica con un tag nuevo.
- **Repetir una ejecución** reemplaza el borrador de esa versión. Antes de borrarlo, las notas que tuviera se guardan en el resumen de la ejecución. Una versión ya publicada nunca se toca: la ejecución falla y lo dice. Tampoco se publica si el tag cambió de commit entretanto.

La lógica está en `apps/desktop/scripts/publicacion/`, y cada PR ensaya con sus instaladores todo menos crear el borrador (trabajo "Ensayo de la publicación" de CI): que estén todos, que `latest.yml` y `latest-linux.yml` correspondan a ellos, los checksums y las notas. Los archivos se publican tal como salieron de electron-builder. Solo el último trabajo de `release.yml` puede escribir en el repo.

## Instaladores

```bash
pnpm package:desktop        # compila la app y los instaladores de este sistema en apps/desktop/dist
pnpm package:desktop --dir  # solo la app empaquetada, sin instalador: tarda menos
pnpm smoke:packaged         # prueba lo empaquetado; en Windows necesita también el instalador, sin --dir
```

Como `pnpm build:desktop`, necesita `MAIN_VITE_API_URL`. Para solo probar el empaquetado vale `https://sin-api.invalid`, que nunca responde. La configuración es `apps/desktop/electron-builder.ts`. Cada sistema compila los suyos: el DMG necesita un Mac, y los de Linux, un Linux.

- **Versión:** sale del tag de Git (`v1.2.0` → `1.2.0`), y un tag que no sea una versión hace fallar el empaquetado. Sin tag es `0.0.0-dev`, con el número de la ejecución en CI (`0.0.0-dev.57`). Ningún `package.json` la lleva.
- **Identidad:** `appId` (`src/main/app-id.ts`) no se puede cambiar una vez publicada la primera versión. La app instalada se llama `rice-anime` y guarda sus datos en `%APPDATA%\rice-anime`, aparte de los de la copia sin instalar.
- **ffmpeg y yt-dlp** van en la carpeta `tools` de los recursos de la app, sin el sistema ni la arquitectura en la ruta. El empaquetado baja los de cada arquitectura que compila.

En **Windows** es un instalador NSIS de unos 220 MB, por usuario y para x64. No pide permisos de administrador: instala en `%LOCALAPPDATA%\Programs\rice-anime`. Crea el acceso del menú Inicio, pregunta si se quiere también el del escritorio y asocia los enlaces `rice-anime://`, que la app vuelve a asociar cada vez que se abre. Con `/S` instala sin mostrar nada y deja los dos accesos (`--no-desktop-shortcut` evita el del escritorio). Con `/D=` se instala en otra carpeta, que tiene que estar vacía, porque desinstalar la borra entera. Lo que añade a la plantilla de electron-builder está en `build/installer.nsh`.

En cada PR, CI compila los instaladores de los tres sistemas, prueba la app empaquetada, la instala en el runner y guarda los instaladores tres días como artefactos. Esos no sirven para usar la app: apuntan a `https://sin-api.invalid`. Las pruebas que instalan cambian la configuración del sistema, así que fuera de GitHub Actions se omiten.

CI también actualiza de verdad en Windows y con la AppImage. `pnpm --filter @rice-anime/desktop package:actualizacion` empaqueta la app ya compilada con versiones `999.0.x` en `dist-actualizacion/`, y la prueba las publica en `127.0.0.1`. Nada de eso se sube. Las pruebas de la app empaquetada solo llegan a esa dirección: no preguntan a GitHub.

### macOS

Un DMG universal, para Mac Intel y Apple Silicon. Se abre y se arrastra rice-anime a Aplicaciones.

**La primera vez, macOS no deja abrirla**, porque la app no está notarizada por Apple ([ADR 0006](docs/adr/0006-firma-gratuita.md)). Desde macOS 15 ya no basta con clic derecho → Abrir:

1. Abre rice-anime desde Aplicaciones y cierra el aviso, sin moverla a la papelera.
2. Ve a Ajustes del Sistema → Privacidad y seguridad y baja hasta Seguridad.
3. Junto al aviso sobre rice-anime, pulsa **Abrir igualmente** (_Open Anyway_). Solo sale durante una hora, más o menos, después de intentar abrirla.
4. Confirma con tu contraseña del Mac.

En macOS 14 y anteriores también vale clic derecho sobre la app → Abrir → Abrir. En cualquier versión, desde la Terminal:

```bash
xattr -dr com.apple.quarantine /Applications/rice-anime.app
```

Hazlo solo con un DMG bajado de las Releases de este repo. Hay que repetirlo con cada versión nueva.

La firma es ad-hoc, sin certificado: Apple Silicon no ejecuta nada sin firmar. ffmpeg y yt-dlp conservan la firma con la que se publican. electron-builder no firma en los PR salvo que `CSC_FOR_PULL_REQUEST` valga `true`; CI lo define, y no expone ningún secreto.

### Linux

Para x64. En Ubuntu y Debian conviene el `.deb`: la AppImage también funciona, pero en Ubuntu 23.10 y posteriores corre sin el sandbox de Chromium, porque el sistema solo se lo permite a los programas instalados.

- **`.deb`:** `sudo apt install ./rice-anime-*.deb` lo instala en `/opt/rice-anime`, con sus dependencias, y asocia los enlaces `rice-anime://`.
- **AppImage:** no se instala. Se le da permiso de ejecución (`chmod +x`) y se abre. No necesita `libfuse2`.

Nadie instala una AppImage, así que ella misma se asocia a los enlaces `rice-anime://` cada vez que se abre: escribe `rice-anime-appimage.desktop` en `$XDG_DATA_HOME/applications` (`~/.local/share/applications`), que no sale en el menú (`apps/desktop/src/main/appimage.ts`). Si se mueve el archivo, hay que abrirla una vez para que los enlaces la sigan. Se llama distinto del que instala el `.deb` para no taparlo.

### Desinstalar

Desinstalar nunca toca la Carpeta raíz: los Episodios se quedan, y también los que estaban a medias (`.part`). Si no quieres conservarlos, bórralos tú.

| Instalada con  | Cómo se quita                | Qué se queda                                                         |
| -------------- | ---------------------------- | -------------------------------------------------------------------- |
| Windows        | Configuración → Aplicaciones | La carpeta de datos, salvo que respondas que sí al borrarla          |
| macOS (`.dmg`) | Mover la app a la Papelera   | La carpeta de datos y, si estaba encendido, el inicio con el sistema |
| `.deb`         | `sudo apt remove rice-anime` | La carpeta de datos y, si estaba encendido, el inicio con el sistema |
| AppImage       | Borrar el archivo            | Lo mismo, el `.desktop` de los enlaces y las actualizaciones bajadas |

Los datos son la sesión, los ajustes y la cola de Descargas. Quien los conserva sigue con la sesión iniciada al volver a instalar la app.

**Antes de quitarla en macOS o Linux, apaga "Iniciar con el sistema" en Ajustes.** Si ya la quitaste, borra a mano lo que quede:

- **Inicio con el sistema.** En Linux, `~/.config/autostart/rice-anime.desktop`. En macOS, en Ajustes del Sistema → General → Ítems de inicio.
- **Enlaces `rice-anime://` de la AppImage.** `~/.local/share/applications/rice-anime-appimage.desktop`. El `.deb` se lleva el suyo.
- **La línea de esos enlaces en `~/.config/mimeapps.list`**, la que empieza por `x-scheme-handler/rice-anime`, con los dos paquetes de Linux. Si la dejas, no hace nada.
- **Actualizaciones descargadas de la AppImage.** `~/.cache/rice-anime-updater`.
- **Datos.** `%APPDATA%\rice-anime` en Windows, `~/Library/Application Support/rice-anime` en macOS y `~/.config/rice-anime` en Linux. Si definiste `XDG_CONFIG_HOME`, `XDG_DATA_HOME` o `XDG_CACHE_HOME`, están ahí en lugar de en `~/.config`, `~/.local/share` y `~/.cache`.

En Windows, el desinstalador cierra la app, y con ella la Descarga en curso. Quita los accesos, el inicio con el sistema, los enlaces `rice-anime://` y las actualizaciones descargadas, y pregunta si se borran también los datos.

- Con `/S` no pregunta, y los conserva. `--delete-app-data`, que la plantilla de electron-builder trae para borrarlos sin preguntar, no hace nada: el desinstalador termina con el código 2.
- **Actualizar también ejecuta el desinstalador**, el de la versión anterior, con `--updated`. Entonces solo cambia el programa.
- `RMDir /r` de NSIS entra en los enlaces a otras carpetas y borra lo que hay allí. Antes de borrar una carpeta, el desinstalador quita sus enlaces sin tocar adónde llevan. Si dentro hay un `.mp4` o un `.part`, no la borra: si es la de datos, lo dice y termina; si es la del programa, no desinstala. Tampoco borra la de datos ni la de las actualizaciones descargadas si ella misma es un enlace.
- La app no acepta una Carpeta raíz dentro de su carpeta de datos ni de la del programa, tampoco a través de un enlace (`file-guard.ts`).

CI prueba en su Windows desinstalar y actualizar, también las dos respuestas: `e2e-packaged/answer-dialog.ps1` pulsa los botones. Queda por ver a mano cómo se leen al desinstalar desde Configuración.

### Firma de Windows

El instalador, el desinstalador y la app se firman con un certificado autofirmado ([ADR 0006](docs/adr/0006-firma-gratuita.md)). **No quita la advertencia de SmartScreen:** en "Windows protegió su PC", pulsa "Más información" y después "Ejecutar de todas formas". La guía [`docs/guias/firma-windows.md`](docs/guias/firma-windows.md) explica qué asegura esa firma, cómo crea el dueño del repo el certificado y cómo solicitar SignPath Foundation.

- El certificado y su contraseña solo existen como secretos de GitHub (`WIN_CSC_LINK` y `WIN_CSC_KEY_PASSWORD`). Sin ellos, la app se empaqueta sin firmar y lo avisa.
- Firma `scripts/firma/firmar.ts`, y no electron-builder, que pondría la contraseña en la línea de comandos. ffmpeg y yt-dlp conservan los archivos originales.
- Los PR nunca usan ese certificado. CI prueba la firma con uno de usar y tirar (`package:firma-de-prueba`).

### Licencias de lo que se incluye

La app redistribuye sin modificar, como programas aparte (en macOS, las dos arquitecturas de ffmpeg van unidas en un archivo):

| Programa                                                         | Compilación                                                    | Licencia                                                   |
| ---------------------------------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------- |
| [FFmpeg](https://ffmpeg.org) (ffmpeg y ffprobe), Windows y Linux | [BtbN](https://github.com/BtbN/FFmpeg-Builds), variante `lgpl` | LGPL v3 o posterior                                        |
| FFmpeg, macOS                                                    | [martin-riedl.de](https://ffmpeg.martin-riedl.de)              | GPL v3 o posterior, porque incluye x264 y x265             |
| [yt-dlp](https://github.com/yt-dlp/yt-dlp)                       | la oficial                                                     | GPL v3 o posterior; su propio código es de dominio público |

`scripts/prepare-licencias.ts` deja en la carpeta `licencias` de los recursos los textos (`build/licencias/`), un `AVISOS.txt` con las versiones exactas y dónde está su código fuente, y las licencias de las bibliotecas de JavaScript, que Vite anota al compilar. Si se cambia el origen de ffmpeg o yt-dlp por uno del que no sabe la licencia, el empaquetado falla.

## Comprobaciones

```bash
pnpm check   # lint, tipos y tests, a la vez
pnpm smoke   # compila la app y la abre con Playwright
pnpm build   # compila la app (necesita MAIN_VITE_API_URL) y empaqueta el Worker, sin desplegar
pnpm format  # aplica el formato y los arreglos de Biome
```

Los tests de Vitest van junto al código, en `src/**/*.test.ts`, y los de los scripts de la app, en `apps/desktop/scripts`. Los de la app compilada van en `apps/desktop/e2e`, y los de la empaquetada, en `apps/desktop/e2e-packaged`.
