import { mkdirSync, writeFileSync } from "node:fs";
import type { RequestListener } from "node:http";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { text } from "node:stream/consumers";
import { type ElectronApplication, expect, type Page } from "@playwright/test";
import {
  type FichaUpload,
  type SitioId,
  sitiosConocidosHeader,
  sitiosConocidosValue,
} from "@rice-anime/shared";
import { busqueda, fakeAnimeav1 } from "./fake-animeav1.ts";
import { fakeAnimeflv } from "./fake-animeflv.ts";
import { episodioPage, fakeJkanime } from "./fake-jkanime.ts";
import { fakeServidor } from "./fake-servidor.ts";
import { answerImages, test as base, home } from "./fixtures.ts";
import { boxOf, results, searchInJkanime } from "./pantalla.ts";

type AppFixtures = Pick<
  Parameters<Parameters<typeof base>[2]>[0],
  "openApp" | "startApi" | "startRealApi" | "seedSession"
>;

export const otherId = "0b7e6a52-3c1d-4f0a-9a55-5d1c3f1f2a10";

interface OpenOptions {
  failing: string | null;
  searched: boolean;
  activos: readonly SitioId[] | undefined;
}

/**
 * La app con sesión en la API de verdad, y los Sitios falsos. Con `searched`, con una búsqueda ya
 * hecha en jkanime, tras dar AnimeAV1 un solo Anime: One Piece.
 */
async function open(
  { openApp, startApi, startRealApi, seedSession }: AppFixtures,
  { failing, searched, activos }: OpenOptions,
) {
  const animeav1 = fakeAnimeav1();
  const animeflv = fakeAnimeflv();
  const site = fakeJkanime();
  /** Lo que hay fuera de esta PC, salvo la API: los Sitios y lo que dice si hay internet. */
  const internet = { isDown: false };
  const outside = (listener: RequestListener) =>
    startApi((request, response) =>
      internet.isDown ? response.destroy() : listener(request, response),
    );
  const animeav1Url = `${await outside(animeav1.listener)}/`;
  const animeflvUrl = `${await outside(animeflv.listener)}/`;
  const jkanimeUrl = `${await outside(site.listener)}/`;
  const onlineUrl = await outside((_request, response) => response.writeHead(204).end());
  const sessionToken = await seedSession();
  // Un intermediario, para poder cortar la conexión con la API.
  let realUrl = await startRealApi({ activos });
  const api = {
    offline: false,
    /** Peticiones que la API responde con un error, como "PUT /seguimientos". Varias, en una lista. */
    failing: failing as string | string[] | null,
    /** Las que responde bien, pero también retenidas, como "POST /descargas". */
    slow: null as string | null,
    /** Retiene la respuesta de las que fallan, y de las de `slow`, hasta que se cumpla. */
    held: Promise.resolve(),
    /** Otra lista de Sitios activos, como si se desplegara la API con ella. `null`: la suya. */
    sitiosActivos: null as unknown,
    /** Las que llegaron, en orden, como "GET /seguimientos". */
    requests: [] as string[],
    /** Las que ya respondió la API de verdad: lo que cambiaban está guardado. */
    answered: [] as string[],
  };
  const apiUrl = await startApi(async (request, response) => {
    if (api.offline) return response.destroy();
    const { host: _, connection: __, "content-length": ___, ...headers } = request.headers;
    const { method = "GET", url = "/" } = request;
    api.requests.push(`${method} ${url}`);
    if ([api.failing ?? []].flat().some((one) => `${method} ${url}`.startsWith(one))) {
      await api.held;
      return response.writeHead(500).end();
    }
    const body = method === "GET" ? null : await text(request);
    if (api.slow && `${method} ${url}`.startsWith(api.slow)) await api.held;
    try {
      const init = { method, headers: headers as Record<string, string>, body };
      const answer = await fetch(new URL(url, realUrl), init);
      api.answered.push(`${method} ${url}`);
      response.writeHead(answer.status, { "content-type": "application/json" });
      const { sitiosActivos } = api;
      const isRegistro = answer.ok && `${method} ${url}` === "PUT /dispositivo";
      response.end(
        sitiosActivos && isRegistro
          ? JSON.stringify({ ...((await answer.json()) as object), sitiosActivos })
          : await answer.text(),
      );
    } catch {
      // Al terminar el test, la API se cierra antes que la app.
      response.destroy();
    }
  });
  const app = await openApp(apiUrl, {
    ...{ sessionToken, animeav1Url, animeflvUrl, jkanimeUrl, onlineUrl },
  });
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
    const same = { animeav1Url, animeflvUrl, jkanimeUrl, onlineUrl };
    current = await openApp(apiUrl, { ...same, sessionToken, isHiddenStart });
    return current;
  };
  /** Igual, y devuelve su ventana. */
  const reopen = async (sessionToken = "") => {
    const reopened = await (await reopenApp({ sessionToken })).firstWindow();
    await answerImages(reopened);
    return reopened;
  };
  /** Lo que ve, o hace, otra computadora del mismo Usuario. Su sesión se abre la primera vez que haga falta. */
  const createDispositivo = (id: string) => {
    let token: Promise<string> | undefined;
    return async (method: string, path: string, data?: unknown) => {
      token ??= seedSession();
      const headers = {
        authorization: `Bearer ${await token}`,
        "x-dispositivo-id": id,
        // Tiene la misma versión de la app.
        [sitiosConocidosHeader]: sitiosConocidosValue,
      };
      const init = { method, headers, ...(data !== undefined && { body: JSON.stringify(data) }) };
      const response = await fetch(new URL(path, realUrl), init);
      const answer = await response.text();
      // Un 401 es lo que ve un Dispositivo desvinculado. Con cualquier otro fallo, no hizo lo que dice el test.
      if (!response.ok && response.status !== 401) {
        throw new Error(
          `El otro Dispositivo recibió un ${response.status} de ${method} ${path}: ${answer}`,
        );
      }
      return answer && JSON.parse(answer);
    };
  };
  const otherDispositivo = createDispositivo(otherId);
  /** Despliega la API con otra lista de Sitios activos, sobre la misma base. */
  const deploy = async (activos: readonly SitioId[]) => {
    realUrl = await startRealApi({ activos });
  };
  return {
    ...{ animeav1, animeflv, site, internet, api, app, window, animeav1Url, jkanimeUrl },
    ...{ reopen, reopenApp, otherDispositivo, createDispositivo, deploy },
  };
}

export type Opened = Awaited<ReturnType<typeof open>>;

export const test = base.extend<{
  opened: Opened;
  /** `api.failing` desde que se abre la app. */
  failingAtOpen: string | null;
  /** Se abre con una búsqueda ya hecha en jkanime. */
  searchedAtOpen: boolean;
  /** Otra lista de Sitios activos, por prioridad: la dice la API. Sin ella, la de `fixtures.ts`. */
  activos: readonly SitioId[] | undefined;
}>({
  failingAtOpen: [null, { option: true }],
  searchedAtOpen: [true, { option: true }],
  activos: [undefined, { option: true }],
  opened: async (
    { openApp, startApi, startRealApi, seedSession, failingAtOpen, searchedAtOpen, activos },
    use,
  ) => {
    const fixtures = { openApp, startApi, startRealApi, seedSession };
    const options = { failing: failingAtOpen, searched: searchedAtOpen, activos };
    await use(await open(fixtures, options));
  },
});

export const card = (window: Page) =>
  window.getByRole("button", { name: "One Piece", exact: true });
export const panel = (window: Page) => window.getByRole("dialog", { name: "One Piece" });
/** El tablero de Episodios del Detalle, sin sus Fichas. */
export const tablero = (window: Page) =>
  panel(window).getByRole("region", { name: "Episodios", exact: true });
export const episodios = (window: Page) => tablero(window).getByRole("listitem");

/**
 * Adelanta el reloj de la app hasta la siguiente comprobación. Devuelve cómo dejarlo en hora. Si ya se dejó
 * antes, la última se hizo con el reloj adelantado: hay que saltar una más (`checks`).
 */
export async function skipToNextCheck(app: ElectronApplication, checks = 1) {
  await app.evaluate((_electron, checks) => {
    const now = Date.now;
    Object.assign(globalThis, { restoreClock: () => Object.assign(Date, { now }) });
    Date.now = () => now() + checks * 16 * 60_000;
  }, checks);
  return () =>
    app.evaluate(() => (globalThis as unknown as { restoreClock(): void }).restoreClock());
}

/** Como si la última Revisión hubiera sido ese tiempo antes, con lo que leyó: el reloj de la API no se toca. */
export function backdateRevision(ms: number) {
  // La API puede estar escribiendo: se espera a que termine.
  const db = new DatabaseSync(base.info().outputPath("api.db"), { timeout: 5000 });
  db.prepare("update revision set last_completed_at = last_completed_at - ?").run(ms);
  db.prepare("update ficha set revised_at = revised_at - ?").run(ms);
  db.close();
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
  await ajustes.getByRole("button", { name: "Elegir carpeta" }).click();
  await downloads.click();
  await expect(downloads).toBeChecked();
  await ajustes.getByRole("button", { name: "Cerrar" }).click();
  return folder;
}

/** Abre One Piece, lo sigue desde ese Episodio y cierra su panel. */
export async function follow(window: Page, start: number) {
  const inPanel = panel(window);
  await card(window).click();
  await inPanel.getByRole("button", { name: "Estoy viendo" }).click();
  await inPanel.getByRole("radio", { name: `Episodio ${start}`, exact: true }).click();
  await inPanel.getByRole("button", { name: `Seguir desde el ${start}` }).click();
  await expect(inPanel.getByRole("button", { name: "Dejar de ver" })).toBeVisible();
  await inPanel.getByRole("button", { name: "Cerrar" }).click();
}

/** Un botón del Detalle. */
export const inPanel = (window: Page, name: string) =>
  panel(window).getByRole("button", { name, exact: true });
/** La casilla de un Episodio, en el Detalle. */
export const casilla = (window: Page, number: number) =>
  panel(window).getByRole("button", { name: new RegExp(`^Episodio ${number},`) });

/**
 * Pulsa ese botón del pie del Detalle y, mientras la API no contesta a `request`, comprueba que lo dice él y que
 * nada del pie se mueve. `beside` es el de al lado.
 */
export async function saveInPlace(
  { api, window }: Pick<Opened, "api" | "window">,
  { name, beside, request }: { name: string; beside: string; request: string },
) {
  const foot = window.locator("dialog footer");
  const inFoot = (name: string) => foot.getByRole("button", { name, exact: true });
  const boxes = async (pressed: string) => ({
    foot: await boxOf(foot),
    pressed: await boxOf(inFoot(pressed)),
    beside: await boxOf(inFoot(beside)),
  });
  const { promise, resolve } = Promise.withResolvers<void>();
  api.slow = request;
  api.held = promise;
  // A la vista y quieto antes de medir.
  await inFoot(name).hover();
  const before = await boxes(name);
  await inFoot(name).click();
  await expect(inFoot("Guardando")).toBeDisabled();
  await expect(inFoot(beside)).toBeDisabled();
  expect(await boxes("Guardando")).toEqual(before);
  api.slow = null;
  resolve();
  await expect(inFoot("Guardando")).toHaveCount(0);
}

/** Los videos salen de un Servidor falso, que los retiene hasta que se cumpla `release`. */
export async function serveHeld(
  { site }: Pick<Opened, "site">,
  startApi: (listener: ReturnType<typeof fakeServidor>["listener"]) => Promise<string>,
) {
  const servidor = fakeServidor();
  const { promise, resolve } = Promise.withResolvers<void>();
  servidor.held = promise;
  site.episodio = episodioPage({ Mp4upload: `${await startApi(servidor.listener)}/directo` });
  return { servidor, release: resolve };
}

/** Pone en una Carpeta raíz los videos de un Anime que ya estaban. */
export function putVideos(folder: string, title: string, ...numbers: number[]) {
  mkdirSync(join(folder, title), { recursive: true });
  for (const number of numbers) {
    writeFileSync(join(folder, title, `${String(number).padStart(2, "0")}.mp4`), "un video");
  }
}

interface FichaLeida extends Pick<FichaUpload, "title" | "episodios"> {
  sitio: SitioId;
  slug: string;
  /** Lo que no se dice, su Sitio no lo dice. */
  imageUrl?: string | null | undefined;
  tipo?: FichaUpload["tipo"] | undefined;
  estado?: FichaUpload["estado"] | undefined;
}

/** Otro Dispositivo leyó esos Episodios de un Anime. El último es el último que tiene. */
export function readElsewhere({ otherDispositivo }: Opened, leida: FichaLeida) {
  const { sitio, slug, title, episodios, imageUrl = null, tipo = null, estado = null } = leida;
  const last = episodios.at(-1)?.number ?? 0;
  return otherDispositivo("PUT", `/fichas/${sitio}/${slug}`, {
    ...{ title, imageUrl, description: null, tipo, estado, episodios },
    listed: { count: last, last },
  });
}

/** Otro Dispositivo leyó un Anime y lo siguió. Si es de jkanime, AnimeAV1 no lo tiene. */
export async function followElsewhere(
  opened: Opened,
  { start, ...leida }: FichaLeida & { start: number },
) {
  const { sitio, slug } = leida;
  await readElsewhere(opened, leida);
  await opened.otherDispositivo("PUT", `/seguimientos/${sitio}/${slug}`, { startEpisodio: start });
  if (sitio === "animeav1") return;
  await opened.otherDispositivo("PUT", `/emparejamientos/${sitio}/${slug}/animeav1`, {
    found: "none",
  });
}

/** Los Sitios que usa la app ahora. */
export const activosDe = (window: Page) =>
  window.evaluate(async () => {
    const { riceAnime } = globalThis as unknown as {
      riceAnime: { getSitiosActivos(): Promise<{ id: string }[]> };
    };
    return (await riceAnime.getSitiosActivos()).map(({ id }) => id);
  });
