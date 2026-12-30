# Publicar rice-anime

Para el dueño del repo: poner la API en internet, sacar una versión y qué lleva cada instalador.

## Producción

La guía [`docs/guias/configurar-f1.md`](guias/configurar-f1.md) explica paso a paso cómo crear las cuentas de Google, Turso y Cloudflare, y dónde va cada valor. Una vez configurado:

```bash
pnpm db:migrate:production  # aplica en Turso las migraciones pendientes
pnpm deploy:api             # despliega el Worker con sus secretos
pnpm build:desktop          # compila la app contra la API de producción
pnpm start:desktop          # la compila y la abre
```

Los dos primeros leen `apps/api/.env.production`. La URL de la API queda fija al compilar: es `MAIN_VITE_API_URL`, en `apps/desktop/.env.production`, y sin ella la compilación falla. Los dos archivos tienen un `.example` y no se versionan.

Apagar un Sitio, o cambiar su orden, solo necesita `pnpm deploy:api`: los pasos están en [`docs/guias/sitios.md`](guias/sitios.md).

## Publicar una versión

Empujar un tag `v*` compila la app para los tres sistemas y deja un Release **en borrador**. Nadie lo ve hasta que el dueño del repo lo publica.

### Antes de la primera

Son pasos del dueño del repo, y se hacen una vez:

1. Pon la API en producción, con la parte B de [`docs/guias/configurar-f1.md`](guias/configurar-f1.md).
2. Guarda su dirección en GitHub, la misma de `apps/desktop/.env.production`. No es un secreto. Sin ella no se publica nada, porque una app instalada no puede cambiar de API:

   ```bash
   gh variable set MAIN_VITE_API_URL --body https://rice-anime-api.<tu-subdominio>.workers.dev
   ```

3. Crea el certificado de Windows con [`docs/guias/firma-windows.md`](guias/firma-windows.md#crear-el-certificado-dueño-del-repo). Sin él se publica igual, con el instalador sin firmar, y lo dicen la ejecución y las notas.
4. Comprueba que el repo sigue siendo público: las actualizaciones se leen de sus Releases sin ninguna cuenta.

Conviene ensayar con una versión de prueba, como `v0.0.1-test`. Después se borran a la vez el borrador y el tag con `gh release delete v0.0.1-test --cleanup-tag`.

### Qué número lleva

La primera versión es la `1.0.0`. Después, con [versionado semántico](https://semver.org/lang/es/):

| Cambia | Cuándo | De `1.2.3` a |
|---|---|---|
| El último número | Solo arreglos | `1.2.4` |
| El del medio | Algo nuevo, y lo de antes sigue igual | `1.3.0` |
| El primero | Quien la usa tiene que hacer algo, o deja de funcionar algo que usaba | `2.0.0` |

### Cada vez

1. En [`CHANGELOG.md`](../CHANGELOG.md), escribe qué cambia para quien usa la app, con la versión y la fecha, y fusiónalo.
2. Si la API cambió desde la última versión, [ponla en producción](#producción) **antes que la app**, desde el mismo commit: `pnpm db:migrate:production` si hay migraciones nuevas, y después `pnpm deploy:api`. La API nueva tiene que servir también a las apps ya instaladas: su contrato solo añade. Al revés no funciona: una app nueva puede pedirle a la API anterior algo que no tiene. Abre una copia instalada de la versión anterior y comprueba que sigue bien.
3. Desde el commit que se publica:

   ```bash
   git tag v1.2.0
   git push origin v1.2.0
   ```

   La versión de la app sale del tag. Con un guion (`v1.2.0-beta.1`) es de prueba, y sale marcada como _pre-release_.

4. Espera a que termine **Publicar** en la pestaña Actions. Pasa los tests, prueba la app empaquetada en cada sistema y solo entonces crea el borrador. Si algo falla, no lo crea.
5. En [Releases](https://github.com/mickel-arroz/rice-anime/releases), abre el borrador y revisa las notas. Las novedades son los commits `feat` y `fix` desde la última versión publicada, sin los de la API: cámbialas por lo que escribiste en `CHANGELOG.md`. Baja al menos un instalador y pruébalo.
6. Pulsa **Publish release**, con _Set as the latest release_ marcado: es la versión a la que se actualizan las copias instaladas.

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

## Firma de Windows

El instalador, el desinstalador y la app se firman con un certificado autofirmado ([ADR 0006](adr/0006-firma-gratuita.md)). **No quita la advertencia de SmartScreen:** en "Windows protegió su PC", pulsa "Más información" y después "Ejecutar de todas formas". La guía [`docs/guias/firma-windows.md`](guias/firma-windows.md) explica qué asegura esa firma, cómo crea el dueño del repo el certificado y cómo solicitar SignPath Foundation.

- El certificado y su contraseña solo existen como secretos de GitHub (`WIN_CSC_LINK` y `WIN_CSC_KEY_PASSWORD`). Sin ellos, la app se empaqueta sin firmar y lo avisa.
- Firma `scripts/firma/firmar.ts`, y no electron-builder, que pondría la contraseña en la línea de comandos. ffmpeg y yt-dlp conservan los archivos originales.
- Los PR nunca usan ese certificado. CI prueba la firma con uno de usar y tirar (`package:firma-de-prueba`).

## Licencias de lo que se incluye

La app redistribuye sin modificar, como programas aparte (en macOS, las dos arquitecturas de ffmpeg van unidas en un archivo):

| Programa                                                         | Compilación                                                    | Licencia                                                   |
| ---------------------------------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------- |
| [FFmpeg](https://ffmpeg.org) (ffmpeg y ffprobe), Windows y Linux | [BtbN](https://github.com/BtbN/FFmpeg-Builds), variante `lgpl` | LGPL v3 o posterior                                        |
| FFmpeg, macOS                                                    | [martin-riedl.de](https://ffmpeg.martin-riedl.de)              | GPL v3 o posterior, porque incluye x264 y x265             |
| [yt-dlp](https://github.com/yt-dlp/yt-dlp)                       | la oficial                                                     | GPL v3 o posterior; su propio código es de dominio público |

`scripts/prepare-licencias.ts` deja en la carpeta `licencias` de los recursos los textos (`build/licencias/`), un `AVISOS.txt` con las versiones exactas y dónde está su código fuente, y las licencias de las bibliotecas de JavaScript, que Vite anota al compilar. Si se cambia el origen de ffmpeg o yt-dlp por uno del que no sabe la licencia, el empaquetado falla.
