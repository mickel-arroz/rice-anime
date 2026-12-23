import { contextBridge, ipcRenderer } from "electron";
import { type DesktopApi, ipcChannels } from "../shared/ipc.ts";

const api: DesktopApi = {
  getApiStatus: () => ipcRenderer.invoke(ipcChannels.getApiStatus),
  setTheme: (theme) => ipcRenderer.invoke(ipcChannels.setTheme, theme),
};

contextBridge.exposeInMainWorld("riceAnime", api);
