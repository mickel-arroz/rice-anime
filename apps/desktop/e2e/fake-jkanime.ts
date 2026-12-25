import type { RequestListener } from "node:http";
import { text } from "node:stream/consumers";
import { episodioPageJson, episodiosUpTo, fixture } from "../src/main/sitios/jkanime/testing.ts";
import { askVerification, isVerified, solveVerification } from "./fake-verificacion.ts";

/**
 * jkanime falso, con el HTML real de los fixtures. Con `protected`, pide la verificación a quien no la
 * haya pasado.
 *
 * La página de cualquier Anime es la de One Piece, con la lista de Episodios que diga el test.
 */
export function fakeJkanime() {
  const site = {
    protected: false,
    searches: [] as string[],
    result: { status: 200, html: fixture("busqueda.html") },
    anime: { status: 200, html: fixture("anime-largo.html") },
    /** Las veces que se pidió la página de inicio, con los Últimos agregados. */
    homeVisits: 0,
    home: { status: 200, html: fixture("inicio.html") },
    /** Retiene la página del Anime hasta que se cumpla. */
    heldAnime: Promise.resolve(),
    /** La página de cualquier Episodio. Sin más, jkanime no la tiene. */
    episodio: { status: 404, html: fixture("no-encontrada.html") },
    /** Las de los que no son como las demás, por su número. */
    otherEpisodios: {} as Record<string, { status: number; html: string }>,
    /**
     * Los reproductores de jkanime, por su ruta en `/jkplayer/`. Los demás no están. Los que piden el
     * reto aunque ya se haya pasado son `null`.
     */
    players: {} as Record<string, string | null>,
    /** Los reproductores piden la verificación a quien no traiga la cookie. */
    protectsPlayers: false,
    /** Retiene la página de un Episodio hasta que se cumpla. */
    heldEpisodio: Promise.resolve(),
    episodios: episodiosUpTo(12),
    /** Las páginas de Episodios que se pidieron. */
    episodioPages: [] as number[],
    /** Retiene cada respuesta de Episodios hasta que se cumpla. */
    held: Promise.resolve(),
    /** La verificación caduca con la página del Anime ya abierta: la piden todas las demás. */
    expiresOnAnime: false,
    /** Todo lo que se le pidió. */
    requests: [] as string[],
    listener: (async (request, response) => {
      const url = request.url ?? "/";
      site.requests.push(url);
      response.setHeader("content-type", "text/html; charset=utf-8");
      if (solveVerification(request, response)) return;
      const player = /^\/jkplayer\/(\w+)/.exec(url)?.[1];
      if (player) {
        const html: string | null | undefined = site.players[player];
        // Abierto fuera de la página del Episodio, jkanime pide el reto.
        const isInside = request.headers["sec-fetch-dest"] === "iframe";
        if (html === undefined) {
          response.writeHead(404).end();
          return;
        }
        const isAllowed = isVerified(request) || !site.protectsPlayers;
        if (!html || !isInside || !isAllowed) return askVerification(response);
        response.end(html);
        return;
      }
      const episodioPage = /^\/ajax\/episodes\/201\/(\d+)$/.exec(url)?.[1];
      const isAnime = /^\/[\w-]+\/$/.test(url);
      const isEpisodio = /^\/[\w-]+\/[\d.]+\/$/.test(url);
      const isSearch = url.startsWith("/buscar/");
      if (isSearch) site.searches.push(decodeURIComponent(url));
      const isProtected = site.protected || (site.expiresOnAnime && !isAnime);
      if (isProtected && !isVerified(request)) return askVerification(response);
      if (episodioPage) {
        if (request.method !== "POST" || (await text(request)) !== "_token=token-de-prueba") {
          response.writeHead(419).end();
          return;
        }
        site.episodioPages.push(Number(episodioPage));
        await site.held;
        response.setHeader("content-type", "application/json");
        response.end(episodioPageJson(site.episodios, Number(episodioPage)));
        return;
      }
      if (url === "/") site.homeVisits++;
      if (isAnime) await site.heldAnime;
      if (isEpisodio) await site.heldEpisodio;
      const page = isSearch
        ? site.result
        : isAnime
          ? site.anime
          : isEpisodio
            ? (site.otherEpisodios[url.split("/")[2] ?? ""] ?? site.episodio)
            : site.home;
      response.statusCode = page.status;
      response.end(page.html);
    }) satisfies RequestListener,
  };
  return site;
}

/** Lo que hacen los botones de los reproductores, cuyo script el fixture no trae. */
const openTabs = `<script>
  for (const tab of document.querySelectorAll("a.servers")) tab.addEventListener("click", () => {
    document.getElementById("video_box").innerHTML = video[tab.dataset.id] ?? "";
  });
</script>`;

/**
 * La página real de un Episodio, con esos Servidores de video en reproductores del test. Los demás
 * no responden: son de sitios a los que la app de los tests no llega. `size` es lo que dice jkanime que
 * pesa el video: sin él, uno muy corto pasa por un anuncio.
 */
export function episodioPage(players: Record<string, string>, size?: string) {
  const html = fixture("episodio-reciente.html")
    .replaceAll("https://jkanime.net/jkplayer/", "/jkplayer/")
    .replace("</body>", `${openTabs}</body>`)
    .replace(/(\bvar servers\s*=\s*)(\[.*?\]);/s, (_all, start: string, json: string) => {
      const servers = (JSON.parse(json) as { server: string; remote: string }[]).map(
        ({ server, remote }) => {
          const url = players[server];
          return { server, size, remote: url ? Buffer.from(url).toString("base64") : remote };
        },
      );
      return `${start}${JSON.stringify(servers)};`;
    });
  return { status: 200, html };
}
