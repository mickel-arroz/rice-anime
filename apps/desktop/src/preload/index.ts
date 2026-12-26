import { contextBridge, type IpcRendererEvent, ipcRenderer } from "electron";
import {
  type DesktopApi,
  type DesktopRequests,
  type SessionState,
  sessionChangedChannel,
} from "../shared/ipc.ts";

/** Llama a la función del proceso principal con ese nombre. */
const request =
  <Name extends keyof DesktopRequests>(name: Name) =>
  (...args: Parameters<DesktopRequests[Name]>) =>
    ipcRenderer.invoke(name, ...args) as ReturnType<DesktopRequests[Name]>;

// A mano, para que se vea en un solo sitio qué alcanza la ventana.
const api: DesktopApi = {
  getApiStatus: request("getApiStatus"),
  setTheme: request("setTheme"),
  getSession: request("getSession"),
  retrySession: request("retrySession"),
  signIn: request("signIn"),
  cancelSignIn: request("cancelSignIn"),
  signOut: request("signOut"),
  getPhoto: request("getPhoto"),
  getTokenProtection: request("getTokenProtection"),
  onSessionChange(listener) {
    const forward = (_event: IpcRendererEvent, state: SessionState) => listener(state);
    ipcRenderer.on(sessionChangedChannel, forward);
    return () => ipcRenderer.off(sessionChangedChannel, forward);
  },
};

contextBridge.exposeInMainWorld("riceAnime", api);
