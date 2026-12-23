import { hostname } from "node:os";
import { join } from "node:path";
import { app, BrowserWindow, safeStorage, shell } from "electron";
import { type SessionState, sessionChangedChannel } from "../shared/ipc.ts";
import { createApiClient } from "./api-client.ts";
import { canReceiveAppLinks, receiveAppLinks, registerAppProtocol } from "./app-links.ts";
import { computerName, createDispositivoId, osName } from "./dispositivo.ts";
import { setDevDockIcon, windowIcon } from "./icon.ts";
import { registerIpcHandlers } from "./ipc.ts";
import { downloadPhoto } from "./photo.ts";
import { createSession, type Session } from "./session.ts";
import { watchSession } from "./session-watch.ts";
import { createThemeSetting, windowBackground } from "./theme.ts";
import { createTokenStorage } from "./token-storage.ts";

const defaultApiUrl = import.meta.env.MAIN_VITE_API_URL ?? "http://localhost:8787";
// Una app instalada solo habla con la API que se fijó al compilar.
const apiUrl = (!app.isPackaged && process.env.RICE_ANIME_API_URL) || defaultApiUrl;
/** Sesión sembrada con `pnpm db:seed`, para entrar sin Google. Una app instalada la ignora. */
const devSessionToken = app.isPackaged ? undefined : process.env.RICE_ANIME_SESSION_TOKEN;
/**
 * Los tests abren la app sin cambiar qué programa atiende `rice-anime://` en el sistema, y le
 * entregan ellos mismos los enlaces.
 */
const skipProtocol = !app.isPackaged && process.env.RICE_ANIME_SKIP_PROTOCOL === "1";

function createWindow() {
  const window = new BrowserWindow({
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

  // La ventana solo muestra la app: no navega a otros sitios ni abre ventanas nuevas.
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());

  // La define `electron-vite dev`; en una compilación no existe.
  const devServerUrl = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL;
  if (devServerUrl) window.loadURL(devServerUrl);
  else window.loadFile(join(import.meta.dirname, "../renderer/index.html"));
}

/** Trae la app al frente. En macOS puede seguir abierta sin ventanas. */
function showWindow() {
  const [window] = BrowserWindow.getAllWindows();
  if (!window) return createWindow();
  if (window.isMinimized()) window.restore();
  window.focus();
}

function broadcastSession(state: SessionState) {
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send(sessionChangedChannel, state);
  }
}

const apiClient = createApiClient({ baseUrl: apiUrl, fetch });

async function openApp(): Promise<Session> {
  setDevDockIcon();
  const themeSetting = createThemeSetting(join(app.getPath("userData"), "theme.json"));
  const encryptedStorage = (name: string) =>
    createTokenStorage({
      file: join(app.getPath("userData"), name),
      cipher: safeStorage,
      platform: process.platform,
    });
  const tokenStorage = encryptedStorage("session.bin");
  const session = createSession({
    storage: tokenStorage,
    pendingRevocations: encryptedStorage("revocations.bin"),
    api: apiClient,
    openBrowser: (url) => shell.openExternal(url),
    canReceiveLinks: skipProtocol || canReceiveAppLinks(app.isPackaged, process.platform),
    dispositivo: {
      id: createDispositivoId(join(app.getPath("userData"), "dispositivo.json")),
      name: computerName(hostname()),
      os: osName(process.platform, process.getSystemVersion()),
    },
    onChange: broadcastSession,
  });
  if (devSessionToken) await session.start(devSessionToken);

  registerIpcHandlers({
    getApiStatus: apiClient.getStatus,
    setTheme: themeSetting.setTheme,
    getSession: session.getState,
    retrySession: session.retry,
    signIn: session.signIn,
    cancelSignIn: session.cancelSignIn,
    signOut: session.signOut,
    getPhoto: async () => {
      const state = await session.getState();
      const photoUrl = state.status === "signed-in" ? state.usuario.photoUrl : null;
      return photoUrl && downloadPhoto(photoUrl, fetch);
    },
    getTokenProtection: tokenStorage.getProtection,
  });
  createWindow();
  app.on("browser-window-focus", watchSession(session.refresh));
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
  return session;
}

// Una sola instancia: el enlace que abre una segunda le llega a la primera.
if (app.requestSingleInstanceLock()) {
  if (!skipProtocol) registerAppProtocol(app, process.platform);
  const opened = app.whenReady().then(openApp);
  receiveAppLinks({
    app,
    argv: process.argv,
    onOpen: async (link) => {
      const session = await opened;
      showWindow();
      if (link) await session.receiveLink(link);
    },
  });
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
} else {
  app.quit();
}
