import { setTimeout as sleep } from "node:timers/promises";
import { BrowserWindow, type Session, type WebFrameMain } from "electron";
import { type EnlaceDirecto, PlayerLostError, type ResolveEnlace } from "./enlaces.ts";
import { enlaceKind, type FrameContent, headersOf, personCheck } from "./reproductor.ts";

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

/** Lo que hay que saber de la red de una ventana. */
interface NetworkListener {
  onSend(details: Electron.OnSendHeadersListenerDetails): void;
  onResponse(details: Electron.OnResponseStartedListenerDetails): void;
}

/**
 * Saca Enlaces directos abriendo cada reproductor en una ventana oculta y escuchando su red. Son
 * sitios ajenos: la sesión de jkanime ya les niega permisos y descargas.
 */
export function createResolvedor(siteUrl: string, session: Session): ResolveEnlace {
  // La sesión admite un solo oyente de cada evento: se reparte por ventana.
  const listeners = new Map<number | undefined, NetworkListener>();
  session.webRequest.onSendHeaders((details) =>
    listeners.get(details.webContentsId)?.onSend(details),
  );
  session.webRequest.onResponseStarted((details) =>
    listeners.get(details.webContentsId)?.onResponse(details),
  );

  return async ({ playerUrl }, signal) => {
    signal.throwIfAborted();
    const window = createPlayerWindow(session);
    const { webContents } = window;
    const { id } = webContents;
    const result = Promise.withResolvers<EnlaceDirecto | null>();
    const giveUp = () => result.resolve(null);
    const onAbort = () => result.reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
    window.on("closed", () => result.reject(new PlayerLostError("Se cerró el reproductor")));

    const sent = new Map<number, Electron.OnSendHeadersListenerDetails>();
    listeners.set(id, {
      onSend: (details) => sent.set(details.id, details),
      onResponse: async (details) => {
        const kind = enlaceKind({
          url: details.url,
          resourceType: details.resourceType,
          status: details.statusCode,
          contentType: contentType(details.responseHeaders),
        });
        if (!kind) return;
        const { url, resourceType, referrer } = details;
        const headers = sent.get(details.id)?.requestHeaders ?? {};
        const cookies = await session.cookies.get({ url }).catch(() => []);
        result.resolve({
          url,
          kind,
          headers: headersOf({ url, resourceType, referrer, headers }, cookies),
        });
      },
    });

    // Lo que no se puede usar se descarta enseguida.
    webContents.on("did-navigate", (_event, _url, status) => {
      if (status >= 400) giveUp();
    });
    webContents.on("did-fail-load", (_event, code, _description, _url, isMainFrame) => {
      if (isMainFrame && code !== errAborted) giveUp();
    });
    webContents.on("render-process-gone", giveUp);

    const stop = new AbortController();
    try {
      window.loadURL(playerUrl, { httpReferrer: new URL("/", siteUrl).href }).catch(() => {});
      startPlayer(window, stop.signal).then(giveUp, (error) => {
        if (!stop.signal.aborted) result.reject(error);
      });
      return await result.promise;
    } finally {
      stop.abort();
      signal.removeEventListener("abort", onAbort);
      listeners.delete(id);
      window.destroy();
    }
  };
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
 * Hace que empiece el video, si la página lo permite. Termina cuando ya no vale la pena esperar más.
 * Nunca pulsa en una página que pida demostrar que hay una persona, ni en la duda.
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
    if (check === "asks" || elapsed > (check === "clear" ? timeoutMs : doubtfulTimeoutMs)) return;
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

function contentType(headers: Record<string, string[]> = {}) {
  const name = Object.keys(headers).find((key) => key.toLowerCase() === "content-type");
  return (name && headers[name]?.[0]) || "";
}
