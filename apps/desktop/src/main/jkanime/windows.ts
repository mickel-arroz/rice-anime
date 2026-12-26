import { BrowserWindow, type Session, session } from "electron";
import { windowIcon } from "../icon.ts";
import type { OpenPage } from "./browser.ts";
import type { Page } from "./reader.ts";
import type { VerificationWindow, VerificationWindowEvents } from "./verification.ts";

/** Una página larga, con sus anuncios, tarda unos 7 s; su HTML llega bastante antes. */
const timeoutMs = 30_000;
/** Para cada dato que pide una página ya abierta. */
const postTimeoutMs = 15_000;
/** Mundo de JavaScript aparte: la página no puede cambiar lo que se lee de ella. */
const isolatedWorldId = 1000;
/** Chromium la da cuando una navegación reemplaza a otra; no es un fallo del sitio. */
const errAborted = -3;

/**
 * Una ventana para un sitio ajeno, con sus anuncios: va sin preload, con sandbox y en la sesión de
 * jkanime, y no puede pedir permisos, descargar, abrir ventanas ni sonar.
 */
export function createForeignWindow(
  jkanimeSession: Session,
  { webPreferences, ...options }: Electron.BrowserWindowConstructorOptions,
) {
  const window = new BrowserWindow({
    ...options,
    webPreferences: {
      autoplayPolicy: "document-user-activation-required",
      ...webPreferences,
      session: jkanimeSession,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      disableDialogs: true,
    },
  });
  window.webContents.setAudioMuted(true);
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  return window;
}

interface ForeignWindowOptions {
  open(): BrowserWindow;
  signal: AbortSignal;
  /** Con lo que falla si la ventana se pierde. */
  lostError: Error;
}

/** Abre una ventana ajena mientras dura `use`, y la cierra cuando termina o se cancela. */
export async function withForeignWindow<T>(
  { open, signal, lostError }: ForeignWindowOptions,
  use: (window: BrowserWindow, stopped: AbortSignal) => Promise<T>,
): Promise<T> {
  signal.throwIfAborted();
  const window = open();
  const lost = Promise.withResolvers<never>();
  const onAbort = () => lost.reject(signal.reason);
  const stop = new AbortController();
  signal.addEventListener("abort", onAbort, { once: true });
  window.on("closed", () => lost.reject(lostError));
  try {
    return await Promise.race([lost.promise, use(window, stop.signal)]);
  } finally {
    stop.abort();
    signal.removeEventListener("abort", onAbort);
    window.destroy();
  }
}

/** Carga una página y la entrega sin esperar a sus anuncios. Falla si no carga o si tarda demasiado. */
export async function loadPage(window: BrowserWindow, url: string): Promise<Page> {
  const loaded = Promise.withResolvers<Page>();
  const fail = (reason: string) => loaded.reject(new Error(`${url}: ${reason}`));
  const timer = setTimeout(() => fail("no respondió a tiempo"), timeoutMs);
  watchPages(window, { onPage: loaded.resolve, onFailed: () => fail("no cargó") });
  // Los fallos ya llegan por `watchPages`.
  window.loadURL(url).catch(() => {});
  try {
    return await loaded.promise;
  } finally {
    clearTimeout(timer);
  }
}

/** Las ventanas de jkanime, que además no salen del sitio. */
export function createJkanimeWindows(siteUrl: string, jkanimeSession: Session) {
  function createWindow(options: Electron.BrowserWindowConstructorOptions, onBlocked = () => {}) {
    const window = createForeignWindow(jkanimeSession, options);
    const { webContents } = window;
    // Solo la página principal: el reto de Cloudflare corre en un iframe de otro sitio.
    const stayOnSite = (event: { url: string; preventDefault(): void }) => {
      if (URL.parse(event.url)?.origin === new URL(siteUrl).origin) return;
      event.preventDefault();
      onBlocked();
    };
    webContents.on("will-navigate", stayOnSite);
    webContents.on("will-redirect", (event) => {
      if (event.isMainFrame) stayOnSite(event);
    });
    return window;
  }

  return {
    /**
     * Abre una página en una ventana oculta y la entrega sin esperar a los anuncios. La ventana se
     * cierra cuando `use` termina.
     */
    async withPage<T>(
      url: string,
      signal: AbortSignal,
      use: (page: OpenPage) => Promise<T>,
    ): Promise<T> {
      // Una vez cargada ya no cuenta: es un anuncio que intenta llevarse la ventana, y se impidió.
      const blocked = Promise.withResolvers<never>();
      const onBlocked = () => blocked.reject(new Error(`${url}: lleva a otro sitio`));
      const open = () => createWindow({ show: false }, onBlocked);
      const lostError = new Error(`${url}: se cerró la ventana`);
      return withForeignWindow({ open, signal, lostError }, async (window) => {
        const page = await Promise.race([blocked.promise, loadPage(window, url)]);
        const post: OpenPage["post"] = (path, fields) =>
          postForm(window.webContents, new URL(path, siteUrl).href, fields);
        return use({ ...page, post });
      });
    },

    openVerificationWindow(
      events: VerificationWindowEvents,
      url: string | null,
    ): VerificationWindow {
      const window = createWindow({
        width: 900,
        height: 720,
        title: "jkanime: resuelve la verificación para continuar",
        icon: windowIcon,
      });
      window.removeMenu();
      window.on("page-title-updated", (event) => event.preventDefault());
      window.on("closed", events.onClosed);
      watchPages(window, events);
      window.loadURL(url ?? siteUrl).catch(() => {});
      return {
        focus: () => {
          if (window.isMinimized()) window.restore();
          window.focus();
        },
        close: () => window.destroy(),
      };
    },
  };
}

/** La sesión de jkanime, que guarda en el disco la verificación ya pasada. */
export function openJkanimeSession(): Session {
  const jkanimeSession = session.fromPartition("persist:jkanime");
  jkanimeSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  jkanimeSession.setPermissionCheckHandler(() => false);
  jkanimeSession.setDevicePermissionHandler(() => false);
  jkanimeSession.on("will-download", (event) => event.preventDefault());
  return jkanimeSession;
}

/** Avisa si la página principal no carga, con el código de Chromium, o si se pierde: entonces, con 0. */
export function onLoadFailed({ webContents }: BrowserWindow, onFailed: (code: number) => void) {
  webContents.on("did-fail-load", (_event, code, _description, _url, isMainFrame) => {
    if (isMainFrame && code !== errAborted) onFailed(code);
  });
  webContents.on("render-process-gone", () => onFailed(0));
}

/** Avisa cada página que carga la ventana, en cuanto está su HTML. */
function watchPages(
  window: BrowserWindow,
  { onPage, onFailed }: { onPage(page: Page): void; onFailed(code: number): void },
) {
  const { webContents } = window;
  let status = 0;
  webContents.on("did-navigate", (_event, _url, httpStatus) => {
    status = httpStatus;
  });
  webContents.on("dom-ready", async () => {
    // La página de error de Chromium no tiene estado HTTP; ya la avisó `did-fail-load`.
    if (status <= 0) return;
    const page = { status };
    // Falla si la ventana se cerró o ya navegó a otra página, que dará su propio aviso.
    const html = await readHtml(webContents).catch(() => null);
    if (html !== null) onPage({ ...page, html });
  });
  onLoadFailed(window, onFailed);
}

const readHtml = (webContents: Electron.WebContents) =>
  runIsolated(webContents, "document.documentElement.outerHTML") as Promise<string>;

/** En un mundo de JavaScript aparte: la página no puede cambiar lo que hace. */
export const runIsolated = (webContents: Electron.WebContents, code: string): Promise<unknown> =>
  webContents.executeJavaScriptInIsolatedWorld(isolatedWorldId, [{ code }]);

/** Envía un formulario desde la página, que es quien tiene la verificación pasada. */
async function postForm(
  webContents: Electron.WebContents,
  url: string,
  fields: Record<string, string>,
): Promise<Page> {
  const send = `(async () => {
    const response = await fetch(${JSON.stringify(url)}, {
      method: "POST",
      headers: { "x-requested-with": "XMLHttpRequest" },
      body: new URLSearchParams(${JSON.stringify(fields)}),
      signal: AbortSignal.timeout(${postTimeoutMs}),
    });
    return {
      status: response.status,
      html: await response.text(),
      isVerification: response.headers.get("cf-mitigated") === "challenge",
    };
  })()`;
  const timeout = Promise.withResolvers<never>();
  // Además del límite de la página, por si navegó y su respuesta ya no va a llegar.
  const timer = setTimeout(
    () => timeout.reject(new Error(`${url}: no respondió a tiempo`)),
    postTimeoutMs + 1000,
  );
  try {
    return await Promise.race([timeout.promise, runIsolated(webContents, send) as Promise<Page>]);
  } finally {
    clearTimeout(timer);
  }
}
