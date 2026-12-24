import { setTimeout as sleep } from "node:timers/promises";
import { BrowserWindow, type Session, type WebFrameMain } from "electron";
import { isVerificationPage, type Page } from "../jkanime/reader.ts";
import { type EnlaceDirecto, PlayerLostError } from "./enlaces.ts";
import { enlaceKind, type FrameContent, headersOf, personCheck } from "./reproductor.ts";
import type { Players, Watched } from "./resolvedor.ts";

/** Lo que se espera a un Servidor de video que podría dar el enlace. */
const timeoutMs = 25_000;
/** Lo que se espera a uno en el que no se puede pulsar: pocos empiezan solos, y lo hacen pronto. */
const doubtfulTimeoutMs = 10_000;
const checkMs = 2000;
/** Un marco que no contesta en este tiempo cuenta como ilegible. */
const frameTimeoutMs = 1500;
/** Antes, el reproductor puede no estar listo. */
const clickAfterMs = 8000;
/** Chromium la da cuando una navegación reemplaza a otra; no es un fallo del sitio. */
const errAborted = -3;
const isolatedWorldId = 1000;

/** Entre un intento y otro con un reproductor de jkanime, y lo que se le espera: tardan 1 o 2 s. */
const tabCheckMs = 2000;
const tabTimeoutMs = 12_000;
/** Lo que se espera a la página de un Episodio. */
const pageTimeoutMs = 30_000;

/** Lo que hay que saber de la red de una ventana. */
interface NetworkListener {
  onSend?(details: Electron.OnSendHeadersListenerDetails): void;
  onResponse?(details: Electron.OnResponseStartedListenerDetails): void;
  /** El video, con las cabeceras con las que se pidió. */
  onEnlace(enlace: EnlaceDirecto, details: Electron.OnResponseStartedListenerDetails): void;
}

/**
 * Los reproductores de los Servidores de video, en ventanas ocultas de las que se escucha la red. Son
 * sitios ajenos: la sesión de jkanime ya les niega permisos y descargas.
 */
export function createPlayers(siteUrl: string, session: Session): Players {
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

  /** Abre una ventana mientras dura `use`. Falla si se cancela, o si la ventana se pierde. */
  async function withWindow<T>(
    signal: AbortSignal,
    use: (window: BrowserWindow, stopped: AbortSignal) => Promise<T>,
  ): Promise<T> {
    signal.throwIfAborted();
    const window = createPlayerWindow(session);
    const { id } = window.webContents;
    const lost = Promise.withResolvers<never>();
    const onAbort = () => lost.reject(signal.reason);
    const stop = new AbortController();
    signal.addEventListener("abort", onAbort, { once: true });
    window.on("closed", () => lost.reject(new PlayerLostError("Se cerró el reproductor")));
    try {
      return await Promise.race([lost.promise, use(window, stop.signal)]);
    } finally {
      stop.abort();
      signal.removeEventListener("abort", onAbort);
      listeners.delete(id);
      window.destroy();
    }
  }

  return {
    watch: (playerUrl, signal) =>
      withWindow(signal, async (window, stopped) => {
        const { webContents } = window;
        const result = Promise.withResolvers<Watched>();
        // Lo que no se puede usar se descarta enseguida.
        const giveUp = () => result.resolve({ enlace: null, isClear: false });
        listeners.set(webContents.id, {
          onEnlace: (enlace) => result.resolve({ enlace, isClear: true }),
        });
        webContents.on("did-navigate", (_event, _url, status) => {
          if (status >= 400) giveUp();
        });
        onLoadFailed(webContents, giveUp);
        window.loadURL(playerUrl, { httpReferrer: new URL("/", siteUrl).href }).catch(() => {});
        startPlayer(window, stopped).then(
          (isClear) => result.resolve({ enlace: null, isClear }),
          (error) => {
            if (!stopped.aborted) result.reject(error);
          },
        );
        return await result.promise;
      }),

    withEpisodio: ({ slug, number }, signal, use) =>
      withWindow(signal, async (window, stopped) => {
        const { webContents } = window;
        const page = await loadEpisodio(window, new URL(`/${slug}/${number}/`, siteUrl));
        if (!page || isVerificationPage(page)) return;
        // Desde aquí, si la página quiere ir a otro sitio es por un anuncio.
        webContents.on("will-navigate", (event) => event.preventDefault());
        await use((tab) => watchTab(window, tab, stopped));
      }),
  };

  /** Abre uno de los reproductores de la página del Episodio, y espera su enlace. */
  async function watchTab({ webContents }: BrowserWindow, tab: string, stopped: AbortSignal) {
    const playerBase = new URL("/jkplayer/", siteUrl).href;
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
        const isChallenge = responseHeader(details, "cf-mitigated") !== "";
        // jkanime pide el reto, o ya no lo tiene: no se insiste.
        if (isChallenge || statusCode >= 400) result.resolve(null);
      },
      onEnlace: (enlace, { id, frame }) => {
        // En la página también hay anuncios con video.
        if (requested.has(id) && isPlayer(frame)) result.resolve(enlace);
      },
    });

    const start = async () => {
      for (const startedAt = Date.now(); Date.now() - startedAt < tabTimeoutMs; ) {
        // La página puede no estar lista para el primer clic.
        if (!isOpen) await clickTab(webContents, tab);
        await sleep(tabCheckMs, undefined, { signal: stopped });
        const frames = webContents.mainFrame.framesInSubtree.filter(isPlayer);
        const check = personCheck(await Promise.all(frames.map(readFrame)));
        if (check === "asks") return;
        if (check !== "clear") continue;
        for (const frame of frames) runInFrame(frame, playVideos).catch(() => {});
      }
    };
    start().then(
      () => result.resolve(null),
      (error) => {
        if (!stopped.aborted) result.reject(error);
      },
    );
    return result.promise;
  }
}

/** Carga la página de un Episodio, sin esperar a sus anuncios. `null` si no responde. */
async function loadEpisodio(window: BrowserWindow, url: URL): Promise<Page | null> {
  const { webContents } = window;
  const loaded = Promise.withResolvers<Page | null>();
  const giveUp = () => loaded.resolve(null);
  const timer = setTimeout(giveUp, pageTimeoutMs);
  let status = 0;
  webContents.on("did-navigate", (_event, _url, httpStatus) => {
    status = httpStatus;
  });
  webContents.once("dom-ready", async () => {
    const html = await runIsolated(webContents, "document.documentElement.outerHTML").catch(
      () => null,
    );
    loaded.resolve(typeof html === "string" ? { status, html } : null);
  });
  onLoadFailed(webContents, giveUp);
  window.loadURL(url.href).catch(() => {});
  try {
    return await loaded.promise;
  } finally {
    clearTimeout(timer);
  }
}

const clickTab = (webContents: Electron.WebContents, tab: string) =>
  runIsolated(
    webContents,
    `document.querySelector(${JSON.stringify(`a.servers[data-id="${tab}"]`)})?.click()`,
  ).catch(() => {});

/** En un mundo aparte: la página no puede cambiar lo que hace. */
const runIsolated = (webContents: Electron.WebContents, code: string): Promise<unknown> =>
  webContents.executeJavaScriptInIsolatedWorld(isolatedWorldId, [{ code }]);

function onLoadFailed(webContents: Electron.WebContents, onFailed: () => void) {
  webContents.on("did-fail-load", (_event, code, _description, _url, isMainFrame) => {
    if (isMainFrame && code !== errAborted) onFailed();
  });
  webContents.on("render-process-gone", onFailed);
}

function createPlayerWindow(session: Session) {
  const window = new BrowserWindow({
    show: false,
    width: 1280,
    height: 720,
    webPreferences: {
      session,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      disableDialogs: true,
      backgroundThrottling: false,
      autoplayPolicy: "no-user-gesture-required",
    },
  });
  window.webContents.setAudioMuted(true);
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => {
    if (!/^https?:/.test(event.url)) event.preventDefault();
  });
  return window;
}

/**
 * Hace que empiece el video, si la página lo permite. Termina cuando ya no vale la pena esperar más, y
 * dice si la página estaba libre de sospechas. Nunca pulsa en una página que pida demostrar que hay una persona, ni en la duda.
 */
async function startPlayer(window: BrowserWindow, signal: AbortSignal) {
  const { webContents } = window;
  const startedAt = Date.now();
  let isClicked = false;
  while (true) {
    await sleep(checkMs, undefined, { signal });
    const frames = webContents.mainFrame.framesInSubtree;
    const check = personCheck(await Promise.all(frames.map(readFrame)));
    signal.throwIfAborted();
    const elapsed = Date.now() - startedAt;
    if (check === "asks" || elapsed > (check === "clear" ? timeoutMs : doubtfulTimeoutMs)) {
      return check === "clear";
    }
    // Mientras carga, sus marcos cambian: lo que se leyó ya no dice qué hay en la ventana.
    if (check === "doubt" || webContents.isLoadingMainFrame()) continue;
    for (const frame of frames) runInFrame(frame, playVideos).catch(() => {});
    if (elapsed < clickAfterMs || isClicked) continue;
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
