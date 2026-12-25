import type { RequestListener } from "node:http";
import { animePage, fixture, upTo } from "../src/main/sitios/animeav1/testing.ts";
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
    anime: { status: 200, html: fixture("anime-largo.html") },
    episodio: { status: 200, html: fixture("episodio-subtitulado.html") },
    /** Retiene la página del Anime hasta que se cumpla. */
    heldAnime: Promise.resolve(),
    /** Las veces que se pidió la página de inicio, con los Últimos agregados. */
    homeVisits: 0,
    home: { status: 200, html: fixture("inicio.html") },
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
      const missing = { status: 404, html: fixture("no-encontrada.html") };
      const isAnime = /^\/media\/[\w-]+$/.test(url.pathname);
      if (url.pathname === "/") site.homeVisits++;
      if (isAnime) await site.heldAnime;
      const isEpisodio = /^\/media\/[\w-]+\/[\d.]+$/.test(url.pathname);
      const pages: Record<string, typeof missing> = {
        "/": site.home,
        "/horario": site.horario,
        "/catalogo": site.result,
      };
      const page = isAnime
        ? site.anime
        : isEpisodio
          ? site.episodio
          : (pages[url.pathname] ?? missing);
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

/** La página de One Piece, con los Episodios del 1 a ese. */
export const onePiece = (last: number) => ({
  status: 200,
  html: animePage(upTo(last), "anime-largo.html"),
});

/** Los primeros resultados de buscar "one piece". Trae 20, la página llena. */
export function busqueda(count = 20) {
  let kept = 0;
  const html = fixture("busqueda.html").replace(/<article.*?<\/article>/gs, (article) =>
    ++kept > count ? "" : article,
  );
  return { status: 200, html };
}
