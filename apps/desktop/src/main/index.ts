import { hostname } from "node:os";
import { join } from "node:path";
import { app, BrowserWindow, safeStorage } from "electron";
import { type SessionState, sessionChangedChannel } from "../shared/ipc.ts";
import { createApiClient } from "./api-client.ts";
import { computerName, createDispositivoId, osName } from "./dispositivo.ts";
import { setDevDockIcon, windowIcon } from "./icon.ts";
import { registerIpcHandlers } from "./ipc.ts";
import { downloadPhoto } from "./photo.ts";
import { createSession } from "./session.ts";
import { createThemeSetting, windowBackground } from "./theme.ts";
import { createTokenStorage } from "./token-storage.ts";

const defaultApiUrl = import.meta.env.MAIN_VITE_API_URL ?? "http://localhost:8787";
// Una app instalada solo habla con la API que se fijó al compilar.
const apiUrl = (!app.isPackaged && process.env.RICE_ANIME_API_URL) || defaultApiUrl;
/** Sesión sembrada con `pnpm db:seed`, para entrar sin Google. Una app instalada la ignora. */
const devSessionToken = app.isPackaged ? undefined : process.env.RICE_ANIME_SESSION_TOKEN;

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

function broadcastSession(state: SessionState) {
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send(sessionChangedChannel, state);
  }
}

const apiClient = createApiClient({ baseUrl: apiUrl, fetch });

app.whenReady().then(async () => {
  setDevDockIcon();
  const themeSetting = createThemeSetting(join(app.getPath("userData"), "theme.json"));
  const tokenStorage = createTokenStorage({
    file: join(app.getPath("userData"), "session.bin"),
    cipher: safeStorage,
    platform: process.platform,
  });
  const session = createSession({
    storage: tokenStorage,
    api: apiClient,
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
    signOut: session.signOut,
    getPhoto: async () => {
      const state = await session.getState();
      const photoUrl = state.status === "signed-in" ? state.usuario.photoUrl : null;
      return photoUrl && downloadPhoto(photoUrl, fetch);
    },
    getTokenProtection: tokenStorage.getProtection,
  });
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
