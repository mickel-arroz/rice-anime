# Fixtures de jkanime

HTML y respuestas reales de jkanime, para probar el lector sin conectarse al sitio. Se capturaron el 2026-12-23, y las páginas de Episodio el 2026-12-24, en una ventana de Electron, con la Verificación anti-bots pasada a mano. El HTML es el del DOM ya ejecutado (`outerHTML`), así que puede tener cambios que hicieron los scripts de la página.

| Archivo                                                           | Origen                                                                                                                  |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `inicio.html`                                                     | `/`, con los Últimos agregados: 3 Animes estrenan su Episodio 1, uno con sus 12 de golpe                               |
| `inicio-con-especial.derivada.html`                               | **Derivada** de la anterior: el Episodio 12 de Juuou Mujin Dandivine, el segundo de la lista, pasa a ser el 6.5 en su enlace, su etiqueta y el texto de su imagen. La muestra no tenía ningún Episodio especial, así que es un supuesto que jkanime lo enlace así |
| `inicio-sin-episodio-1.derivada.html`                             | **Derivada** de `inicio.html`, sin el Episodio 1 de Zhen Hun Jie 5th Season, Luo Xiaohei Zhanji: Xueqian Pian y Jian Wangchao 2; los demás suyos se quedan. **No comprobado** con una página real: la muestra siempre tenía alguno, y conseguir otra exige pasar la verificación |
| `busqueda.html`                                                   | `/buscar/one%20piece/`, 22 resultados                                                                                   |
| `busqueda-aproximada.html`                                        | `/buscar/zzqxwv/`: nada se llama así, y jkanime sugiere 2 Animes parecidos                                              |
| `busqueda-sin-resultados.derivada.html`                           | **Derivada** de la anterior, sin las 2 sugerencias                                                                      |
| `anime-corto.html`                                                | `/kikansha-no-mahou-wa-tokubetsu-desu-2nd-season/`                                                                      |
| `anime-largo.html`                                                | `/one-piece/`                                                                                                           |
| `anime-nuevo-diseno.html`                                         | `/umayuru-full-gate/`, capturada el 2026-12-30, con el diseño que jkanime estrenó a finales de diciembre. Las demás páginas de Anime son del diseño anterior |
| `no-encontrada.html`                                              | `/no-existe-este-anime-zz/`, respondida con un 404                                                                      |
| `verificacion.html`                                               | El reto de Cloudflare al abrir `/` con una sesión vacía, respondido con un 403                                          |
| `episodios-corto-pagina-1.json`                                   | `POST /ajax/episodes/4956/1`, la única página                                                                           |
| `episodios-largo-pagina-1.json`, `episodios-largo-pagina-74.json` | `POST /ajax/episodes/201/<página>`, la primera y la última                                                              |
| `episodios-con-especial.derivada.json`                            | **Derivada** de `episodios-corto-pagina-1.json`: el `number` 7 pasa a 6.5. La muestra no tenía ningún Episodio especial |
| `episodio-reciente.html`                                          | `/juuou-mujin-dandivine/12/`: 2 reproductores propios de jkanime y 9 externos                                            |
| `episodio-antiguo.html`                                           | `/one-piece/1/`: con Tengu, y con Desu y Magi repetidos                                                                  |
| `episodio-con-desuka.html`                                        | `/durarara/1/`: con Desuka                                                                                               |

Los Servidores de video de un Episodio salen de un script: `video[n]` son los reproductores propios de jkanime, cuyo nombre está en el botón con ese `data-id`, y `servers` los externos, con su URL en base64. Mediafire y 1Fichier están en `servers` pero no tienen botón: solo ofrecen una página de descarga. No hay muestra de un Episodio especial, ni de uno sin Servidores.

No se capturó ninguna búsqueda sin resultados de verdad: con un texto inventado, jkanime sugirió otros Animes. Si algún día aparece una página así, debe reemplazar a la derivada.

`inicio.html` reparte los Últimos agregados en pestañas (Animes, Donghuas, Hentai y Ovas), todas en el mismo HTML. La de Ovas repite Episodios de la primera, y añade el número al título. También enlaza Episodios de otro sitio, `hentaijk.com`, mezclados con los de jkanime (clase `mayor-edad`). Se conservan para que el lector demuestre que no los toma.

## Saneado

- Fuera los scripts, los estilos, los `iframe` y los anuncios. Solo queda, en las páginas de Anime, el script que pide los Episodios, porque de ahí sale el id numérico. En la del diseño nuevo, solo las líneas de esa petición, y sin el tráiler, que nombra a un usuario de jkanime.
- En las páginas de Episodio queda también el script con sus Servidores de video. Los ids de los archivos, los slugs, las claves de Mega y los tokens de esas URL son de prueba, y el base64 se volvió a generar con ellos.
- El token CSRF, el Ray ID, los nonces, los tokens del reto y los nombres generados por Cloudflare están reemplazados por textos de prueba.
- No hay cookies, IP, ids de analítica ni datos de ningún Usuario.

Al capturar una página nueva, haz lo mismo y busca los valores originales en el resultado: el repo es público.
