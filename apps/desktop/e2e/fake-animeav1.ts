import type { RequestListener } from "node:http";
import { dayMs } from "@rice-anime/shared";
import {
  animePage,
  fixture,
  searchLinks,
  searchPage,
  upTo,
} from "../src/main/sitios/animeav1/testing.ts";
import { askVerification, isVerified, solveVerification } from "./fake-verificacion.ts";

/**
 * AnimeAV1 falso, con el HTML real de los fixtures. Sin más, no tiene ningún Anime: lo que se busca
 * solo está en jkanime. La página de cualquier Anime es la de One Piece, y la de cualquier Episodio, `episodio`.
 */
export function fakeAnimeav1() {
  const site = {
    /** Pide la verificación a quien no la haya pasado. */
    protected: false,
    /** Los textos que se buscaron. */
    searches: [] as string[],
    result: { status: 200, html: fixture("busqueda-sin-resultados.html") },
    /** Retiene los resultados hasta que se cumpla. */
    heldResult: Promise.resolve(),
    /** Las otras páginas de lo que se busca, por su número. */
    morePages: {} as Record<string, { status: number; html: string }>,
    /** Retiene esas otras páginas hasta que se cumpla. */
    heldMorePages: Promise.resolve(),
    anime: { status: 200, html: fixture("anime-largo.html") },
    /** Las de los que no son como los demás, por su slug. */
    otherAnimes: {} as Record<string, { status: number; html: string }>,
    episodio: { status: 200, html: fixture("episodio-subtitulado.html") },
    /** Las de los que no son como los demás, por su número. */
    otherEpisodios: {} as Record<string, { status: number; html: string }>,
    /** Retiene la página del Anime hasta que se cumpla. */
    heldAnime: Promise.resolve(),
    /** Las veces que se pidió la página de inicio, con los Últimos agregados. */
    homeVisits: 0,
    home: inicio([viejo]),
    horario: { status: 200, html: fixture("horario.html") },
    /** Todo lo que se le pidió. */
    requests: [] as string[],
    listener: (async (request, response) => {
      const url = new URL(request.url ?? "/", "http://animeav1");
      site.requests.push(url.pathname + url.search);
      response.setHeader("content-type", "text/html; charset=utf-8");
      if (solveVerification(request, response)) return;
      const isSearch = url.pathname === "/catalogo";
      if (isSearch) site.searches.push(url.searchParams.get("search") ?? "");
      if (site.protected && !isVerified(request)) return askVerification(response);
      const slug = /^\/media\/([\w-]+)$/.exec(url.pathname)?.[1];
      if (url.pathname === "/") site.homeVisits++;
      if (slug) await site.heldAnime;
      const number = isSearch && url.searchParams.get("page");
      if (number) await site.heldMorePages;
      else if (isSearch) await site.heldResult;
      const episodio = /^\/media\/[\w-]+\/([\d.]+)$/.exec(url.pathname)?.[1];
      const pages: Record<string, typeof noEsta> = {
        "/": site.home,
        "/horario": site.horario,
        "/catalogo": number ? (site.morePages[number] ?? noEsta) : site.result,
      };
      const anime = slug && (site.otherAnimes[slug] ?? site.anime);
      const page =
        anime ||
        (episodio
          ? (site.otherEpisodios[episodio] ?? site.episodio)
          : (pages[url.pathname] ?? noEsta));
      response.statusCode = page.status;
      response.end(page.html);
    }) satisfies RequestListener,
  };
  return site;
}

/** Un Episodio subtitulado, con esas páginas como reproductores. Los demás no llevan a ninguna parte. */
export const episodioWith = (players: { MP4Upload: string; Voe?: string }) => ({
  status: 200,
  html: Object.entries(players).reduce(
    (html, [server, playerUrl]) =>
      html.replace(new RegExp(`(server:"${server}",url:)"[^"]+"`), `$1"${playerUrl}"`),
    fixture("episodio-subtitulado.html"),
  ),
});

/** Uno que solo está doblado. */
export const dubbedEpisodio = () => ({
  status: 200,
  html: fixture("episodio-solo-doblado.html"),
});

interface EnSuFicha {
  isFinished?: boolean;
  /** El número de su categoría: el 1 es una serie. */
  category?: number | undefined;
}

/** La página de One Piece, con los Episodios del 1 a ese. Sin más, es una serie en emisión. */
export const onePiece = (last: number, { isFinished = false, category = 1 }: EnSuFicha = {}) => ({
  status: 200,
  html: animePage(upTo(last), "anime-largo.html")
    .replace("status:2,", `status:${isFinished ? 0 : 2},`)
    .replace("category:{id:1,", `category:{id:${category},`),
});

export interface Alta {
  /** Su carátula tiene este número. */
  id: number;
  slug: string;
  title: string;
  daysAgo: number;
  /** El número de su categoría. Sin él, la de una serie. */
  category?: number;
}

export const coverUrl = (id: number) => `https://cdn.animeav1.com/covers/${id}.jpg`;

/** Un Episodio que acaba de publicar. */
export interface Publicado {
  anime: Alta;
  number: number;
  hoursAgo: number;
}

/** El segundo de los Últimos agregados, así que ya se sabe que tiene Episodios. Del primero no se da su portada. */
const viejo: Alta = {
  ...{ id: 4486, slug: "tetsuryou-meet-with-tetsudou-musume" },
  ...{ title: "Tetsuryou! Meet with Tetsudou Musume", daysAgo: 60 },
};

/** La hora de hace esos días, como la escribe el inicio. */
const createdAt = (daysAgo: number) => {
  const at = new Date(Date.now() - daysAgo * dayMs).toISOString();
  return `createdAt:"${at.replace("T", " ").replace("Z", "+00")}"`;
};

/**
 * La página de inicio, con esos Animes recién añadidos y, delante de los Últimos agregados de siempre, esos
 * Episodios. Las fechas del fixture son fijas: sin cambiarlas, lo que es nuevo dependería del día en que
 * corren los tests. Sus Episodios pasan a ser de hace un mes.
 */
export function inicio(altas: Alta[], publicados: Publicado[] = []) {
  const media = ({ id, slug, title }: Alta) =>
    `id:${id},slug:"${slug}",title:${JSON.stringify(title)}`;
  const nuevos = altas.map(
    (anime) => `{${media(anime)},${createdAt(anime.daysAgo)},category:{id:${anime.category ?? 1}}}`,
  );
  const ultimos = publicados.map(
    ({ anime, number, hoursAgo }) =>
      `{${createdAt(hoursAgo / 24)},media:{${media(anime)}},number:${number}},`,
  );
  const html = fixture("inicio.html")
    .replace(
      /(?<=latestEpisodes:\[).*?(?=\],latestMedia:)/s,
      (deSiempre) => ultimos.join("") + deSiempre.replace(/createdAt:"[^"]+"/g, createdAt(30)),
    )
    .replace(/latestMedia:\[.*?\],(?=\w+:)/s, () => `latestMedia:[${nuevos}],`);
  return { status: 200, html };
}

/** La página de uno de ellos, con los Episodios del 1 a ese. */
export const paginaDe = ({ id, title, category }: Alta, last: number) => ({
  status: 200,
  html: onePiece(last, { category })
    .html.replace(
      'media:{id:197,categoryId:1,title:"One Piece"',
      () => `media:{id:${id},categoryId:1,title:${JSON.stringify(title)}`,
    )
    .replace(/synopsis:"(?:[^"\\]|\\.)*"/, 'synopsis:"Una historia inventada para las pruebas."'),
});

/** Un relacionado en la página de otro Anime. `relation` es el número de su relación. */
export interface EnRelacionados {
  id: number;
  slug: string;
  title: string;
  startDate: string | null;
  relation: number;
}

/** Esa página, con otra fecha de estreno y otros relacionados. */
export const conRelacionados = (
  { status, html }: { status: number; html: string },
  startDate: string,
  relacionados: EnRelacionados[],
) => {
  const relations = relacionados.map(
    ({ relation, ...destination }) =>
      `{type:${relation},destination:{id:${destination.id},slug:"${destination.slug}",` +
      `title:${JSON.stringify(destination.title)},startDate:${JSON.stringify(destination.startDate)}}}`,
  );
  return {
    status,
    html: html
      .replace(/startDate:"[^"]*"/, `startDate:"${startDate}"`)
      .replace(/relations:\[.*?\](?=\}\},uses)/s, () => `relations:[${relations}]`),
  };
};

/**
 * Los resultados de una búsqueda, con esos Animes, lo que es cada uno, "OVA", y su descripción si la tiene. Son la página `page` de `pages`:
 * sin decirlo, la única.
 */
export const encontrados = (
  animes: { id: number; slug: string; title: string; tipo: string; description?: string }[],
  { page = 1, pages = 1 } = {},
) => {
  const [article = ""] = /<article.*?<\/article>/s.exec(fixture("busqueda.html")) ?? [];
  const articles = animes.map(({ id, slug, title, tipo, description = "" }) =>
    article
      .replace(/(?<=<p class="line-clamp-6">).*?(?=<\/p>)/s, () => description)
      .replaceAll("/197.jpg", `/${id}.jpg`)
      .replaceAll("/media/one-piece", `/media/${slug}`)
      .replaceAll("One Piece", () => title)
      .replaceAll("TV Anime", tipo),
  );
  const links = pages > 1 ? searchLinks(page, pages) : "";
  return { status: 200, html: articles.join("\n") + links };
};

/**
 * One Piece en emisión, con los Episodios del 1 a ese, y el horario que dice que el último salió hace esos
 * días. Saca uno cada 7.
 */
export function enEmision(last: number, daysAgo: number) {
  const createdAt = new Date(Date.now() - daysAgo * dayMs).toISOString();
  const anime = animePage(upTo(last), "anime-en-emision.html")
    .replace('title:"Hotaru no Yomeiri"', 'title:"One Piece"')
    .replace('endDate:"2026-12-25"', "endDate:null");
  const horario = fixture("horario.html").replace(
    /(slug:"one-piece",.*?latestEpisode:\{id:\d+),number:\d+,createdAt:"[^"]+"/s,
    `$1,number:${last},createdAt:"${createdAt}"`,
  );
  return { anime: { status: 200, html: anime }, horario: { status: 200, html: horario } };
}

/** Lo que responde de un Anime que no tiene. */
export const noEsta = { status: 404, html: fixture("no-encontrada.html") };

/** Los primeros resultados de buscar "one piece". Trae 20, la página llena, y con menos no hay otra. */
export function busqueda(count = 20) {
  let kept = 0;
  const html = searchPage(1, count < 20 ? 1 : 3).replace(/<article.*?<\/article>/gs, (article) =>
    ++kept > count ? "" : article,
  );
  return { status: 200, html };
}
