import { type CheerioAPI, load } from "cheerio/slim";
import { type AnimeEncontrado, jkanimeImageHosts } from "../../shared/jkanime.ts";

/** Una página de jkanime tal como llegó. Es contenido no confiable. */
export interface Page {
  status: number;
  html: string;
}

/** jkanime cambió su página y este lector ya no la entiende: hace falta una versión nueva. */
export class PageChangedError extends Error {
  override name = "PageChangedError";
}

const siteUrl = "https://jkanime.net/";

/**
 * ¿Es el reto de Cloudflare? No basta con ver scripts de Cloudflare, que también cargan las páginas
 * normales: estas dos marcas solo están en la página del reto, que nunca llega con un 200.
 */
export function isVerificationPage({ status, html }: Page) {
  return (
    status >= 400 &&
    /window\._cf_chl_opt\s*=|\/cdn-cgi\/challenge-platform\/[^"'\s]*\/orchestrate\//.test(html)
  );
}

/** Los Animes de una página de búsqueda. Una lista vacía es que jkanime no encontró ninguno. */
export function readSearch(html: string): AnimeEncontrado[] {
  const $ = load(html);
  const list = $(".page_directorio");
  if (list.length === 0) throw new PageChangedError("La búsqueda no trae la lista de resultados");

  const items = list.children().toArray();
  const animes = items.flatMap((item) => readSearchItem($, item) ?? []);
  if (items.length > 0 && animes.length === 0) {
    throw new PageChangedError("Los resultados de la búsqueda tienen otra estructura");
  }
  return animes;
}

function readSearchItem($: CheerioAPI, item: Parameters<CheerioAPI>[0]): AnimeEncontrado | null {
  const link = $(item).find("h5 a").first();
  const slug = animeSlug(link.attr("href"));
  const title = link.text().trim();
  if (!slug || !title) return null;
  return { slug, title, imageUrl: imageUrl($(item).find("[data-setbg]").attr("data-setbg")) };
}

/** El slug de un enlace a la página de un Anime, o `null` si lleva a otra cosa. */
function animeSlug(href: string | undefined) {
  const url = parseUrl(href);
  if (url?.origin !== new URL(siteUrl).origin) return null;
  return /^\/([\w-]+)\/?$/.exec(url.pathname)?.[1] ?? null;
}

/** La URL de una imagen, solo si es de los sitios que la ventana puede cargar. */
function imageUrl(src: string | undefined) {
  const url = parseUrl(src);
  const allowed = url?.protocol === "https:" && jkanimeImageHosts.includes(url.host);
  return allowed ? url.href : null;
}

function parseUrl(href: string | undefined) {
  return href ? URL.parse(href, siteUrl) : null;
}
