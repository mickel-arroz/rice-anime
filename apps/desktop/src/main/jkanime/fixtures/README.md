# Fixtures de jkanime

HTML y respuestas reales de jkanime, para probar el lector sin conectarse al sitio. Se capturaron el 2026-12-23 en una ventana de Electron, con la Verificación anti-bots pasada a mano. El HTML es el del DOM ya ejecutado (`outerHTML`), así que puede tener cambios que hicieron los scripts de la página.

| Archivo                                                           | Origen                                                                                                                  |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `inicio.html`                                                     | `/`, con los Últimos agregados                                                                                          |
| `inicio-con-especial.derivada.html`                               | **Derivada** de la anterior: el Episodio 12 de Juuou Mujin Dandivine, el segundo de la lista, pasa a ser el 6.5 en su enlace, su etiqueta y el texto de su imagen. La muestra no tenía ningún Episodio especial, así que es un supuesto que jkanime lo enlace así |
| `busqueda.html`                                                   | `/buscar/one%20piece/`, 22 resultados                                                                                   |
| `busqueda-aproximada.html`                                        | `/buscar/zzqxwv/`: nada se llama así, y jkanime sugiere 2 Animes parecidos                                              |
| `busqueda-sin-resultados.derivada.html`                           | **Derivada** de la anterior, sin las 2 sugerencias                                                                      |
| `anime-corto.html`                                                | `/kikansha-no-mahou-wa-tokubetsu-desu-2nd-season/`                                                                      |
| `anime-largo.html`                                                | `/one-piece/`                                                                                                           |
| `no-encontrada.html`                                              | `/no-existe-este-anime-zz/`, respondida con un 404                                                                      |
| `verificacion.html`                                               | El reto de Cloudflare al abrir `/` con una sesión vacía, respondido con un 403                                          |
| `episodios-corto-pagina-1.json`                                   | `POST /ajax/episodes/4956/1`, la única página                                                                           |
| `episodios-largo-pagina-1.json`, `episodios-largo-pagina-74.json` | `POST /ajax/episodes/201/<página>`, la primera y la última                                                              |
| `episodios-con-especial.derivada.json`                            | **Derivada** de `episodios-corto-pagina-1.json`: el `number` 7 pasa a 6.5. La muestra no tenía ningún Episodio especial |

No se capturó ninguna búsqueda sin resultados de verdad: con un texto inventado, jkanime sugirió otros Animes. Si algún día aparece una página así, debe reemplazar a la derivada.

`inicio.html` reparte los Últimos agregados en pestañas (Animes, Donghuas, Hentai y Ovas), todas en el mismo HTML. La de Ovas repite Episodios de la primera, y añade el número al título. También enlaza Episodios de otro sitio, `hentaijk.com`, mezclados con los de jkanime (clase `mayor-edad`). Se conservan para que el lector demuestre que no los toma.

## Saneado

- Fuera los scripts, los estilos, los `iframe` y los anuncios. Solo queda, en las páginas de Anime, el script que pide los Episodios, porque de ahí sale el id numérico.
- El token CSRF, el Ray ID, los nonces, los tokens del reto y los nombres generados por Cloudflare están reemplazados por textos de prueba.
- No hay cookies, IP, ids de analítica ni datos de ningún Usuario.

Al capturar una página nueva, haz lo mismo y busca los valores originales en el resultado: el repo es público.
