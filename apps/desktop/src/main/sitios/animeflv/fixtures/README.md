# Fixtures de AnimeFLV

HTML real de AnimeFLV (`animeflv.at`), para probar el lector sin conectarse al sitio. Lo guardó el dueño del repo el 2026-12-30, navegando sin sesión en una ventana de Electron, en el momento en que la app lee la página (`dom-ready`). Es el del DOM (`outerHTML`), así que puede tener cambios que ya hicieron los scripts de la página.

| Archivo                        | Origen                                                                                   |
| ------------------------------ | ---------------------------------------------------------------------------------------- |
| `inicio.html`                  | `/`: los 20 últimos Episodios y los 24 últimos Animes agregados, sin fecha. 4 son estrenos |
| `horario.html`                 | `/horario/`: 11 Animes en emisión, cada uno con su último Episodio y cuándo salió        |
| `busqueda.html`                | `/browse/?q=Psyren`: un resultado                                                        |
| `busqueda-sin-resultados.html` | `/browse/?q=` con un texto que no tiene ningún Anime                                     |
| `directorio.html`              | `/browse/`: la primera de 3 páginas. Tiene la misma forma que una búsqueda               |
| `anime-corto.html`             | `/anime/spirit-circle/`: 7 Episodios                                                     |
| `anime-largo.html`             | `/anime/dragon-ball-super-beerus/`: 12 Episodios. No se guardó ninguno con más           |
| `anime-sin-episodios.html`     | Un Anime anunciado que todavía no tiene ninguno                                          |
| `episodio.html`                | `/ver/gensou-suikoden-12/`: VOE, Byse y MP4Upload                                        |
| `no-encontrada.html`           | Una dirección que no existe, respondida con un 404                                       |

Los Episodios de un Anime y los reproductores de cada uno están en un script (`afl-anime-js-before`), en las variables `episodes` y `videos`.

## Lo que no se ha visto

- **Un Anime terminado.** Todas las páginas guardadas dicen "En emisión". "Finalizado" es como lo llama el filtro del directorio, y así se espera en la página.
- **Un Episodio con decimales,** como un 6.5. Los de las pruebas son derivados, y se supone que su dirección acaba en `-6.5/`. Si es otra, ese Episodio no se encuentra en AnimeFLV y se busca en el siguiente Sitio.
- **La página de una OVA o de un especial.** Sus clases, `ova` y `special`, son las del filtro del directorio. `movie` sí se ha visto, en un resultado.
- **Un Episodio doblado.** Ninguna página distingue los idiomas: si lo publicara, se bajaría como los demás.
- **Una dirección que lleve a otra.** Por si acaso, se comprueba que la página sea del Anime y del Episodio que se pidió.
- **Su Verificación anti-bots:** no la ha pedido. Las pruebas usan la de jkanime.

## La fecha del próximo Episodio

`anime_info` trae una fecha que la página enseña como "PROXIMO EPISODIO". No se usa. De 7 Animes que la traían, mirados el 2026-12-30, en 5 ya había pasado, y 4 de esos tenían 12 Episodios y seguían "En emisión".

## Saneado

- Solo queda el cuerpo de cada página y el script con los datos. Fuera la cabecera, el pie, los demás scripts, los estilos, los formularios, los anuncios, los botones, las noticias, la barra lateral y los comentarios.
- Las sinopsis están recortadas.
- Los ids de los videos son de prueba (`id-de-prueba-1`…).
- No hay cookies, claves de formularios, ids de analítica, nombres de usuarios ni datos de ninguna persona.

Al guardar una página nueva, haz lo mismo y busca los valores originales en el resultado: el repo es público.
