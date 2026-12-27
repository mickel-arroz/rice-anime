# Fixtures de AnimeAV1

HTML real de AnimeAV1, para probar el lector sin conectarse al sitio. Se capturó el 2026-12-25, sin sesión, tal como lo entrega el servidor. El 2026-12-25 se comprobó en una ventana de Electron que, cuando la app lee la página (`dom-ready`), el script con sus datos y los resultados siguen ahí, también con los scripts del sitio ya en la caché.

| Archivo                        | Origen                                                                                     |
| ------------------------------ | ------------------------------------------------------------------------------------------ |
| `busqueda.html`                | `/catalogo?search=one+piece`: los 20 primeros de 54                                        |
| `busqueda-sin-resultados.html` | `/catalogo?search=` con un texto que no tiene ningún Anime                                 |
| `anime-corto.html`             | `/media/sousou-no-frieren`: 28 Episodios                                                   |
| `anime-largo.html`             | `/media/one-piece`: 1180 Episodios, todos en la misma página                               |
| `anime-con-especial.html`      | `/media/sword-art-online-ii`: 25 Episodios, con el 14.5. Su `episodesCount` dice 24         |
| `anime-en-emision.html`        | `/media/hotaru-no-yomeiri`: en emisión, con 11 Episodios y la fecha del siguiente          |
| `inicio.html`                  | `/`: los 20 últimos Episodios y los 20 últimos Animes. En su HTML solo quedan 4 Episodios  |
| `horario.html`                 | `/horario`: los 26 Animes en emisión, cada uno con su último Episodio y cuándo salió       |
| `episodio-subtitulado.html`    | `/media/chitose-kun-wa-ramune-bin-no-naka-part-2/11`: solo subtitulado                     |
| `episodio-dos-idiomas.html`    | `/media/sousou-no-frieren/1`: subtitulado y doblado                                        |
| `episodio-especial.html`       | `/media/sword-art-online-ii/14.5`: los dos, con el doblado primero                         |
| `episodio-solo-doblado.html`   | `/media/digimon-adventure/1`: solo doblado                                                 |
| `no-encontrada.html`           | `/media/` con un slug que no existe, respondida con un 404                                 |

Los datos de una página están en su último script, dentro de `kit.start(...)`: `data[2].data` es lo propio de ella. No son JSON, sino un literal de JavaScript. En una búsqueda con resultados son una función que se llama a sí misma, y por eso los resultados se leen del HTML.

Los Servidores de un Episodio están en `embeds`, por idioma: `SUB` es la versión subtitulada y `DUB` la doblada. Si falta una, su clave no está.

Una búsqueda enlaza a sus otras páginas al final de los resultados, con `page` en la ruta. Solo está guardada la primera, de 3: los enlaces de las demás son derivados, y los pone `searchLinks`, en `../testing.ts`. Tampoco se ha visto una página más allá de la última: se supone como la de una búsqueda sin resultados, con su `total`.

No hay muestra de su Verificación anti-bots: no la ha pedido. Usa Cloudflare, como jkanime, y los tests usan la de jkanime.

## Saneado

- Fuera la cabecera, el pie, los scripts (salvo el que trae los datos), los estilos, los `iframe`, los filtros del catálogo y los comentarios de Svelte.
- En las páginas de Anime solo quedan los primeros recuadros. La lista completa de Episodios está en los datos.
- Las sinopsis están recortadas a la primera frase de sus dos primeros párrafos, y los tráileres quitados.
- En las de un Episodio, los ids de los videos son de prueba (`prueba01`…), y `downloads`, con los enlaces de descarga, está vacío.
- En `inicio.html`, las listas de comentarios de los datos (`latestComments` y `latestTopComments`) están vacías: traían nombres de personas.
- `env`, con las claves de Google, Discord y Turnstile del sitio, está vacío.
- No hay cookies, IP, ids de analítica, comentarios ni datos de ninguna persona.

Al capturar una página nueva, haz lo mismo y busca los valores originales en el resultado: el repo es público.
