import { readFileSync } from "node:fs";
import { join } from "node:path";

export const fixture = (name: string) =>
  readFileSync(join(import.meta.dirname, "fixtures", name), "utf8");

/**
 * Los enlaces a las páginas de una búsqueda, como los trae `busqueda.html`, que es la 1 de 3. Los de las
 * demás son derivados: no hay ninguna guardada.
 */
export const searchLinks = (page: number, pages: number) => {
  const link = (to: number, text = `${to}`) =>
    `<a class="btn btn-sm btn-line font-bold" href="/catalogo?search=one+piece&amp;page=${to}">${text}</a>`;
  return [
    page > 1 ? link(page - 1, "«") : "",
    ...upTo(pages).map((one) => (one === page ? `<span class="btn">${one}</span>` : link(one))),
    page < pages ? link(page + 1, "»") : "",
  ].join("");
};

/** La página de resultados guardada, con los enlaces de otra. Sin ninguna más, no trae enlaces. */
export const searchPage = (page: number, pages: number) =>
  fixture("busqueda.html").replace(
    /<span class="btn btn-sm btn-main[^>]*>1<\/span>.*?(?=<\/div>)/s,
    pages > 1 ? searchLinks(page, pages) : "",
  );

/** Los números de Episodio, del 1 a ese. */
export const upTo = (last: number) => Array.from({ length: last }, (_, index) => index + 1);

/** La página de un Anime, con esos Episodios. Es la de Frieren, o la del fixture que se diga. */
export const animePage = (numbers: number[], name = "anime-corto.html") => {
  const episodes = numbers.map((number, index) => `{id:${5000 + index},number:${number}}`);
  return fixture(name).replace(/episodes:\[.*?\]/, `episodes:[${episodes}]`);
};
