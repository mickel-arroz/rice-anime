import { setTimeout as sleep } from "node:timers/promises";
import {
  doubtfulPlayerTimeoutMs,
  enlaceTimeoutMs,
  frameTimeoutMs,
  playerCheckMs,
  playerClickAfterMs,
  playerTabCheckMs,
} from "@rice-anime/shared";
import type { BrowserWindow, Session, WebFrameMain } from "electron";
import type { OwnPlayers, SitioAdapter } from "../sitios/adapter.ts";
import {
  createForeignWindow,
  loadPage,
  onLoadFailed,
  runIsolated,
  withForeignWindow,
} from "../sitios/windows.ts";
import { type EnlaceDirecto, VerificationNeededError } from "./enlaces.ts";
import {
  enlaceKind,
  type FrameContent,
  headersOf,
  loadError,
  personCheck,
  removal,
} from "./reproductor.ts";
import type { Players, Watched } from "./resolvedor.ts";
import { isTransientStatus, statusError, TransientEnlaceError } from "./servidor-http.ts";

/** Lo que hay que saber de la red de una ventana. */
interface NetworkListener {
  onSend?(details: Electron.OnSendHeadersListenerDetails): void;
  onResponse?(details: Electron.OnResponseStartedListenerDetails): void;
  /** El video, con las cabeceras con las que se pidió. */
  onEnlace(enlace: EnlaceDirecto, details: Electron.OnResponseStartedListenerDetails): void;
}

interface PlayersOptions {
  adapter: Pick<SitioAdapter, "isVerificationPage" | "ownPlayers" | "servidores">;
  /** A dónde se conecta. */
  siteUrl: string;
  /** La de ese Sitio. No admite que otros reproductores escuchen también su red. */
  session: Session;
}

/**
 * Los reproductores de los Servidores de video de un Sitio, en ventanas ocultas de las que se escucha la
 * red. Son webs ajenas: la sesión del Sitio ya les niega permisos y descargas.
 */
export function createPlayers({ adapter, siteUrl, session }: PlayersOptions): Players {
  // La sesión admite un solo oyente de cada evento: se reparte por ventana.
  const listeners = new Map<number | undefined, NetworkListener>();
  const sent = new Map<number, Record<string, string>>();
  session.webRequest.onSendHeaders((details) => {
    const listener = listeners.get(details.webContentsId);
    if (!listener) return;
    sent.set(details.id, details.requestHeaders);
    listener.onSend?.(details);
  });
  session.webRequest.onErrorOccurred(({ id }) => sent.delete(id));
  session.webRequest.onResponseStarted(async (details) => {
    const headers = sent.get(details.id) ?? {};
    sent.delete(details.id);
    const listener = listeners.get(details.webContentsId);
    listener?.onResponse?.(details);
    const { url, resourceType, referrer } = details;
    const kind = enlaceKind({
      url,
      resourceType,
      status: details.statusCode,
      contentType: responseHeader(details, "content-type"),
    });
    if (!listener || !kind) return;
    const cookies = await session.cookies.get({ url }).catch(() => []);
    const request = headersOf({ url, resourceType, referrer, headers }, cookies);
    listener.onEnlace({ url, kind, headers: request }, details);
  });

  /** Abre una ventana mientras dura `use`. Perderla es un fallo pasajero. */
  const withWindow = <T>(
    signal: AbortSignal,
    use: (window: BrowserWindow, stopped: AbortSignal) => Promise<T>,
  ) => {
    const open = () => {
      const window = createPlayerWindow(session);
      const { id } = window.webContents;
      window.on("closed", () => listeners.delete(id));
      return window;
    };
    const lostError = new TransientEnlaceError("Se cerró el reproductor");
    return withForeignWindow({ open, signal, lostError }, use);
  };

  return {
    watch: (playerUrl, signal) =>
      withWindow(signal, async (window, stopped) => {
        const { webContents } = window;
        const result = Promise.withResolvers<Watched>();
        // Lo que no se puede usar se descarta enseguida.
        const giveUp = (error: Error | null) =>
          error ? result.reject(error) : result.resolve({ enlace: null, isClear: false });
        let hasAnswered = false;
        listeners.set(webContents.id, {
          onEnlace: (enlace) => result.resolve({ enlace, isClear: true }),
        });
        webContents.on("did-navigate", (_event, _url, status) => {
          hasAnswered = true;
          if (status >= 400) giveUp(isTransientStatus(status) ? statusError(status) : null);
        });
        onLoadFailed(window, (code) => giveUp(loadError(code)));
        window.loadURL(playerUrl, { httpReferrer: new URL("/", siteUrl).href }).catch(() => {});
        startPlayer(window, stopped).then(
          (isClear) => {
            if (hasAnswered) result.resolve({ enlace: null, isClear });
            else giveUp(new TransientEnlaceError("El reproductor tarda demasiado"));
          },
          (error) => {
            if (!stopped.aborted) result.reject(error);
          },
        );
        return await result.promise;
      }),

    withEpisodio: (episodio, signal, use) =>
      withWindow(signal, async (window, stopped) => {
        const { webContents } = window;
        const url = new URL(adapter.servidores(episodio).path, siteUrl).href;
        const page = await loadPage(window, url).catch(() => null);
        if (page && adapter.isVerificationPage(page)) throw new VerificationNeededError(url);
        if (!page || isTransientStatus(page.status)) {
          throw new TransientEnlaceError("El Sitio no responde");
        }
        // Desde aquí, si la página quiere ir a otro sitio es por un anuncio.
        webContents.on("will-navigate", (event) => event.preventDefault());
        const { ownPlayers } = adapter;
        if (!ownPlayers) throw new Error("El Sitio no tiene reproductores propios");
        await use((tab) => watchTab(window, ownPlayers, tab, stopped));
      }),
  };

  /** Abre uno de los reproductores de la página del Episodio, y espera su enlace. */
  async function watchTab(
    { webContents }: BrowserWindow,
    { path, buttonOf }: OwnPlayers,
    tab: string,
    stopped: AbortSignal,
  ) {
    const playerBase = new URL(path, siteUrl).href;
    const isPlayer = (frame: WebFrameMain | null | undefined): boolean =>
      Boolean(frame && (frame.url.startsWith(playerBase) || isPlayer(frame.parent)));
    const result = Promise.withResolvers<EnlaceDirecto | null>();
    /** Lo pedido desde que se pulsó: el reproductor anterior aún puede recibir algo. */
    const requested = new Set<number>();
    let isOpen = false;
    listeners.set(webContents.id, {
      onSend: ({ id }) => requested.add(id),
      onResponse: (details) => {
        const { id, url, resourceType, statusCode } = details;
        if (!requested.has(id) || resourceType !== "subFrame" || !url.startsWith(playerBase))
          return;
        isOpen = true;
        const isVerification = responseHeader(details, "cf-mitigated") !== "";
        if (isVerification) result.reject(new VerificationNeededError(url));
        else if (isTransientStatus(statusCode)) result.reject(statusError(statusCode));
        // Ya no lo tiene.
        else if (statusCode >= 400) result.resolve(null);
      },
      onEnlace: (enlace, { id, frame }) => {
        // En la página también hay anuncios con video.
        if (requested.has(id) && isPlayer(frame)) result.resolve(enlace);
      },
    });

    const start = async () => {
      for (const startedAt = Date.now(); Date.now() - startedAt < enlaceTimeoutMs; ) {
        // La página puede no estar lista para el primer clic.
        if (!isOpen) await clickButton(webContents, buttonOf(tab));
        await sleep(playerTabCheckMs, undefined, { signal: stopped });
        const frames = webContents.mainFrame.framesInSubtree.filter(isPlayer);
        const check = personCheck(await Promise.all(frames.map(readFrame)));
        if (check === "asks") return result.resolve(null);
        if (check !== "clear") continue;
        for (const frame of frames) runInFrame(frame, playVideos).catch(() => {});
      }
      result.reject(
        new TransientEnlaceError("El reproductor no dio ningún video", { isSilent: isOpen }),
      );
    };
    start().catch((error) => {
      if (!stopped.aborted) result.reject(error);
    });
    return result.promise;
  }
}

const clickButton = (webContents: Electron.WebContents, selector: string) =>
  runIsolated(webContents, `document.querySelector(${JSON.stringify(selector)})?.click()`).catch(
    () => {},
  );

function createPlayerWindow(session: Session) {
  const window = createForeignWindow(session, {
    show: false,
    width: 1280,
    height: 720,
    webPreferences: { backgroundThrottling: false, autoplayPolicy: "no-user-gesture-required" },
  });
  window.webContents.on("will-navigate", (event) => {
    if (!/^https?:/.test(event.url)) event.preventDefault();
  });
  return window;
}

/**
 * Hace que empiece el video, si la página lo permite. Termina cuando ya no vale la pena esperar más, y
 * dice si la página estaba libre de sospechas y podía tener el video. Nunca pulsa en una página que pida
 * demostrar que hay una persona, ni en la duda.
 */
async function startPlayer(window: BrowserWindow, signal: AbortSignal) {
  const { webContents } = window;
  const startedAt = Date.now();
  /** Desde cuándo está cargada. */
  let loadedAt = startedAt;
  let isClicked = false;
  while (true) {
    await sleep(playerCheckMs, undefined, { signal });
    const frames = webContents.mainFrame.framesInSubtree;
    const contents = await Promise.all(frames.map(readFrame));
    const check = personCheck(contents);
    signal.throwIfAborted();
    const now = Date.now();
    const elapsed = now - startedAt;
    const isLoading = webContents.isLoading();
    if (isLoading) loadedAt = now;
    const removed = removal(contents);
    if (check === "asks" || removed === "removed") return false;
    if (elapsed > enlaceTimeoutMs) {
      if (check === "doubt" && isLoading) {
        throw new TransientEnlaceError("El reproductor no termina de cargar", { isSilent: true });
      }
      return check === "clear";
    }
    // A medio cargar, la duda puede ser solo lentitud.
    if ((check === "doubt" || removed === "doubt") && now - loadedAt > doubtfulPlayerTimeoutMs)
      return false;
    // Mientras carga, sus marcos cambian: lo que se leyó ya no dice qué hay en la ventana.
    if (check === "doubt" || webContents.isLoadingMainFrame()) continue;
    for (const frame of frames) runInFrame(frame, playVideos).catch(() => {});
    if (elapsed < playerClickAfterMs || isClicked) continue;
    isClicked = true;
    // Desde aquí, si la página quiere ir a otro sitio es por un anuncio.
    webContents.on("will-navigate", (event) => event.preventDefault());
    clickCenter(window);
  }
}

const playVideos = `for (const video of document.querySelectorAll("video")) {
  video.muted = true;
  video.play().catch(() => {});
}`;

/** Un clic de verdad: algunos reproductores no hacen caso a los de un script. */
function clickCenter(window: BrowserWindow) {
  const [width = 0, height = 0] = window.getContentSize();
  const at = { x: Math.round(width / 2), y: Math.round(height / 2) };
  for (const type of ["mouseDown", "mouseUp"] as const) {
    window.webContents.sendInputEvent({ type, ...at, button: "left", clickCount: 1 });
  }
}

async function readFrame(frame: WebFrameMain): Promise<FrameContent> {
  const read = runInFrame(
    frame,
    `[document.title + "\\n" + (document.body?.innerText ?? ""), document.documentElement.outerHTML]`,
  ).catch(() => null);
  const content = await Promise.race([read, sleep(frameTimeoutMs, null)]);
  // Contesta la página, que puede haber cambiado cualquier función.
  if (!Array.isArray(content) || !content.every((part) => typeof part === "string")) return null;
  const [text = "", html = ""] = content;
  return { url: frame.url, text, html };
}

/** El marco puede haber desaparecido: entonces falla. */
const runInFrame = async (frame: WebFrameMain, code: string): Promise<unknown> =>
  frame.executeJavaScript(code);

/** Una cabecera de la respuesta, o un texto vacío. */
function responseHeader(
  { responseHeaders = {} }: Electron.OnResponseStartedListenerDetails,
  wanted: string,
) {
  const name = Object.keys(responseHeaders).find((key) => key.toLowerCase() === wanted);
  return (name && responseHeaders[name]?.[0]) || "";
}
