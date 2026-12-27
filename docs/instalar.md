# Instalar y desinstalar

Los detalles de cada sistema. Lo básico está en el [README](../README.md#instalar-la-app).

## Windows

La app no lleva una firma de pago, así que SmartScreen puede mostrar **"Windows protegió su PC"**. Pulsa **Más información** y después **Ejecutar de todas formas**. Si no sale esa opción, o el navegador se queja del archivo, lo explica [`docs/guias/firma-windows.md`](guias/firma-windows.md#cómo-pasar-la-advertencia-de-smartscreen).

## macOS

Un DMG universal, para Mac Intel y Apple Silicon. Se abre y se arrastra rice-anime a Aplicaciones.

**La primera vez, macOS no deja abrirla**, porque la app no está notarizada por Apple ([ADR 0006](adr/0006-firma-gratuita.md)). Desde macOS 15 ya no basta con clic derecho → Abrir:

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

## Linux

Para x64. En Ubuntu y Debian conviene el `.deb`: la AppImage también funciona, pero en Ubuntu 23.10 y posteriores corre sin el sandbox de Chromium, porque el sistema solo se lo permite a los programas instalados.

- **`.deb`:** `sudo apt install ./rice-anime-*.deb` lo instala en `/opt/rice-anime`, con sus dependencias, y asocia los enlaces `rice-anime://`.
- **AppImage:** no se instala. Se le da permiso de ejecución (`chmod +x`) y se abre. No necesita `libfuse2`.

Nadie instala una AppImage, así que ella misma se asocia a los enlaces `rice-anime://` cada vez que se abre: escribe `rice-anime-appimage.desktop` en `$XDG_DATA_HOME/applications` (`~/.local/share/applications`), que no sale en el menú (`apps/desktop/src/main/appimage.ts`). Si se mueve el archivo, hay que abrirla una vez para que los enlaces la sigan. Se llama distinto del que instala el `.deb` para no taparlo.

## Verificar la descarga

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

## Desinstalar

Desinstalar nunca toca la Carpeta raíz: los Episodios se quedan, y también los que estaban a medias (`.part`). Si no quieres conservarlos, bórralos tú.

| Instalada con  | Cómo se quita                | Qué se queda                                                         |
| -------------- | ---------------------------- | -------------------------------------------------------------------- |
| Windows        | Configuración → Aplicaciones | La carpeta de datos, salvo que respondas que sí al borrarla          |
| macOS (`.dmg`) | Mover la app a la Papelera   | La carpeta de datos y, si estaba encendido, el inicio con el sistema |
| `.deb`         | `sudo apt remove rice-anime` | La carpeta de datos y, si estaba encendido, el inicio con el sistema |
| AppImage       | Borrar el archivo            | Lo mismo, el `.desktop` de los enlaces y las actualizaciones bajadas |

Los datos son la sesión, los ajustes y la cola de Descargas. Quien los conserva sigue con la sesión iniciada al volver a instalar la app. Quien los borró entra con su cuenta y elige la misma Carpeta raíz: la app busca en ella los Episodios de los Animes que sigue y los marca como descargados, sin bajarlos otra vez.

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
