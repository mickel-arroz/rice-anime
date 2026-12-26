import { join } from "node:path";
import { app, BrowserWindow } from "electron";
import { windowIcon } from "./icon.ts";
import { windowBackground } from "./theme.ts";

interface MainWindowOptions {
  /** Se va a cerrar, y se puede impedir. */
  onClose(event: Electron.Event): void;
  /** Se apaga la computadora, o se cierra la sesión de Windows. */
  onSessionEnd(event: Electron.Event): void;
  /** Se abrió, se ocultó, se minimizó o volvió. */
  onShownChange(isShown: boolean): void;
}

/** La ventana de la app. Las de los Sitios son aparte. */
export function createMainWindow({ onClose, onSessionEnd, onShownChange }: MainWindowOptions) {
  let current: BrowserWindow | null = null;

  const isShown = () => Boolean(current?.isVisible() && !current.isMinimized());

  function open({ show = true } = {}) {
    const window = new BrowserWindow({
      show,
      width: 1100,
      height: 720,
      autoHideMenuBar: true,
      icon: windowIcon,
      backgroundColor: windowBackground(),
      webPreferences: {
        preload: join(import.meta.dirname, "../preload/index.cjs"),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
      },
    });

    current = window;
    window.on("close", onClose);
    // Windows no le avisa a la app, solo a sus ventanas, aunque estén ocultas.
    window.on("session-end", onSessionEnd);
    const shownChanged = () => onShownChange(isShown());
    window.on("show", shownChanged);
    window.on("hide", shownChanged);
    window.on("minimize", shownChanged);
    window.on("restore", shownChanged);
    window.on("closed", () => {
      current = null;
    });

    // La ventana solo muestra la app: no navega a otros sitios ni abre ventanas nuevas.
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("will-navigate", (event) => event.preventDefault());

    // La define `electron-vite dev`; en una compilación no existe.
    const devServerUrl = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL;
    if (devServerUrl) window.loadURL(devServerUrl);
    else window.loadFile(join(import.meta.dirname, "../renderer/index.html"));
    return window;
  }

  return {
    /** La de Electron, si está abierta; oculta o no. */
    get: () => current,

    isVisible: () => current?.isVisible() ?? false,

    /** Está abierta y sin minimizar, aunque la tape otra. */
    isShown,

    /** El Usuario la tiene delante, y no otra de la app, como la de la verificación de un Sitio. */
    isInFront: () => current !== null && BrowserWindow.getFocusedWindow() === current,

    /** La trae al frente, o la abre si no estaba. */
    show() {
      if (!current) {
        open();
        return;
      }
      if (current.isMinimized()) current.restore();
      current.show();
      current.focus();
    },

    /** Deja de verse. Si no estaba abierta, la abre sin mostrarla. */
    hide() {
      const window = current ?? open({ show: false });
      if (!window.isFullScreen()) return window.hide();
      // En macOS, ocultarla a pantalla completa dejaría la pantalla en negro.
      window.once("leave-full-screen", () => window.hide());
      window.setFullScreen(false);
    },

    minimize: () => (current ?? open({ show: false })).minimize(),
  };
}
