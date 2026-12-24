import { contextBridge, type IpcRendererEvent, ipcRenderer } from "electron";
import {
  type DesktopApi,
  type DesktopRequests,
  jkanimeChangedChannel,
  sessionChangedChannel,
} from "../shared/ipc.ts";

/** Llama a la función del proceso principal con ese nombre. */
const request =
  <Name extends keyof DesktopRequests>(name: Name) =>
  (...args: Parameters<DesktopRequests[Name]>) =>
    ipcRenderer.invoke(name, ...args) as ReturnType<DesktopRequests[Name]>;

/** Escucha un canal del proceso principal, sin entregarle a la ventana el evento de Electron. */
const subscribe =
  <State>(channel: string) =>
  (listener: (state: State) => void) => {
    const forward = (_event: IpcRendererEvent, state: State) => listener(state);
    ipcRenderer.on(channel, forward);
    return () => ipcRenderer.off(channel, forward);
  };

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
  searchAnimes: request("searchAnimes"),
  cancelSearch: request("cancelSearch"),
  getJkanimeState: request("getJkanimeState"),
  openVerification: request("openVerification"),
  onSessionChange: subscribe(sessionChangedChannel),
  onJkanimeStateChange: subscribe(jkanimeChangedChannel),
};

contextBridge.exposeInMainWorld("riceAnime", api);
