import {
  type EstadoDeAnime,
  episodioNumber,
  type InicioUpload,
  jkanime,
  maxDescriptionLength,
  maxRelacionLength,
  maxTitleLength,
  nameKey,
  type TipoDeAnime,
  type UltimoAgregado,
  ultimoAgregado,
} from "@rice-anime/shared";
import { type CheerioAPI, load } from "cheerio/slim";
import { z } from "zod";
import type { AnimeEncontrado } from "../../../shared/sitios.ts";
import {
  maxGeneroLength,
  type Page,
  PageChangedError,
  type RelacionadosLeidos,
  type Servidor,
  servidorKey,
} from "../adapter.ts";
import { createLinks } from "../links.ts";

const links = createLinks(jkanime);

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
  return {
    ...{ sitio: jkanime.id, slug, title },
    imageUrl: links.ownImage($(item).find("[data-setbg]").attr("data-setbg")),
    tipo: readTipo($(item).find("li.anime").first().text()),
  };
}

/** Cómo llama a cada tipo. A las series, "Serie" en la página de un Anime y "Animes" en el directorio. */
const tipos = new Map<string, TipoDeAnime>([
  ["serie", "series"],
  ["animes", "series"],
  ["pelicula", "movie"],
  ["ova", "ova"],
  ["ona", "ona"],
  ["especial", "special"],
]);
const readTipo = (name: string) => tipos.get(nameKey(name)) ?? null;

/** El inicio: los Últimos agregados y, entre ellos, los Animes nuevos. */
export function readInicio(html: string): InicioUpload {
  const $ = load(html);
  // Un mismo Episodio puede estar en dos pestañas: cuenta la primera.
  const byEpisodio = new Map<string, HomeEpisodio>();
  for (const link of $(".trending__anime .tab-content .card > a").toArray()) {
    const one = readHomeEpisodio($, link);
    const key = one && `${one.ultimo.slug}/${one.ultimo.number}`;
    if (key && !byEpisodio.has(key)) byEpisodio.set(key, one);
  }
  const found = [...byEpisodio.values()];
  // jkanime siempre tiene alguno: no encontrar ninguno es que cambió su página.
  if (found.length === 0) {
    throw new PageChangedError("El inicio no trae los Últimos agregados");
  }
  const tiposBySlug = readHomeTipos($);
  return {
    ultimos: found.map(({ ultimo }) => ultimo),
    // No publica una lista de Animes recién añadidos, ni cuándo los añadió: es nuevo el que estrena.
    nuevos: found
      .filter(({ ultimo }) => ultimo.number === 1)
      .map(({ ultimo: { sitio, slug, title }, coverUrl }) => ({
        ...{ sitio, slug, title },
        imageUrl: coverUrl,
        tipo: tiposBySlug.get(slug),
      })),
  };
}

/**
 * El tipo de cada Anime del inicio que lo dice: los de "Animes recientes", y los que publican un Episodio en la
 * pestaña Ovas.
 */
function readHomeTipos($: CheerioAPI) {
  const bySlug = new Map<string, TipoDeAnime>();
  for (const badge of $(".card-info .badge, .card > a .badge").toArray()) {
    const tipo = readTipo($(badge).text());
    const card = $(badge).closest(".card-body-home, .card");
    const url = links.ownUrl(card.find("a").first().attr("href"));
    const slug = /^\/([\w-]+)\//.exec(url?.pathname ?? "")?.[1];
    if (tipo && slug) bySlug.set(slug, tipo);
  }
  return bySlug;
}

/** Un Episodio del inicio, con la portada de su Anime. */
interface HomeEpisodio {
  ultimo: UltimoAgregado;
  coverUrl: string | null;
}

/** `null` si no es un Episodio de jkanime: el inicio también enlaza los de otro sitio. */
function readHomeEpisodio($: CheerioAPI, link: Parameters<CheerioAPI>[0]): HomeEpisodio | null {
  const url = links.ownUrl($(link).attr("href"));
  const [, slug, number] = /^\/([\w-]+)\/(\d+(?:\.\d+)?)\/?$/.exec(url?.pathname ?? "") ?? [];
  const title = $(link).find(".card-title").text().trim();
  const image = $(link).find("img");
  const { data } = ultimoAgregado.safeParse({
    sitio: jkanime.id,
    slug,
    number: Number(number),
    // Algunas pestañas le añaden el número del Episodio.
    title: withoutSuffix(title, ` - ${number}`).slice(0, maxTitleLength),
    imageUrl: links.ownImage(image.attr("src")),
  });
  return data ? { ultimo: data, coverUrl: links.ownImage(image.attr("data-animepic")) } : null;
}

const withoutSuffix = (text: string, suffix: string) =>
  text.endsWith(suffix) ? text.slice(0, -suffix.length) : text;

/** Lo que trae la página de un Anime. Sus Episodios no vienen en ella: se piden aparte. */
export interface AnimePage {
  title: string;
  imageUrl: string | null;
  description: string | null;
  tipo: TipoDeAnime | null;
  estado: EstadoDeAnime | null;
  generos: string[];
  relacionados: RelacionadosLeidos;
  /** Lo que pide jkanime para dar la lista de Episodios. */
  list: { id: string; token: string };
}

/** Los demás, como "Por estrenar", no se usan. */
const estados = { finished: "finished", currently: "airing" } as const;

/**
 * Su ficha técnica. En el diseño anterior está dos veces, una para pantallas estrechas; en el nuevo es una lista
 * de nombres y valores, y `anime_data` es otra cosa.
 */
function readDatos($: CheerioAPI) {
  const list = $(".anime-meta-list").first();
  const datos = list.length > 0 ? list : $(".anime_data").first();
  const tipo =
    list.length > 0
      ? list
          .find("dt")
          .filter((_, name) => nameKey($(name).text()) === "tipo")
          .next("dd")
          .text()
      : datos.find('li[rel="tipo"]').contents().not("span").text();
  const estado = datos.find(".enemision");
  const [, found = null] = Object.entries(estados).find(([name]) => estado.hasClass(name)) ?? [];
  return { tipo: readTipo(tipo), estado: found, generos: readGeneros($, datos) };
}

/** Los que jkanime escribe sin su acento. Los demás se dejan como los escribe. */
const acentuados = new Map([
  ["Accion", "Acción"],
  ["Fantasia", "Fantasía"],
  ["Historico", "Histórico"],
  ["Musica", "Música"],
  ["Psicologico", "Psicológico"],
]);

function readGeneros($: CheerioAPI, datos: ReturnType<CheerioAPI>): string[] {
  const names = datos
    .find('a[href*="/genero/"]')
    .toArray()
    .map((link) => $(link).text().trim())
    .filter((name) => name !== "" && name.length <= maxGeneroLength);
  return [...new Set(names.map((name) => acentuados.get(name) ?? name))];
}

const precuela = "Precuela";
/** Las que jkanime escribe sin su acento, o de varias maneras. Las demás se dejan como las escribe. */
const relaciones = new Map([
  ["versionalternativa", "Versión alternativa"],
  ["precuela", precuela],
  ["predecesor", precuela],
  ["sucesor", "Secuela"],
]);

/**
 * Sus "Temporadas y relacionados": un título con la relación, que repite siempre el mismo `id`, y después los
 * enlaces, como "Nombre (OVA)". jkanime no da ni su carátula ni ninguna fecha.
 */
function readRelacionados($: CheerioAPI): RelacionadosLeidos {
  const groups = $('h5[id="aditional"]').toArray();
  const animes = groups.flatMap((group) => {
    const name = $(group).text().trim();
    const relacion = relaciones.get(nameKey(name)) ?? name;
    return $(group)
      .nextUntil("h5", "a")
      .toArray()
      .flatMap((link) => {
        const slug = animeSlug($(link).attr("href"));
        const text = $(link).text().trim();
        if (!slug || !text) return [];
        const [, named = "", tipoName = ""] = /^(.*\S)\s*\(([^()]*)\)$/s.exec(text) ?? [];
        const tipo = readTipo(tipoName);
        return {
          ...{ sitio: jkanime.id, slug, title: (tipo ? named : text).slice(0, maxTitleLength) },
          ...{ imageUrl: null, startDate: null, tipo },
          relacion: relacion && relacion.length <= maxRelacionLength ? relacion : null,
          isPrecuela: relacion === precuela,
        };
      });
  });
  return { startDate: null, animes };
}

/**
 * Lee la página de un Anime. `null` es que jkanime no lo tiene. Entiende su diseño de finales de diciembre de 2026 y
 * el anterior.
 */
export function readAnime({ status, html }: Page): AnimePage | null {
  if (status === 404) return null;
  const $ = load(html);
  const info = $(".anime_info").first();
  // Los de las etiquetas para redes traen texto añadido, o están cortados.
  const title = $("h1.anime-title").add(info.find("h3")).first().text().trim();
  const id = /\/ajax\/episodes\/(\d+)\//.exec(html)?.[1];
  const token = $('meta[name="csrf-token"]').attr("content");
  if (!title || !id || !token) {
    throw new PageChangedError("La página del Anime no trae su título o su lista de Episodios");
  }
  return {
    title: title.slice(0, maxTitleLength),
    imageUrl: links.ownImage($('meta[property="og:image"]').attr("content")),
    description:
      $("p.anime-synopsis")
        .add(info.find("p.scroll"))
        .first()
        .text()
        .trim()
        .slice(0, maxDescriptionLength) || null,
    ...readDatos($),
    relacionados: readRelacionados($),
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

/** El botón de cada Servidor de video en la página de un Episodio. */
const servidorTabs = "a.servers[data-id]";
/** El del reproductor de jkanime con ese `data-id`. */
export const playerTab = (tab: string) => `a.servers[data-id="${tab}"]`;
/** Donde jkanime tiene sus reproductores, que enseña en un iframe. */
export const playersPath = "/jkplayer/";

/**
 * Los Servidores de video de la página de un Episodio, en su orden. Solo los que tienen reproductor:
 * los demás ofrecen una página de descarga. Una lista vacía es que jkanime no tiene ninguno.
 */
export function readServidores({ status, html }: Page): Servidor[] {
  if (status === 404) return [];
  const $ = load(html);
  const script = $("script")
    .toArray()
    .map((element) => $(element).text())
    .find((text) => /\bvar servers\s*=/.test(text));
  if (!script) throw new PageChangedError("El Episodio no trae sus Servidores de video");

  const tabs = new Map(
    $(servidorTabs)
      .toArray()
      .map((tab) => [$(tab).attr("data-id"), $(tab).text().trim()] as const),
  );
  // Los propios de jkanime: cada uno es un iframe, y su nombre está en el botón que lo abre.
  const own = [...script.matchAll(/\bvideo\[(\d+)\]\s*=\s*'(<iframe[^\n]*)';/g)];
  const found = own.map(([, id = null, iframe = ""]) => ({
    name: tabs.get(id ?? "") || jkanime.name,
    tab: id,
    url: links.parseUrl(load(iframe)("iframe").attr("src")),
  }));
  for (const [, id] of own) tabs.delete(id ?? "");
  const withPlayer = new Set([...tabs.values()].map(servidorKey));
  const external = readExternal(script);
  for (const { server, remote } of external) {
    if (!withPlayer.has(servidorKey(server))) continue;
    const url = URL.parse(Buffer.from(remote, "base64").toString("utf8").trim());
    found.push({ name: server, tab: null, url });
  }

  const byUrl = new Map<string, Servidor>();
  // Es el mismo archivo en todos, y solo lo dicen los externos.
  const sizeBytes = readSize(external.find(({ size }) => size)?.size);
  for (const { name, tab, url } of found) {
    if (!url || !/^https?:$/.test(url.protocol) || byUrl.has(url.href)) continue;
    byUrl.set(url.href, { name, playerUrl: url.href, sizeBytes, tab });
  }
  if (found.length > 0 && byUrl.size === 0) {
    throw new PageChangedError("Los Servidores de video no traen la URL de su reproductor");
  }
  return [...byUrl.values()];
}

const externalSchema = z.array(
  z.object({ server: z.string(), remote: z.string(), size: z.string().optional() }),
);

/** Los Servidores externos, de una variable con una lista en JSON. */
function readExternal(script: string) {
  const start = /\bvar servers\s*=\s*/.exec(script);
  const text = start ? script.slice(start.index + start[0].length) : "";
  // Un valor puede contener el cierre de la lista: vale el primero con el que se entiende.
  for (let end = text.indexOf("]"); end !== -1; end = text.indexOf("]", end + 1)) {
    try {
      const { data } = externalSchema.safeParse(JSON.parse(text.slice(0, end + 1)));
      if (data) return data;
      break;
    } catch {}
  }
  throw new PageChangedError("La lista de Servidores de video cambió");
}

/** Un tamaño como lo escribe jkanime: "281 MB". */
function readSize(text = "") {
  const [, amount, unit] = /^\s*(\d+(?:[.,]\d+)?)\s*([KMG])B\s*$/i.exec(text) ?? [];
  if (!amount || !unit) return null;
  const power = "KMG".indexOf(unit.toUpperCase()) + 1;
  return Math.round(Number(amount.replace(",", ".")) * 1024 ** power);
}

/** El slug de un enlace a la página de un Anime, o `null` si lleva a otra cosa. */
function animeSlug(href: string | undefined) {
  return /^\/([\w-]+)\/?$/.exec(links.ownUrl(href)?.pathname ?? "")?.[1] ?? null;
}
