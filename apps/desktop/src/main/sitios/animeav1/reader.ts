import {
  animeav1,
  animeav1UnusedServidores,
  episodioNumber,
  type FichaUpload,
  hasOwnImage,
  imageUrl as imageUrlSchema,
  type ListedEpisodios,
  maxDescriptionLength,
  maxTitleLength,
} from "@rice-anime/shared";
import { type CheerioAPI, load } from "cheerio/slim";
import { z } from "zod";
import type { AnimeEncontrado } from "../../../shared/sitios.ts";
import {
  type Page,
  PageChangedError,
  type Servidor,
  type ServidoresLeidos,
  servidorKey,
} from "../adapter.ts";
import { readLiteral } from "./literal.ts";

/**
 * Los Animes de una página de búsqueda. Salen del HTML, porque con resultados los datos de la página
 * son una función, y aquí no se ejecuta nada suyo. Una lista vacía es que AnimeAV1 no encontró ninguno.
 */
export function readSearch(html: string): AnimeEncontrado[] {
  const $ = load(html);
  const items = $("article").toArray();
  // Sin ninguno en la página, tienen que decirlo también sus datos.
  if (items.length === 0) {
    readPageData($, noResults);
    return [];
  }
  const animes = items.flatMap((item) => readSearchItem($, item) ?? []);
  if (animes.length === 0) {
    throw new PageChangedError("Los resultados de la búsqueda tienen otra estructura");
  }
  return animes;
}

const noResults = z.object({ results: z.tuple([]), total: z.literal(0) });

function readSearchItem($: CheerioAPI, item: Parameters<CheerioAPI>[0]): AnimeEncontrado | null {
  const slug = animeSlug($(item).find("a").first().attr("href"));
  const title = $(item).find("h3").first().text().trim();
  if (!slug || !title) return null;
  return {
    ...{ sitio: animeav1.id, slug, title },
    imageUrl: imageUrl($(item).find("img").first().attr("src")),
  };
}

const animePage = z.object({
  media: z.object({
    id: z.int().positive(),
    title: z.string().trim().min(1),
    synopsis: z.string().nullish(),
    episodes: z.array(z.object({ number: episodioNumber })),
  }),
});

/**
 * Lee la página de un Anime, que trae todos sus Episodios. `null` es que AnimeAV1 no lo tiene. Con
 * `known`, solo trae los que van después, si la lista cuadra.
 */
export function readAnime(
  { status, html }: Page,
  known: ListedEpisodios | null,
): FichaUpload | null {
  if (status === 404) return null;
  const { media } = readPageData(load(html), animePage);
  const all = new Set(media.episodes.map(({ number }) => number));
  const numbers = [...all].sort((a, b) => a - b);
  // `episodesCount` no cuenta los especiales: la lista es lo que vale.
  const listed = { count: numbers.length, last: numbers.at(-1) ?? null };
  const isPrefix = known !== null && (numbers[known.count - 1] ?? null) === known.last;
  return {
    title: media.title.slice(0, maxTitleLength),
    // `poster` llega siempre vacío: la portada tiene el número del Anime.
    imageUrl: `${animeav1.imagesUrl}covers/${media.id}.jpg`,
    description: media.synopsis?.trim().slice(0, maxDescriptionLength) || null,
    episodios: numbers.slice(isPrefix ? known.count : 0).map((number) => ({ number })),
    listed,
  };
}

const embeds = z.array(z.object({ server: z.string().trim().min(1), url: z.string() })).nullish();
const episodioPage = z.object({ embeds: z.object({ SUB: embeds, DUB: embeds }) });
const unused = new Set(animeav1UnusedServidores.map(servidorKey));

/**
 * Los Servidores de video subtitulados de la página de un Episodio, en su orden. Van por idioma, y el que
 * falta no está: ni siquiera como una lista vacía.
 */
export function readServidores({ status, html }: Page): ServidoresLeidos {
  if (status === 404) return [];
  const { SUB, DUB } = readPageData(load(html), episodioPage).embeds;
  if (!SUB?.length) return DUB?.length ? "dubbed-only" : [];
  const byUrl = new Map<string, Servidor>();
  for (const { server, url } of SUB) {
    const playerUrl = URL.parse(url);
    if (!playerUrl || !/^https?:$/.test(playerUrl.protocol)) continue;
    const { href } = playerUrl;
    if (!byUrl.has(href)) {
      byUrl.set(href, { name: server, playerUrl: href, sizeBytes: null, tab: null });
    }
  }
  if (byUrl.size === 0) {
    throw new PageChangedError("Los Servidores de video no traen la URL de su reproductor");
  }
  return [...byUrl.values()].filter(({ name }) => !unused.has(servidorKey(name)));
}

const kitData = z.object({
  data: z.tuple([z.unknown(), z.unknown(), z.object({ data: z.unknown() })]),
});

/** Los datos propios de una página: los que SvelteKit deja en un script para arrancarla. */
function readPageData<T>($: CheerioAPI, shape: z.ZodType<T>): T {
  const start = $("script")
    .toArray()
    .map(
      (script) =>
        $(script)
          .text()
          .split(/\bkit\.start\(\w+, *\w+, */, 2)[1],
    )
    .find((text) => text !== undefined);
  if (start === undefined) throw new PageChangedError("La página no trae sus datos");
  const kit = kitData.safeParse(readLiteral(start));
  const page = shape.safeParse(kit.data?.data[2].data);
  if (!page.success) {
    throw new PageChangedError(`Los datos de la página cambiaron: ${page.error.message}`);
  }
  return page.data;
}

/** El slug de un enlace a la página de un Anime, o `null` si lleva a otra cosa. */
function animeSlug(href: string | undefined) {
  const url = parseUrl(href);
  if (url?.origin !== new URL(animeav1.url).origin) return null;
  return /^\/media\/([\w-]+)\/?$/.exec(url.pathname)?.[1] ?? null;
}

/** La URL de una imagen, solo si es de las de AnimeAV1. */
function imageUrl(src: string | undefined) {
  const url = imageUrlSchema.safeParse(parseUrl(src)?.href).data ?? null;
  return hasOwnImage({ sitio: animeav1.id, imageUrl: url }) ? url : null;
}

const parseUrl = (href: string | undefined) => (href ? URL.parse(href, animeav1.url) : null);
