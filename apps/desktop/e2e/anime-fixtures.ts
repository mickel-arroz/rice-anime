import { mkdirSync } from "node:fs";
import type { RequestListener } from "node:http";
import { text } from "node:stream/consumers";
import { type ElectronApplication, expect, type Page } from "@playwright/test";
import { busqueda, fakeAnimeav1 } from "./fake-animeav1.ts";
import { answerImages, fakeJkanime, results, searchInJkanime } from "./fake-jkanime.ts";
import { test as base, home } from "./fixtures.ts";

type AppFixtures = Pick<
  Parameters<Parameters<typeof base>[2]>[0],
  "openApp" | "startApi" | "startRealApi" | "seedSession"
>;

export const otherId = "0b7e6a52-3c1d-4f0a-9a55-5d1c3f1f2a10";

/**
 * La app con sesión en la API de verdad, y los dos Sitios falsos. Con `searched`, con una búsqueda ya
 * hecha en jkanime, tras dar AnimeAV1 un solo Anime: One Piece.
 */
async function open(
  { openApp, startApi, startRealApi, seedSession }: AppFixtures,
  { failing, searched }: { failing: string | null; searched: boolean },
) {
  const animeav1 = fakeAnimeav1();
  const site = fakeJkanime();
  /** Lo que hay fuera de esta PC, salvo la API: los Sitios y lo que dice si hay internet. */
  const internet = { isDown: false };
  const outside = (listener: RequestListener) =>
    startApi((request, response) =>
      internet.isDown ? response.destroy() : listener(request, response),
    );
  const animeav1Url = `${await outside(animeav1.listener)}/`;
  const jkanimeUrl = `${await outside(site.listener)}/`;
  const onlineUrl = await outside((_request, response) => response.writeHead(204).end());
  const sessionToken = await seedSession();
  // Un intermediario, para poder cortar la conexión con la API.
  const realUrl = await startRealApi();
  const api = {
    offline: false,
    /** Peticiones que la API responde con un error, como "PUT /seguimientos". */
    failing,
    /** Retiene la respuesta de las que fallan hasta que se cumpla. */
    held: Promise.resolve(),
    /** Las que llegaron, en orden, como "GET /seguimientos". */
    requests: [] as string[],
  };
  const apiUrl = await startApi(async (request, response) => {
    if (api.offline) return response.destroy();
    const { host: _, connection: __, "content-length": ___, ...headers } = request.headers;
    const { method = "GET", url = "/" } = request;
    api.requests.push(`${method} ${url}`);
    if (api.failing && `${method} ${url}`.startsWith(api.failing)) {
      await api.held;
      return response.writeHead(500).end();
    }
    const body = method === "GET" ? null : await text(request);
    try {
      const init = { method, headers: headers as Record<string, string>, body };
      const answer = await fetch(new URL(url, realUrl), init);
      response.writeHead(answer.status, { "content-type": "application/json" });
      response.end(await answer.text());
    } catch {
      // Al terminar el test, la API se cierra antes que la app.
      response.destroy();
    }
  });
  const app = await openApp(apiUrl, { sessionToken, animeav1Url, jkanimeUrl, onlineUrl });
  const window = await app.firstWindow();
  await answerImages(window);
  await expect(home(window)).toBeVisible();
  if (searched) {
    animeav1.result = busqueda(1);
    await searchInJkanime(window, "one piece");
    await expect(results(window)).toHaveCount(22);
  }
  let current = app;
  /** Cierra la app y la vuelve a abrir, con la sesión que ya tenía o con la de ese token. */
  const reopenApp = async ({ sessionToken = "", isHiddenStart = false } = {}) => {
    await current.close();
    const urls = { animeav1Url, jkanimeUrl, onlineUrl };
    current = await openApp(apiUrl, { ...urls, sessionToken, isHiddenStart });
    return current;
  };
  /** Igual, y devuelve su ventana. */
  const reopen = async (sessionToken = "") => {
    const reopened = await (await reopenApp({ sessionToken })).firstWindow();
    await answerImages(reopened);
    return reopened;
  };
  /** Otra computadora tiene otra sesión. Se abre la primera vez que haga falta. */
  let otherToken: Promise<string> | undefined;
  /** Lo que ve, o hace, otro Dispositivo del mismo Usuario. */
  const otherDispositivo = async (method: string, path: string, data?: unknown) => {
    otherToken ??= seedSession();
    const headers = { authorization: `Bearer ${await otherToken}`, "x-dispositivo-id": otherId };
    const init = { method, headers, ...(data !== undefined && { body: JSON.stringify(data) }) };
    const answer = await (await fetch(new URL(path, realUrl), init)).text();
    return answer && JSON.parse(answer);
  };
  return {
    ...{ animeav1, site, internet, api, app, window, animeav1Url, jkanimeUrl },
    ...{ reopen, reopenApp, otherDispositivo },
  };
}

export type Opened = Awaited<ReturnType<typeof open>>;

export const test = base.extend<{
  opened: Opened;
  /** `api.failing` desde que se abre la app. */
  failingAtOpen: string | null;
  /** Se abre con una búsqueda ya hecha en jkanime. */
  searchedAtOpen: boolean;
}>({
  failingAtOpen: [null, { option: true }],
  searchedAtOpen: [true, { option: true }],
  opened: async (
    { openApp, startApi, startRealApi, seedSession, failingAtOpen, searchedAtOpen },
    use,
  ) => {
    const fixtures = { openApp, startApi, startRealApi, seedSession };
    await use(await open(fixtures, { failing: failingAtOpen, searched: searchedAtOpen }));
  },
});

export const card = (window: Page) =>
  window.getByRole("button", { name: "One Piece", exact: true });
export const panel = (window: Page) => window.getByRole("dialog", { name: "One Piece" });
/** El tablero de Episodios del Detalle, sin sus Fichas. */
export const tablero = (window: Page) =>
  panel(window).getByRole("region", { name: "Episodios", exact: true });
export const episodios = (window: Page) => tablero(window).getByRole("listitem");

/** Adelanta el reloj de la app hasta la siguiente comprobación. Devuelve cómo dejarlo en hora. */
export async function skipToNextCheck(app: ElectronApplication) {
  await app.evaluate(() => {
    const now = Date.now;
    Object.assign(globalThis, { restoreClock: () => Object.assign(Date, { now }) });
    Date.now = () => now() + 16 * 60_000;
  });
  return () =>
    app.evaluate(() => (globalThis as unknown as { restoreClock(): void }).restoreClock());
}

/** Lo que el Usuario elige en el selector del sistema. Sin carpeta, lo cancela. */
export const pickFolder = (app: ElectronApplication, folder: string | null) =>
  app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({
      canceled: folder === null,
      filePaths: folder === null ? [] : [folder],
    });
  }, folder);

/** Una carpeta nueva y vacía, solo de este test. */
export function newFolder(name: string) {
  const folder = base.info().outputPath(name);
  mkdirSync(folder);
  return folder;
}

/** Activa "Esta PC descarga episodios" en una carpeta nueva, y devuelve su ruta. */
export async function activateDownloads(app: ElectronApplication, window: Page) {
  const folder = newFolder("Anime");
  await pickFolder(app, folder);
  await window.getByRole("button", { name: "Activar", exact: true }).click();
  const ajustes = window.getByRole("dialog", { name: "Ajustes" });
  const downloads = ajustes.getByRole("switch", { name: "Esta PC descarga episodios" });
  await downloads.click();
  await expect(downloads).toBeChecked();
  await ajustes.getByRole("button", { name: "Cerrar" }).click();
  return folder;
}

/** Guarda las que habrían salido en la pantalla. */
export const catchNotifications = (app: ElectronApplication) =>
  app.evaluate(({ Notification }) => {
    const shown: Electron.Notification[] = [];
    Object.assign(globalThis, { shownNotifications: shown });
    Notification.prototype.show = function () {
      shown.push(this);
    };
  });
type Shown = { shownNotifications: Electron.Notification[] };
export const notifications = (app: ElectronApplication) =>
  app.evaluate(() =>
    (globalThis as unknown as Shown).shownNotifications.map(({ title, body }) => [title, body]),
  );

/** Pulsa la que lleva ese título. */
export const clickNotification = (app: ElectronApplication, title: string) =>
  app.evaluate((_electron, title) => {
    const { shownNotifications } = globalThis as unknown as Shown;
    shownNotifications.find((one) => one.title === title)?.emit("click");
  }, title);
