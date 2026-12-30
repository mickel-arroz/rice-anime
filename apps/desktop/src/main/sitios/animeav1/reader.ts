import {
  type Alta,
  alta,
  animeav1,
  animeav1UnusedServidores,
  dayMs,
  type EstadoDeAnime,
  type ExpectedEpisodio,
  episodioNumber,
  fichaSlug,
  type InicioUpload,
  maxDescriptionLength,
  maxTitleLength,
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
  type RelacionadosLeidos,
  type Servidor,
  type ServidoresLeidos,
  servidorKey,
  type UltimoPublicado,
} from "../adapter.ts";
import { createLinks } from "../links.ts";
import { readLiteral } from "../literal.ts";

const links = createLinks(animeav1);

/**
 * Los Animes de una página de búsqueda. Salen del HTML, porque con resultados los datos de la página
 * son una función, y aquí no se ejecuta nada suyo. Una lista vacía es que AnimeAV1 no encontró ninguno o, si
 * no es la primera, que ya no hay tantas páginas.
 */
export function readSearch(html: string, page: number): PaginaDeBusqueda {
  const $ = load(html);
  const items = $("article").toArray();
  // Sin ninguno en la página, tienen que decirlo también sus datos.
  if (items.length === 0) {
    readPageData($, page === 1 ? noResults : noMoreResults);
    return { animes: [], nextPage: null };
  }
  const animes = items.flatMap((item) => readSearchItem($, item) ?? []);
  if (animes.length === 0) {
    throw new PageChangedError("Los resultados de la búsqueda tienen otra estructura");
  }
  const hasNext = $("a")
    .toArray()
    .some((link) => searchPageOf($(link).attr("href")) === page + 1);
  return { animes, nextPage: hasNext ? page + 1 : null };
}

const noMoreResults = z.object({ results: z.tuple([]) });
const noResults = noMoreResults.extend({ total: z.literal(0) });

/** A qué página de una búsqueda lleva un enlace. */
function searchPageOf(href: string | undefined) {
  const url = links.ownUrl(href);
  return url?.pathname === "/catalogo" ? Number(url.searchParams.get("page")) : null;
}

function readSearchItem($: CheerioAPI, item: Parameters<CheerioAPI>[0]): AnimeEncontrado | null {
  const slug = animeSlug($(item).find("a").first().attr("href"));
  const title = $(item).find("h3").first().text().trim();
  if (!slug || !title) return null;
  // La del recuadro que sale al pasar el ratón. AnimeAV1 ya la trae recortada.
  const description = $(item).find("p.line-clamp-6").first().text().trim();
  return {
    ...{ sitio: animeav1.id, slug, title },
    imageUrl: links.ownImage($(item).find("img").first().attr("src")),
    tipo: tiposByName.get($(item).find("figure + div").first().text().trim()) ?? null,
    ...(description && { description: description.slice(0, maxDescriptionLength) }),
  };
}

/** La portada de un Anime tiene su número. `poster`, donde debería venir, llega siempre vacío. */
const coverUrl = (id: number) => `${animeav1.imagesUrl}covers/${id}.jpg`;

/** Sus categorías, por número. Llama "TV Anime" a una serie. */
const tipos = new Map<number, TipoDeAnime>([
  [1, "series"],
  [2, "movie"],
  [3, "ova"],
  [4, "special"],
  [5, "ona"],
]);

/** Los mismos, como los escribe en los resultados de una búsqueda. */
const tiposByName = new Map<string, TipoDeAnime>([
  ["TV Anime", "series"],
  ["Película", "movie"],
  ["OVA", "ova"],
  ["Especial", "special"],
  ["ONA", "ona"],
]);

/** La categoría de un Anime, como su tipo. `null` si falta o no se conoce: lo demás sigue sirviendo. */
const category = z
  .object({ id: z.number() })
  .transform(({ id }) => tipos.get(id) ?? null)
  .catch(null);

const enEmision = 2;
/** Los demás, como "Próximamente", no se usan. */
const estados = new Map<unknown, EstadoDeAnime>([
  [0, "finished"],
  [enEmision, "airing"],
]);

const homePage = z.object({
  latestEpisodes: z.array(z.unknown()),
  // Si falta o cambia, lo demás sigue sirviendo.
  latestMedia: z.array(z.unknown()).catch([]),
});

/** El inicio, que trae los Últimos agregados y los Animes recién añadidos. */
export function readInicio(html: string): InicioUpload {
  const { latestEpisodes, latestMedia } = readPageData(load(html), homePage);
  return {
    ultimos: readUltimosAgregados(latestEpisodes),
    nuevos: readAltas(latestMedia),
  };
}

/** Una hora como la escribe AnimeAV1: "2026-12-24 18:14:53.231209+00", o con la forma normal. */
const sitioTime = z
  .string()
  .transform((time) => time.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00"))
  .pipe(z.iso.datetime({ offset: true }))
  .transform((time) => new Date(time).toISOString());

const homeEpisodio = z.object({
  number: z.number(),
  // Si cambia, la lista sigue sirviendo.
  createdAt: sitioTime.optional().catch(undefined),
  media: z.object({ id: z.int().positive(), slug: z.string(), title: z.string() }),
});

/** Los Últimos agregados, que son los primeros Episodios del inicio, del más nuevo al más viejo. */
function readUltimosAgregados(latestEpisodes: unknown[]): UltimoAgregado[] {
  const seen = new Set<string>();
  const ultimos = latestEpisodes.flatMap((item) => {
    const one = readUltimoAgregado(item);
    const key = one && `${one.slug}/${one.number}`;
    if (!key || seen.has(key)) return [];
    seen.add(key);
    return one;
  });
  if (ultimos.length === 0) {
    throw new PageChangedError("El inicio no trae los Últimos agregados");
  }
  return ultimos;
}

function readUltimoAgregado(item: unknown): UltimoAgregado | null {
  const { data } = homeEpisodio.safeParse(item);
  if (!data) return null;
  const { number, createdAt, media } = data;
  const parsed = ultimoAgregado.safeParse({
    ...{ sitio: animeav1.id, slug: media.slug, number },
    title: media.title.slice(0, maxTitleLength),
    // La que usa el inicio: es del Anime, y no de cada Episodio.
    imageUrl: `${animeav1.imagesUrl}thumbnails/${media.id}.jpg`,
    publishedAt: createdAt,
  });
  return parsed.data ?? null;
}

/** Sin su fecha no se sabe si es nuevo, así que no vale. */
const homeAnime = z.object({
  id: z.int().positive(),
  slug: z.string(),
  title: z.string(),
  createdAt: sitioTime,
  category,
});

/** Los Animes que AnimeAV1 añadió hace menos, del más nuevo al más viejo. Aún pueden no tener Episodios. */
function readAltas(latestMedia: unknown[]): Alta[] {
  const bySlug = new Map<string, Alta>();
  for (const item of latestMedia) {
    const one = readAlta(item);
    if (one && !bySlug.has(one.slug)) bySlug.set(one.slug, one);
  }
  return [...bySlug.values()];
}

function readAlta(item: unknown): Alta | null {
  const { data } = homeAnime.safeParse(item);
  if (!data) return null;
  const parsed = alta.safeParse({
    ...{ sitio: animeav1.id, slug: data.slug },
    title: data.title.slice(0, maxTitleLength),
    imageUrl: coverUrl(data.id),
    tipo: data.category ?? undefined,
    addedAt: data.createdAt,
  });
  return parsed.data ?? null;
}

const horarioPage = z.object({ media: z.array(z.unknown()) });

const horarioItem = z.object({
  slug: z.string(),
  latestEpisode: z.object({
    number: episodioNumber,
    createdAt: sitioTime,
  }),
});

/** El horario, que trae todos los Animes en emisión. Fuera quedan los que aún no tienen Episodios. */
export function readHorario(html: string): Horario {
  const { media } = readPageData(load(html), horarioPage);
  const horario = new Map<string, UltimoPublicado>();
  for (const item of media) {
    const { data } = horarioItem.safeParse(item);
    if (!data) continue;
    const { number, createdAt } = data.latestEpisode;
    horario.set(data.slug, { number, publishedAt: createdAt });
  }
  if (horario.size === 0) throw new PageChangedError("El horario no trae ningún Anime");
  return horario;
}

const animePage = z.object({
  // Suelto: lo demás que trae solo hace falta para la fecha prevista.
  media: z.looseObject({
    id: z.int().positive(),
    title: z.string().trim().min(1),
    synopsis: z.string().nullish(),
    episodes: z.array(z.object({ number: episodioNumber })),
    category,
  }),
});

const precuela = 1;
/** Qué es un relacionado para el Anime de la página, por su número. Los nombres son los de AnimeAV1. */
const relaciones = new Map<unknown, string>([
  [precuela, "Precuela"],
  [2, "Secuela"],
  [3, "Ambientación alternativa"],
  [4, "Versión alternativa"],
  [5, "Historia paralela"],
  [6, "Resumen"],
  [7, "Historia completa"],
  [8, "Historia principal"],
  [9, "Spin-off"],
  [10, "Otro"],
]);

const startDate = z.iso.date().nullable().catch(null);

const relation = z.object({
  type: z.unknown(),
  destination: z.object({
    id: z.int().positive(),
    slug: fichaSlug,
    title: z.string().trim().min(1),
    startDate,
  }),
});

/** Los relacionados de la página de un Anime. Si cambian, lo demás sigue sirviendo. */
function readRelacionados(media: Record<string, unknown>): RelacionadosLeidos {
  const items = Array.isArray(media.relations) ? media.relations : [];
  const animes = items.flatMap((item) => {
    const { data } = relation.safeParse(item);
    if (!data) return [];
    const { id, slug, title, startDate } = data.destination;
    return {
      ...{ sitio: animeav1.id, slug, title: title.slice(0, maxTitleLength) },
      ...{ imageUrl: coverUrl(id), relacion: relaciones.get(data.type) ?? null, startDate },
      isPrecuela: data.type === precuela,
    };
  });
  return { startDate: startDate.parse(media.startDate), animes };
}

const genero = z.object({ name: z.string().trim().min(1).max(maxGeneroLength) });

/** Los géneros de la página de un Anime. Si cambian, lo demás sigue sirviendo. */
function readGeneros(media: Record<string, unknown>): string[] {
  const items = Array.isArray(media.genres) ? media.genres : [];
  const names = items.flatMap((item) => genero.safeParse(item).data?.name ?? []);
  return [...new Set(names)];
}

interface ReadAnimeOptions extends Pick<AnimeOptions, "known" | "horario"> {
  slug: string;
}

/**
 * Lee la página de un Anime, que trae todos sus Episodios. `null` es que AnimeAV1 no lo tiene. Con
 * `known`, solo trae los que van después, si la lista cuadra.
 */
export function readAnime(
  { status, html }: Page,
  { slug, known, horario }: ReadAnimeOptions,
): AnimeLeido | null {
  if (status === 404) return null;
  const { media } = readPageData(load(html), animePage);
  const all = new Set(media.episodes.map(({ number }) => number));
  const numbers = [...all].sort((a, b) => a - b);
  // `episodesCount` no cuenta los especiales: la lista es lo que vale.
  const listed = { count: numbers.length, last: numbers.at(-1) ?? null };
  const published = horario?.get(slug);
  const expected = expectedEpisodio(media, horario && { last: published });
  const isPrefix = known !== null && (numbers[known.count - 1] ?? null) === known.last;
  const ficha = {
    title: media.title.slice(0, maxTitleLength),
    imageUrl: coverUrl(media.id),
    description: media.synopsis?.trim().slice(0, maxDescriptionLength) || null,
    ...(expected !== undefined && { expected }),
    tipo: media.category,
    estado: estados.get(media.status) ?? null,
    episodios: numbers.slice(isPrefix ? known.count : 0).map((number) => ({
      number,
      ...(number === published?.number && { publishedAt: published.publishedAt }),
    })),
    listed,
  };
  return { ficha, generos: readGeneros(media), relacionados: readRelacionados(media) };
}

/** Un Anime que todavía va a sacar Episodios, cada tantos días. */
const airingAnime = z.object({
  status: z.literal(enEmision),
  // Pese a su nombre es la del estreno, y no cambia. Sin ella no se sabe cuándo sale el siguiente.
  nextDate: z.string(),
  endDate: z.iso.date().nullable(),
  waitDays: z.int().positive(),
});

/**
 * El siguiente Episodio, que la página no dice: se cuenta desde el último publicado, que está en el
 * horario. `null` es que no se espera ninguno, y `undefined`, que falta leer el horario para saberlo.
 */
function expectedEpisodio(
  media: unknown,
  published: { last: UltimoPublicado | undefined } | null,
): ExpectedEpisodio | null | undefined {
  const { data } = airingAnime.safeParse(media);
  if (!data) return null;
  if (!published) return undefined;
  if (!published.last) return null;
  const { number, publishedAt } = published.last;
  const at = new Date(Date.parse(publishedAt) + data.waitDays * dayMs);
  // Ese ya no es suyo: el último sale, como tarde, el día en que termina.
  if (data.endDate && at.getTime() >= Date.parse(data.endDate) + dayMs) return null;
  return { number: Math.floor(number) + 1, at: at.toISOString() };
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
  return /^\/media\/([\w-]+)\/?$/.exec(links.ownUrl(href)?.pathname ?? "")?.[1] ?? null;
}
