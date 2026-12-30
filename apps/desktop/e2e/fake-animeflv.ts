import type { RequestListener } from "node:http";
import { animePage, episodioPage, fixture } from "../src/main/sitios/animeflv/testing.ts";

interface Respuesta {
  status: number;
  html: string;
}
const ok = (html: string): Respuesta => ({ status: 200, html });
const noEsta: Respuesta = { status: 404, html: fixture("no-encontrada.html") };

/** AnimeFLV falso, con el HTML real de los fixtures. Sin más, una búsqueda no da nada y no tiene ningún Anime. */
export function fakeAnimeflv() {
  const site = {
    result: ok(fixture("busqueda-sin-resultados.html")),
    home: ok(fixture("inicio.html")),
    horario: ok(fixture("horario.html")),
    /** Los Animes que tiene, por su slug. */
    animes: {} as Record<string, Respuesta>,
    /** La página de cualquier Episodio. */
    episodio: noEsta,
    /** Todo lo que se le pidió. */
    requests: [] as string[],
    listener: ((request, response) => {
      const url = new URL(request.url ?? "/", "http://animeflv");
      site.requests.push(url.pathname + url.search);
      const pages: Record<string, Respuesta> = {
        "/": site.home,
        "/horario/": site.horario,
        "/browse/": site.result,
      };
      const slug = /^\/anime\/([\w-]+)\/$/.exec(url.pathname)?.[1];
      const page = slug
        ? site.animes[slug]
        : url.pathname.startsWith("/ver/")
          ? site.episodio
          : pages[url.pathname];
      const { status, html } = page ?? noEsta;
      response.writeHead(status, { "content-type": "text/html; charset=utf-8" });
      response.end(html);
    }) satisfies RequestListener,
  };
  return site;
}

const onePiece = { slug: "one-piece", title: "One Piece" };

/** One Piece, con los Episodios del 1 a ese. */
export const onePieceEnFlv = (last: number) =>
  ok(
    animePage(
      Array.from({ length: last }, (_, index) => index + 1),
      onePiece,
    ),
  );

/** Una búsqueda que solo da One Piece. */
export const busquedaEnFlv = () =>
  ok(
    fixture("busqueda.html")
      .replaceAll("/anime/psyren/", "/anime/one-piece/")
      .replaceAll("Psyren", "One Piece"),
  );

/** Ese Episodio de One Piece, con ese reproductor en MP4Upload. */
export const episodioEnFlv = (number: number, playerUrl: string) =>
  ok(episodioPage({ MP4Upload: playerUrl }, { slug: "one-piece", number }));
