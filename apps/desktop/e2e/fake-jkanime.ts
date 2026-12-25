import type { RequestListener } from "node:http";
import { text } from "node:stream/consumers";
import { type ElectronApplication, expect, type Page } from "@playwright/test";
import { sampleMp4 } from "../src/main/descargas/testing.ts";
import { episodioPageJson, episodiosUpTo, fixture } from "../src/main/sitios/jkanime/testing.ts";
import { askVerification, isVerified, solveVerification } from "./fake-verificacion.ts";
import { mainWindow } from "./fixtures.ts";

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

/** Algo que empieza como un video, pero que no se puede medir. */
function unmeasurable() {
  const video = Buffer.alloc(3 * 1024 ** 2, 1);
  video.write("\0\0\0\x18ftypisom", 0, "latin1");
  return video;
}

/** Un video a 1080p, y de más de un minuto: uno más corto pasa por un anuncio. */
export const goodVideo = (dir: string) => sampleMp4(dir, "1920x1080", { seconds: 90, rate: 1 });

/** Un Servidor de video falso, con varios reproductores. */
export function fakeServidor(video = unmeasurable()) {
  const size = video.length;
  const servidor = {
    size,
    /** Desde dónde sigue la app la que se cortó a la mitad: un mega antes, para comprobarlo. */
    resumeAt: size / 2 - 1024 ** 2,
    /** Las descargas del video, sin las del reproductor. */
    downloads: 0,
    /** Desde qué byte pidió la app cada una. */
    starts: [] as number[],
    /** Entrega la primera mitad de lo que se le pide, y retiene la otra hasta que se cumpla. */
    held: Promise.resolve(),
    /** Clics en la página que pide demostrar que hay una persona. */
    personClicks: 0,
    listener: (async (request, response) => {
      const { url } = request;
      const html = (body: string) =>
        response.setHeader("content-type", "text/html; charset=utf-8").end(body);
      if (url === "/directo") return html('<video src="/video.mp4" autoplay muted></video>');
      // Como MP4Upload, que responde un 200 aunque ya no lo tenga.
      if (url === "/borrado") return html("<title>Video removed</title>Removed from mp4upload.");
      // Solo hace caso a un clic de verdad, como VOE.
      if (url === "/con-clic") {
        return html(`<body style="margin:0;height:100vh"><script>
          document.addEventListener("click", ({ isTrusted }) => {
            if (isTrusted) document.body.innerHTML = '<video src="/video.mp4" autoplay muted></video>';
          });
        </script>`);
      }
      if (url === "/persona") {
        return html(`<body style="margin:0;height:100vh" onclick="fetch('/pulsado')">
          Haz clic en el botón de reproducción para verificar que eres humano`);
      }
      if (url === "/pulsado") servidor.personClicks++;
      if (url !== "/video.mp4") return response.writeHead(404).end();
      const { range } = request.headers;
      response.setHeader("content-type", "video/mp4").setHeader("accept-ranges", "bytes");
      const from = range === `bytes=${servidor.resumeAt}-` ? servidor.resumeAt : 0;
      // El reproductor y ffprobe, que mide el video, también lo piden por rangos, pero desde otros.
      if (range && from === 0) {
        return response.setHeader("content-length", size).end(video);
      }
      servidor.downloads++;
      servidor.starts.push(from);
      if (range) {
        response.statusCode = 206;
        response.setHeader("content-range", `bytes ${from}-${size - 1}/${size}`);
      }
      const rest = video.subarray(from);
      response.setHeader("content-length", rest.length);
      // Como los que solo atienden a su propio reproductor.
      if (!request.headers.referer?.startsWith("http://127.0.0.1:")) return response.destroy();
      response.write(rest.subarray(0, rest.length / 2));
      await servidor.held;
      response.end(rest.subarray(rest.length / 2));
    }) satisfies RequestListener,
  };
  return servidor;
}

/** Responde las imágenes de los dos Sitios sin salir a internet. */
export const answerImages = (window: Page) =>
  window.route(/^https:\/\/(cdn\.jkdesa|cdn\.animeav1)\.com\//, (route) =>
    route.fulfill({
      contentType: "image/gif",
      body: Buffer.from("R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==", "base64"),
    }),
  );

/** Busca en AnimeAV1, como el Usuario. */
export const search = async (window: Page, text: string) => {
  await window.getByRole("searchbox", { name: "Buscar un Anime" }).fill(text);
  await window.getByRole("button", { name: "Buscar", exact: true }).click();
};
/** Busca en AnimeAV1 y, cuando responde, en jkanime. */
export const searchInJkanime = async (window: Page, text: string) => {
  await search(window, text);
  await window.getByRole("button", { name: "Buscar en jkanime" }).click();
};
export const results = (window: Page) =>
  window.getByRole("list", { name: "Resultados" }).getByRole("listitem");

/** Quién tiene el foco lo decide el sistema, y varía al correr los tests: aquí se fija. */
export const setFocused = async (app: ElectronApplication, focused: boolean) =>
  app.evaluate(
    ({ BrowserWindow }, window) => {
      BrowserWindow.getFocusedWindow = () => window;
    },
    focused ? await mainWindow(app) : null,
  );

export const visibleWindows = (app: ElectronApplication) =>
  app.evaluate(
    ({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w.isVisible()).length,
  );

/** La página de la ventana de verificación de un Sitio falso, que es la única visible de él. */
export async function verificationPage(app: ElectronApplication, siteUrl: string) {
  let found: Page | undefined;
  await expect
    .poll(async () => {
      for (const page of app.windows()) {
        if (!page.url().startsWith(siteUrl)) continue;
        // La oculta que encontró el reto puede seguir en la lista mientras se cierra.
        const isVisible = await app
          .browserWindow(page)
          .then((window) => window.evaluate((w: Electron.BrowserWindow) => w.isVisible()))
          .catch(() => false);
        if (isVisible) found = page;
      }
      return found !== undefined;
    })
    .toBe(true);
  return found as Page;
}
