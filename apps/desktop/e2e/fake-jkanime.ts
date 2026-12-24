import type { RequestListener } from "node:http";
import { text } from "node:stream/consumers";
import { type ElectronApplication, expect, type Page } from "@playwright/test";
import { episodioPageJson, episodiosUpTo, fixture } from "../src/main/jkanime/testing.ts";

/**
 * jkanime falso, con el HTML real de los fixtures. Con `protected`, pide la verificación a quien no
 * traiga la cookie, como Cloudflare; el botón añadido al reto hace de Usuario que lo resuelve.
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
      if (url === "/resuelta") {
        response.setHeader("set-cookie", "cf_clearance=prueba; Path=/; Max-Age=3600; HttpOnly");
        response.writeHead(302, { location: "/" }).end();
        return;
      }
      const episodioPage = /^\/ajax\/episodes\/201\/(\d+)$/.exec(url)?.[1];
      const isAnime = /^\/[\w-]+\/$/.test(url);
      const isSearch = url.startsWith("/buscar/");
      if (isSearch) site.searches.push(decodeURIComponent(url));
      const isProtected = site.protected || (site.expiresOnAnime && !isAnime);
      if (isProtected && !request.headers.cookie?.includes("cf_clearance=")) {
        const solve = '<a href="/resuelta">Verifique que es un ser humano</a></body>';
        response.statusCode = 403;
        response.end(fixture("verificacion.html").replace("</body>", solve));
        return;
      }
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
      const page = isSearch ? site.result : isAnime ? site.anime : site.home;
      response.statusCode = page.status;
      response.end(page.html);
    }) satisfies RequestListener,
  };
  return site;
}

/** Responde las imágenes de jkanime sin salir a internet. */
export const answerImages = (window: Page) =>
  window.route("https://cdn.jkdesa.com/**", (route) =>
    route.fulfill({
      contentType: "image/gif",
      body: Buffer.from("R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==", "base64"),
    }),
  );

export const search = async (window: Page, text: string) => {
  await window.getByRole("searchbox", { name: "Buscar un Anime en jkanime" }).fill(text);
  await window.getByRole("button", { name: "Buscar", exact: true }).click();
};
export const results = (window: Page) =>
  window.getByRole("list", { name: "Resultados" }).getByRole("listitem");

/** Quién tiene el foco lo decide el sistema, y varía al correr los tests: aquí se fija. */
export const setFocused = (app: ElectronApplication, focused: boolean) =>
  app.evaluate(({ BrowserWindow }, focused) => {
    const [window] = BrowserWindow.getAllWindows();
    BrowserWindow.getFocusedWindow = () => (focused ? (window ?? null) : null);
  }, focused);

export const visibleWindows = (app: ElectronApplication) =>
  app.evaluate(
    ({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w.isVisible()).length,
  );

/** La página de la ventana de verificación, que es la única visible de jkanime. */
export async function verificationPage(app: ElectronApplication, jkanimeUrl: string) {
  let found: Page | undefined;
  await expect
    .poll(async () => {
      for (const page of app.windows()) {
        if (!page.url().startsWith(jkanimeUrl)) continue;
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
