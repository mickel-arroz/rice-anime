import {
  episodioNumber,
  imageUrl as imageUrlSchema,
  maxDescriptionLength,
  maxTitleLength,
} from "@rice-anime/shared";
import { type CheerioAPI, load } from "cheerio/slim";
import { z } from "zod";
import type { AnimeEncontrado } from "../../shared/jkanime.ts";

/** Una página de jkanime tal como llegó. Es contenido no confiable. */
export interface Page {
  status: number;
  html: string;
  /** Cloudflare marcó la respuesta como un reto. Hace falta en las que no son una página. */
  challenged?: boolean;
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
export function isVerificationPage({ status, html, challenged = false }: Page) {
  if (challenged) return true;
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

/** Lo que trae la página de un Anime. Sus Episodios no vienen en ella: se piden aparte. */
export interface AnimePage {
  title: string;
  imageUrl: string | null;
  description: string | null;
  /** Lo que pide jkanime para dar la lista de Episodios. */
  list: { id: string; token: string };
}

/** Lee la página de un Anime. `null` es que jkanime no lo tiene. */
export function readAnime({ status, html }: Page): AnimePage | null {
  if (status === 404) return null;
  const $ = load(html);
  const info = $(".anime_info").first();
  // Los de las etiquetas para redes traen texto añadido, o están cortados.
  const title = info.find("h3").first().text().trim();
  const id = /\/ajax\/episodes\/(\d+)\//.exec(html)?.[1];
  const token = $('meta[name="csrf-token"]').attr("content");
  if (!title || !id || !token) {
    throw new PageChangedError("La página del Anime no trae su título o su lista de Episodios");
  }
  return {
    title: title.slice(0, maxTitleLength),
    imageUrl: imageUrl($('meta[property="og:image"]').attr("content")),
    description: info.find("p.scroll").text().trim().slice(0, maxDescriptionLength) || null,
    list: { id, token },
  };
}

/** Una de las páginas en las que jkanime reparte los Episodios de un Anime. */
export interface EpisodioPage {
  page: number;
  lastPage: number;
  perPage: number;
  /** Cuántos Episodios tiene el Anime en total. */
  total: number;
  episodios: { id: number; number: number }[];
}

const episodioPageSchema = z
  .object({
    current_page: z.int().positive(),
    last_page: z.int().positive(),
    per_page: z.int().positive(),
    total: z.int().nonnegative(),
    data: z.array(z.object({ id: z.int(), number: episodioNumber })),
  })
  .refine((page) => page.last_page === Math.max(1, Math.ceil(page.total / page.per_page)));

/** Lee la respuesta de jkanime, en JSON, con una página de Episodios. */
export function readEpisodioPage(json: string): EpisodioPage {
  let body: unknown;
  try {
    body = JSON.parse(json);
  } catch {
    throw new PageChangedError("La lista de Episodios no es JSON");
  }
  const { data, error } = episodioPageSchema.safeParse(body);
  if (!data) throw new PageChangedError(`La lista de Episodios cambió: ${error.message}`);
  return {
    page: data.current_page,
    lastPage: data.last_page,
    perPage: data.per_page,
    total: data.total,
    episodios: data.data,
  };
}

/** El slug de un enlace a la página de un Anime, o `null` si lleva a otra cosa. */
function animeSlug(href: string | undefined) {
  const url = parseUrl(href);
  if (url?.origin !== new URL(siteUrl).origin) return null;
  return /^\/([\w-]+)\/?$/.exec(url.pathname)?.[1] ?? null;
}

/** La URL de una imagen, solo si es de los sitios que la ventana puede cargar. */
function imageUrl(src: string | undefined) {
  return imageUrlSchema.safeParse(parseUrl(src)?.href).data ?? null;
}

function parseUrl(href: string | undefined) {
  return href ? URL.parse(href, siteUrl) : null;
}
