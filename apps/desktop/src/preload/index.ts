import { contextBridge, type IpcRendererEvent, ipcRenderer } from "electron";
import {
  type DesktopApi,
  ipcChannels,
  type SessionState,
  sessionChangedChannel,
} from "../shared/ipc.ts";

const api: DesktopApi = {
  getApiStatus: () => ipcRenderer.invoke(ipcChannels.getApiStatus),
  setTheme: (theme) => ipcRenderer.invoke(ipcChannels.setTheme, theme),
  getSession: () => ipcRenderer.invoke(ipcChannels.getSession),
  retrySession: () => ipcRenderer.invoke(ipcChannels.retrySession),
  signIn: () => ipcRenderer.invoke(ipcChannels.signIn),
  cancelSignIn: () => ipcRenderer.invoke(ipcChannels.cancelSignIn),
  signOut: () => ipcRenderer.invoke(ipcChannels.signOut),
  getPhoto: () => ipcRenderer.invoke(ipcChannels.getPhoto),
  getTokenProtection: () => ipcRenderer.invoke(ipcChannels.getTokenProtection),
  onSessionChange(listener) {
    const forward = (_event: IpcRendererEvent, state: SessionState) => listener(state);
    ipcRenderer.on(sessionChangedChannel, forward);
    return () => ipcRenderer.off(sessionChangedChannel, forward);
  },
};

contextBridge.exposeInMainWorld("riceAnime", api);
