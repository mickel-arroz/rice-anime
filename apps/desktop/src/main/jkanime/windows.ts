import { BrowserWindow, type Session, session } from "electron";
import { windowIcon } from "../icon.ts";
import type { Page } from "./reader.ts";
import type { VerificationWindow, VerificationWindowEvents } from "./verification.ts";

/** Una página larga, con sus anuncios, tarda unos 7 s; su HTML llega bastante antes. */
const timeoutMs = 30_000;
/** Mundo de JavaScript aparte: la página no puede cambiar lo que se lee de ella. */
const isolatedWorldId = 1000;
/** Chromium la da cuando una navegación reemplaza a otra; no es un fallo del sitio. */
const errAborted = -3;

/**
 * Las ventanas de jkanime. Es un sitio ajeno, con anuncios: van sin preload, con sandbox y con una
 * sesión propia, y no pueden pedir permisos, descargar, abrir ventanas, sonar ni salir del sitio.
 */
export function createJkanimeWindows(siteUrl: string) {
  const jkanimeSession = openSession();

  function createWindow(options: Electron.BrowserWindowConstructorOptions, onBlocked = () => {}) {
    const window = new BrowserWindow({
      ...options,
      webPreferences: {
        session: jkanimeSession,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        disableDialogs: true,
        autoplayPolicy: "document-user-activation-required",
      },
    });
    const { webContents } = window;
    webContents.setAudioMuted(true);
    webContents.setWindowOpenHandler(() => ({ action: "deny" }));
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
    /** Carga una página en una ventana oculta y la entrega sin esperar a los anuncios. */
    async loadPage(url: string, signal: AbortSignal): Promise<Page> {
      const { promise, resolve, reject } = Promise.withResolvers<Page>();
      const fail = (reason: string) => reject(new Error(`${url}: ${reason}`));
      const onAbort = () => fail("cancelada");
      const window = createWindow({ show: false }, () => fail("lleva a otro sitio"));
      const timeout = setTimeout(() => fail("no respondió a tiempo"), timeoutMs);
      signal.addEventListener("abort", onAbort, { once: true });
      window.on("closed", () => fail("se cerró la ventana"));
      watchPages(window, { onPage: resolve, onFailed: () => fail("no cargó") });
      // Los fallos ya llegan por `watchPages`.
      window.loadURL(url).catch(() => {});
      try {
        return await promise;
      } finally {
        clearTimeout(timeout);
        signal.removeEventListener("abort", onAbort);
        window.destroy();
      }
    },

    openVerificationWindow(events: VerificationWindowEvents): VerificationWindow {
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
      window.loadURL(siteUrl).catch(() => {});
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
function openSession(): Session {
  const jkanimeSession = session.fromPartition("persist:jkanime");
  jkanimeSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  jkanimeSession.setPermissionCheckHandler(() => false);
  jkanimeSession.setDevicePermissionHandler(() => false);
  jkanimeSession.on("will-download", (event) => event.preventDefault());
  return jkanimeSession;
}

/** Avisa cada página que carga la ventana, en cuanto está su HTML. */
function watchPages(
  { webContents }: BrowserWindow,
  { onPage, onFailed }: Pick<VerificationWindowEvents, "onPage" | "onFailed">,
) {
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
  webContents.on("did-fail-load", (_event, code, _description, _url, isMainFrame) => {
    if (isMainFrame && code !== errAborted) onFailed();
  });
  webContents.on("render-process-gone", onFailed);
}

const readHtml = (webContents: Electron.WebContents): Promise<string> =>
  webContents.executeJavaScriptInIsolatedWorld(isolatedWorldId, [
    { code: "document.documentElement.outerHTML" },
  ]);
