import {
  type Alta,
  alta,
  animeflv,
  animeflvUnusedServidores,
  type EstadoDeAnime,
  episodioNumber,
  type InicioUpload,
  maxDescriptionLength,
  maxTitleLength,
  nameKey,
  type TipoDeAnime,
  type UltimoAgregado,
  ultimoAgregado,
} from "@rice-anime/shared";
import { type CheerioAPI, load } from "cheerio/slim";
import { z } from "zod";
import type { AnimeEncontrado, PaginaDeBusqueda } from "../../../shared/sitios.ts";
import {
  type AnimeLeido,
  type AnimeOptions,
  type Horario,
  maxGeneroLength,
  type Page,
  PageChangedError,
  type Servidor,
  type ServidoresLeidos,
  servidorKey,
  type UltimoPublicado,
} from "../adapter.ts";
import { createLinks } from "../links.ts";
import { readLiteral } from "../literal.ts";

const links = createLinks(animeflv);

type Element = Parameters<CheerioAPI>[0];

/** Lo que dice AnimeFLV cuando no encuentra ninguno. */
const noResults = nameKey("No se encontraron resultados");

/** Los Animes de una página de búsqueda. Una lista vacía es que AnimeFLV no encontró ninguno. */
export function readSearch(html: string, page: number): PaginaDeBusqueda {
  const $ = load(html);
  const items = $("main ul.ListAnimes > li").toArray();
  if (items.length === 0) {
    if (nameKey($("main .WdgtCn").text()) === noResults) return { animes: [], nextPage: null };
    throw new PageChangedError("La búsqueda no trae la lista de resultados");
  }
  const animes = items.flatMap((item) => readCard($, item) ?? []);
  if (animes.length === 0) {
    throw new PageChangedError("Los resultados de la búsqueda tienen otra estructura");
  }
  const hasNext = $("ul.pagination a")
    .toArray()
    .some((link) => searchPageOf($(link).attr("href")) === page + 1);
  return { animes, nextPage: hasNext ? page + 1 : null };
}

/** A qué página de una búsqueda lleva un enlace. */
function searchPageOf(href: string | undefined) {
  const url = links.ownUrl(href);
  return url?.pathname === "/browse/" ? Number(url.searchParams.get("page")) : null;
}

/** El recuadro de un Anime, que es igual en una búsqueda y en el inicio. */
function readCard($: CheerioAPI, item: Element): AnimeEncontrado | null {
  const slug = animeSlug($(item).find("a").first().attr("href"));
  const title = $(item).find("h3.Title").first().text().trim();
  if (!slug || !title) return null;
  // La del recuadro que sale al pasar el ratón. AnimeFLV ya la trae recortada.
  const description = $(item).find(".Description p").not(":has(.Type)").first().text().trim();
  return {
    ...{ sitio: animeflv.id, slug, title },
    imageUrl: links.ownImage($(item).find("img").first().attr("src")),
    tipo: readTipo($(item).find(".Type").first()),
    ...(description && { description: description.slice(0, maxDescriptionLength) }),
  };
}

/** Cómo marca cada tipo, con una clase. No distingue las ONA. */
const tipos: [string, TipoDeAnime][] = [
  ["tv", "series"],
  ["movie", "movie"],
  ["ova", "ova"],
  ["special", "special"],
];
const readTipo = (badge: ReturnType<CheerioAPI>) =>
  tipos.find(([name]) => badge.hasClass(name))?.[1] ?? null;

/** El inicio, que trae los Últimos agregados y los Animes recién añadidos. */
export function readInicio(html: string): InicioUpload {
  const $ = load(html);
  const byEpisodio = new Map<string, UltimoAgregado>();
  for (const item of $("main ul.ListEpisodios > li").toArray()) {
    const one = readUltimoAgregado($, item);
    const key = one && `${one.slug}/${one.number}`;
    if (key && !byEpisodio.has(key)) byEpisodio.set(key, one);
  }
  // AnimeFLV siempre tiene alguno: no encontrar ninguno es que cambió su página.
  if (byEpisodio.size === 0) {
    throw new PageChangedError("El inicio no trae los Últimos agregados");
  }
  const ultimos = [...byEpisodio.values()];
  return { ultimos, nuevos: readAltas($, ultimos) };
}

function readUltimoAgregado($: CheerioAPI, item: Element): UltimoAgregado | null {
  const number = /^Episodio (\d+(?:\.\d+)?)$/.exec($(item).find(".Capi").text().trim())?.[1];
  const slug = number && episodioSlug($(item).find("a").first().attr("href"), number);
  const parsed = ultimoAgregado.safeParse({
    ...{ sitio: animeflv.id, slug, number: Number(number) },
    title: $(item).find(".Title").first().text().trim().slice(0, maxTitleLength),
    imageUrl: links.ownImage($(item).find("img").first().attr("src")),
  });
  return parsed.data ?? null;
}

/**
 * De los Animes que AnimeFLV añadió hace menos, los que estrena: los que marca así o publican su Episodio 1. Los
 * demás son también temporadas antiguas, que añade de golpe y sin decir cuándo.
 */
function readAltas($: CheerioAPI, ultimos: UltimoAgregado[]): Alta[] {
  const estrenos = new Set(ultimos.filter(({ number }) => number === 1).map(({ slug }) => slug));
  const cards = $("main ul.ListAnimes > li")
    .toArray()
    .flatMap((item) => {
      const card = readCard($, item);
      return card ? { ...card, isMarked: $(item).find(".Estreno").length > 0 } : [];
    });
  // Siempre hay alguno: si no se entiende ninguno cambió esa lista, y lo demás sigue sirviendo.
  if (cards.length === 0) {
    console.error(`El inicio de ${animeflv.name} no trae los Animes recién añadidos`);
  }
  const bySlug = new Map<string, Alta>();
  for (const card of cards) {
    if (bySlug.has(card.slug) || !(card.isMarked || estrenos.has(card.slug))) continue;
    const { sitio, slug, title, imageUrl, tipo } = card;
    const { data } = alta.safeParse({
      ...{ sitio, slug, title: title.slice(0, maxTitleLength), imageUrl },
      tipo: tipo ?? undefined,
    });
    if (data) bySlug.set(slug, data);
  }
  return [...bySlug.values()];
}

const publishedAt = z.iso
  .datetime({ offset: true })
  .transform((time) => new Date(time).toISOString());

/** El horario, que trae los Animes en emisión con su último Episodio. */
export function readHorario(html: string): Horario {
  const $ = load(html);
  const horario = new Map<string, UltimoPublicado>();
  for (const link of $("a.afl-disc-card__last").toArray()) {
    const slug = animeSlug($(link).attr("href"));
    const number = /^Último capítulo: (\d+(?:\.\d+)?)$/.exec(
      $(link).find("span").first().text().trim(),
    )?.[1];
    const time = publishedAt.safeParse($(link).find("time").attr("datetime"));
    const parsed = episodioNumber.safeParse(Number(number));
    if (slug && parsed.success && time.success) {
      horario.set(slug, { number: parsed.data, publishedAt: time.data });
    }
  }
  if (horario.size === 0) throw new PageChangedError("El horario no trae ningún Anime");
  return horario;
}

/** Los nombres de su directorio. Los demás, como "Próximamente", no se usan. */
const estados = new Map<string, EstadoDeAnime>([
  [nameKey("En emisión"), "airing"],
  [nameKey("Finalizado"), "finished"],
]);

/** Cada Episodio es una lista: su número, su id, su dirección y su imagen. */
const episodes = z.array(z.tuple([episodioNumber], z.unknown()));

/** El id de un Anime, su título y su slug. Detrás puede ir una fecha. */
const animeInfo = z.tuple([z.unknown(), z.unknown(), z.string()], z.unknown());

interface ReadAnimeOptions extends Pick<AnimeOptions, "known" | "horario"> {
  slug: string;
}

/**
 * Lee la página de un Anime, que trae todos sus Episodios. `null` es que AnimeFLV no lo tiene. Con `known`, solo
 * trae los que van después, si la lista cuadra.
 *
 * No da la fecha prevista: la que enseña como "PROXIMO EPISODIO" sigue ahí, ya pasada, cuando el Anime terminó.
 */
export function readAnime(
  { status, html }: Page,
  { slug, known, horario }: ReadAnimeOptions,
): AnimeLeido | null {
  if (status === 404) return null;
  const $ = load(html);
  const title = $(".Ficha h1.Title").first().text().trim();
  if (!title) throw new PageChangedError("La página del Anime no trae su título");
  // Si la dirección no existe, puede llevar a otro que empiece igual.
  if (readVariable($, "anime_info", animeInfo)[2] !== slug) return null;
  const all = new Set(readVariable($, "episodes", episodes).map(([number]) => number));
  const numbers = [...all].sort((a, b) => a - b);
  const listed = { count: numbers.length, last: numbers.at(-1) ?? null };
  const published = horario?.get(slug);
  const isPrefix = known !== null && (numbers[known.count - 1] ?? null) === known.last;
  const ficha = {
    title: title.slice(0, maxTitleLength),
    imageUrl: links.ownImage($(".AnimeCover img").first().attr("src")),
    description: readDescription($),
    tipo: readTipo($(".Ficha .Type").first()),
    estado: estados.get(nameKey($(".AnmStts").first().text())) ?? null,
    episodios: numbers.slice(isPrefix ? known.count : 0).map((number) => ({
      number,
      ...(number === published?.number && { publishedAt: published.publishedAt }),
    })),
    listed,
  };
  // No dice con qué otros Animes está relacionado.
  return { ficha, generos: readGeneros($), relacionados: { startDate: null, animes: [] } };
}

function readDescription($: CheerioAPI) {
  const paragraphs = $("main .Description p").toArray();
  const texts = paragraphs.map((paragraph) => {
    $(paragraph).find("br").replaceWith("\n");
    return $(paragraph).text().trim();
  });
  return texts.filter(Boolean).join("\n\n").slice(0, maxDescriptionLength) || null;
}

function readGeneros($: CheerioAPI): string[] {
  const names = $(".Nvgnrs a")
    .toArray()
    .map((link) => $(link).text().trim())
    .filter((name) => name !== "" && name.length <= maxGeneroLength);
  return [...new Set(names)];
}

const videos = z.array(z.object({ title: z.string().trim().min(1), code: z.string() }));
const unused = new Set(animeflvUnusedServidores.map(servidorKey));

/**
 * Los Servidores de video de la página de un Episodio, en su orden. Si es la de otro, como al llevar a uno que
 * empieza igual, es que AnimeFLV no lo tiene.
 */
export function readServidores(
  { status, html }: Page,
  { slug, number }: { slug: string; number: number },
): ServidoresLeidos {
  if (status === 404) return [];
  const $ = load(html);
  const found = readVariable($, "videos", videos);
  const anime = $(".Brdcrmb a")
    .toArray()
    .flatMap((link) => animeSlug($(link).attr("href")) ?? [])[0];
  if (!anime) throw new PageChangedError("El Episodio no dice de qué Anime es");
  if (anime !== slug || readVariable($, "episode_number", z.number()) !== number) return [];
  const byUrl = new Map<string, Servidor>();
  for (const { title, code } of found) {
    const url = URL.parse(code);
    if (!url || !/^https?:$/.test(url.protocol) || byUrl.has(url.href)) continue;
    byUrl.set(url.href, { name: title, playerUrl: url.href, sizeBytes: null, tab: null });
  }
  if (found.length > 0 && byUrl.size === 0) {
    throw new PageChangedError("Los Servidores de video no traen la URL de su reproductor");
  }
  return [...byUrl.values()].filter(({ name }) => !unused.has(servidorKey(name)));
}

/** Una de las variables que AnimeFLV deja en un script de la página, sin ejecutarlo. */
function readVariable<T>($: CheerioAPI, name: string, shape: z.ZodType<T>): T {
  const start = $("script")
    .toArray()
    .map((script) => $(script).text().split(`var ${name} = `, 2)[1])
    .find((text) => text !== undefined);
  if (start === undefined) throw new PageChangedError(`La página no trae "${name}"`);
  const { data, error } = shape.safeParse(readLiteral(start));
  if (error) throw new PageChangedError(`"${name}" cambió: ${error.message}`);
  return data as T;
}

/** El slug de un enlace a la página de un Anime, o `null` si lleva a otra cosa. */
function animeSlug(href: string | undefined) {
  return /^\/anime\/([\w-]+)\/?$/.exec(links.ownUrl(href)?.pathname ?? "")?.[1] ?? null;
}

/** El del Anime de un enlace a ese Episodio, que lleva los dos: `/ver/karin-3/`. */
function episodioSlug(href: string | undefined, number: string) {
  const [, name = ""] = /^\/ver\/([\w.-]+)\/?$/.exec(links.ownUrl(href)?.pathname ?? "") ?? [];
  return name.endsWith(`-${number}`) ? name.slice(0, -number.length - 1) : null;
}
