<div align="center">

<img src="apps/desktop/build/icon.png" alt="" width="96">

# rice-anime

**Dile qué Animes estás viendo y los Episodios nuevos bajan solos a tu computadora.**

App de escritorio gratuita para Windows, macOS y Linux. Busca en AnimeAV1 y, cuando hace falta, en AnimeFLV y en jkanime.

[**Descargar**](https://github.com/mickel-arroz/rice-anime/releases/latest) · [Primeros pasos](#primeros-pasos) · [Preguntas frecuentes](#preguntas-frecuentes) · [Novedades](CHANGELOG.md)

[![Última versión](https://img.shields.io/github/v/release/mickel-arroz/rice-anime?label=versi%C3%B3n&color=9aa5ff)](https://github.com/mickel-arroz/rice-anime/releases/latest)
![Windows, macOS y Linux](https://img.shields.io/badge/Windows%20%7C%20macOS%20%7C%20Linux-141414)

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/imagenes/inicio-claro.png">
  <img src="docs/imagenes/inicio-oscuro.png" alt="El Inicio de rice-anime: Animes nuevos, los que estás viendo con sus Episodios, los Últimos agregados y una Descarga a la mitad" width="900">
</picture>

</div>

## Qué hace

- **Descarga sola.** Cada 4 horas revisa si salió algo de lo que sigues y lo guarda en tu carpeta. Prefiere 1080p, y se queda con 720p si así no tiene que pedirte una verificación.
- **Baja también lo que elijas.** Un Episodio o varios sueltos, aunque no sigas el Anime.
- **Reconoce lo que ya tienes.** Busca en tu carpeta los Episodios de lo que sigues y no los baja otra vez.
- **Aguanta los cortes.** Si se va internet o apagas la computadora, sigue la próxima vez. Si un Servidor de video falla, prueba con otro.
- **Te enseña lo nuevo.** El Inicio muestra los Animes recién añadidos y te avisa de ellos. Los que no te interesan se quitan con un clic.
- **Recuerda lo que ya viste.** Marca un Anime terminado como Visto, ponle estrellas y tenlo en su propia lista.
- **Ordena las temporadas.** En cada Anime ves sus precuelas, secuelas y películas en una línea de tiempo.
- **Va contigo.** Entra con la misma cuenta en otra computadora y tendrás la misma lista. También ves qué Episodios tiene cada una.
- **No estorba.** Al cerrar la ventana se queda en la bandeja del sistema y sigue trabajando.

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: light)" srcset="docs/imagenes/descargas-claro.png">
        <img src="docs/imagenes/descargas-oscuro.png" alt="Descargas: el Episodio que está bajando y la cola de cada Anime">
      </picture>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: light)" srcset="docs/imagenes/detalle-claro.png">
        <img src="docs/imagenes/detalle-oscuro.png" alt="El Detalle de un Anime, con sus relacionados por año">
      </picture>
    </td>
  </tr>
  <tr>
    <td align="center">Lo que está bajando y lo que sigue</td>
    <td align="center">Un Anime y sus relacionados</td>
  </tr>
</table>

<sub>Los Animes y las carátulas de las capturas son inventados.</sub>

## Instalar la app

Baja el archivo de tu sistema de la [página de descargas](https://github.com/mickel-arroz/rice-anime/releases/latest), y de ningún otro sitio:

| Sistema                          | Archivo                                      | La primera vez                                                                                     |
| -------------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| **Windows** 10 y 11 (x64)        | `rice-anime-<versión>-win-x64.exe`           | Si sale "Windows protegió su PC", pulsa **Más información** y **Ejecutar de todas formas**         |
| **macOS**, Intel y Apple Silicon | `rice-anime-<versión>-mac-universal.dmg`     | Ábrela, cierra el aviso y ve a **Ajustes del Sistema → Privacidad y seguridad → Abrir igualmente** |
| **Debian y Ubuntu** (x64)        | `rice-anime-<versión>-linux-amd64.deb`       | `sudo apt install ./rice-anime-*.deb`                                                              |
| **Otros Linux** (x64)            | `rice-anime-<versión>-linux-x86_64.AppImage` | `chmod +x rice-anime-*.AppImage`, y ábrela                                                         |

Los avisos de Windows y macOS salen porque la app no lleva una firma de pago. [`docs/instalar.md`](docs/instalar.md) explica cada sistema con detalle, cómo comprobar que la descarga es la original y cómo desinstalarla.

**Actualizaciones:** la app las busca sola. En Windows y con la AppImage se instalan al pulsar **Reiniciar para actualizar**. En macOS y con el `.deb` te avisa, y se baja de esa misma página.

## Primeros pasos

1. Abre rice-anime y pulsa **Iniciar sesión con Google**. Se termina en tu navegador.
2. Busca un Anime y ábrelo.
3. Pulsa **Estoy viendo**, elige desde qué Episodio, o **Solo los nuevos** si no está finalizado, y confírmalo.
4. Abajo, pulsa **Activar**, elige la carpeta donde quieres los videos y enciende **Esta PC descarga episodios**.

Ya puedes cerrar la ventana. Para salir del todo, usa **Salir** en el icono de la bandeja.

## Preguntas frecuentes

<details>
<summary><b>¿Por qué me pide pasar una verificación?</b></summary>

A veces jkanime comprueba que eres una persona. Pulsa **Pasar verificación** y resuélvela en la ventana que se abre: la app no puede hacerlo por ti. Mientras tanto, los Episodios que la necesitan esperan y los demás siguen bajando.

</details>

<details>
<summary><b>El video se oye pero no se ve, o va a tirones</b></summary>

Algunos videos usan el códec AV1, que no todos los reproductores traen. El archivo no está dañado.

- **Lo más fácil, en cualquier sistema:** ábrelo con [VLC](https://www.videolan.org/vlc/) o [mpv](https://mpv.io), al día.
- **Con el reproductor de Windows:** instala gratis "AV1 Video Extension" desde Microsoft Store.
- **En macOS:** QuickTime solo lo reproduce en los Mac con chip M3 o posterior. En los demás, usa VLC.
- **Si va a tirones también en VLC,** la computadora no puede con él. Míralo en otra, o conviértelo a H.264, por ejemplo con [HandBrake](https://handbrake.fr).

</details>

<details>
<summary><b>¿Cuánto espacio ocupa?</b></summary>

Depende del Episodio: los que se probaron ocupan desde menos de 30 MB hasta más de 400 MB. La app no empieza una Descarga si quedan menos de 10 GB libres, y nunca borra tus videos por su cuenta.

</details>

<details>
<summary><b>¿Puedo borrar o mover los videos?</b></summary>

Sí, son archivos normales, en una carpeta por Anime. Si borras uno, la app lo nota y no lo baja sola otra vez. Para recuperarlo, usa **Volver a descargar**.

</details>

<details>
<summary><b>Reinstalé la app y mis videos siguen en la carpeta. ¿Los baja otra vez?</b></summary>

No, si los encuentra. Elige la misma carpeta: la app busca ahí los Episodios de los Animes que sigues y los marca como descargados. Para repetirlo, usa **Validar todos** en Ajustes, o **Validar** en un Anime al que le falten.

Se guía por el nombre: una carpeta con el título del Anime y archivos como `07.mp4` o `Episodio 7.mp4`. No comprueba si el video está completo. Si alguno quedó cortado, usa **Volver a descargar**.

</details>

<details>
<summary><b>¿Qué datos guarda?</b></summary>

En el servidor de rice-anime: tu nombre, correo y foto de Google, los Animes que sigues o descartas, tus computadoras y qué Episodios tiene cada una. Los videos se quedan en tu computadora. No hay anuncios ni analíticas.

</details>

<details>
<summary><b>¿Hay versión para Android?</b></summary>

No. Es solo de escritorio. Los videos son archivos normales, así que puedes copiarlos a tu teléfono.

</details>

**¿Algo no funciona?** [Abre un issue](https://github.com/mickel-arroz/rice-anime/issues/new/choose) y cuenta qué hiciste, qué pasó y en qué sistema.

## Para quien programa

Es un monorepo de TypeScript: Electron y React en el escritorio, y Hono sobre Cloudflare Workers con Turso en la API.

```bash
pnpm install
pnpm dev:api      # la API, en http://localhost:8787
pnpm dev:desktop  # la app, en otra terminal
```

| Documento                                               | Para qué                                                       |
| ------------------------------------------------------- | -------------------------------------------------------------- |
| [`docs/desarrollo.md`](docs/desarrollo.md)              | Arrancar el proyecto, la base local y las comprobaciones       |
| [`docs/como-funciona.md`](docs/como-funciona.md)        | Qué hace cada parte y dónde está                               |
| [`docs/publicar.md`](docs/publicar.md)                  | Poner la API en internet, sacar una versión y los instaladores |
| [`GLOSSARY.md`](GLOSSARY.md) y [`docs/adr/`](docs/adr/) | El vocabulario y las decisiones                                |

## Aviso

rice-anime no aloja ni distribuye videos, y no tiene relación con AnimeAV1, AnimeFLV, jkanime ni los dueños de las series. Usa los enlaces que esos sitios publican. Cada persona responde de lo que descarga y de cumplir las leyes de su país.

## Licencia

El código es libre, con licencia [MIT](LICENSE): puedes usarlo, cambiarlo y compartirlo si conservas el aviso de autoría.

La app incluye [FFmpeg](https://ffmpeg.org) y [yt-dlp](https://github.com/yt-dlp/yt-dlp), cada uno con [su licencia](docs/publicar.md#licencias-de-lo-que-se-incluye).
