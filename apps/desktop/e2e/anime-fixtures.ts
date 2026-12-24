import { mkdirSync } from "node:fs";
import type { RequestListener } from "node:http";
import { text } from "node:stream/consumers";
import { type ElectronApplication, expect, type Page } from "@playwright/test";
import { answerImages, fakeJkanime, results, search } from "./fake-jkanime.ts";
import { test as base, home } from "./fixtures.ts";

type AppFixtures = Pick<
  Parameters<Parameters<typeof base>[2]>[0],
  "openApp" | "startApi" | "startRealApi" | "seedSession"
>;

export const otherId = "0b7e6a52-3c1d-4f0a-9a55-5d1c3f1f2a10";

/** La app con sesión en la API de verdad, y un jkanime falso, con una búsqueda ya hecha. */
async function open(
  { openApp, startApi, startRealApi, seedSession }: AppFixtures,
  { failing }: { failing: string | null },
) {
  const site = fakeJkanime();
  /** Lo que hay fuera de esta PC, salvo la API: jkanime y lo que dice si hay internet. */
  const internet = { isDown: false };
  const outside = (listener: RequestListener) =>
    startApi((request, response) =>
      internet.isDown ? response.destroy() : listener(request, response),
    );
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
  const app = await openApp(apiUrl, { sessionToken, jkanimeUrl, onlineUrl });
  const window = await app.firstWindow();
  await answerImages(window);
  await expect(home(window)).toBeVisible();
  await search(window, "one piece");
  await expect(results(window)).toHaveCount(22);
  /** Cierra la app y la vuelve a abrir, con la sesión que ya tenía o con la de ese token. */
  const reopenApp = async ({ sessionToken = "", isHiddenStart = false } = {}) => {
    await app.close();
    return openApp(apiUrl, { jkanimeUrl, onlineUrl, sessionToken, isHiddenStart });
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
    ...{ site, internet, api, app, window, jkanimeUrl },
    ...{ reopen, reopenApp, otherDispositivo },
  };
}

export type Opened = Awaited<ReturnType<typeof open>>;

export const test = base.extend<{
  opened: Opened;
  /** `api.failing` desde que se abre la app. */
  failingAtOpen: string | null;
}>({
  failingAtOpen: [null, { option: true }],
  opened: async ({ openApp, startApi, startRealApi, seedSession, failingAtOpen }, use) => {
    const fixtures = { openApp, startApi, startRealApi, seedSession };
    await use(await open(fixtures, { failing: failingAtOpen }));
  },
});

export const card = (window: Page) =>
  window.getByRole("button", { name: "One Piece", exact: true });
export const panel = (window: Page) => window.getByRole("dialog", { name: "One Piece" });
export const episodios = (window: Page) => panel(window).getByRole("listitem");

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
