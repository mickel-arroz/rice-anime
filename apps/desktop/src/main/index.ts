import { join } from "node:path";
import { app, BrowserWindow } from "electron";
import { createApiClient } from "./api-client.ts";
import { registerIpcHandlers } from "./ipc.ts";
import { createThemeSetting, windowBackground } from "./theme.ts";

const defaultApiUrl = import.meta.env.MAIN_VITE_API_URL ?? "http://localhost:8787";
// Una app instalada solo habla con la API que se fijó al compilar.
const apiUrl = (!app.isPackaged && process.env.RICE_ANIME_API_URL) || defaultApiUrl;

function createWindow() {
  const window = new BrowserWindow({
    width: 1100,
    height: 720,
    autoHideMenuBar: true,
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

const apiClient = createApiClient({ baseUrl: apiUrl, fetch });

app.whenReady().then(() => {
  const themeSetting = createThemeSetting(join(app.getPath("userData"), "theme.json"));
  registerIpcHandlers({
    getApiStatus: apiClient.getStatus,
    setTheme: themeSetting.setTheme,
  });
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
