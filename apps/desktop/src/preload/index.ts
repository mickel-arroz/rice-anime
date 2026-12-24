import { contextBridge, type IpcRendererEvent, ipcRenderer } from "electron";
import {
  animeDetailChangedChannel,
  carpetaRaizChangedChannel,
  type DesktopApi,
  type DesktopRequests,
  descargasChangedChannel,
  descargasRequestedChannel,
  jkanimeChangedChannel,
  revisionChangedChannel,
  seguimientosChangedChannel,
  sessionChangedChannel,
  ultimosAgregadosChangedChannel,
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
  openAnime: request("openAnime"),
  closeAnime: request("closeAnime"),
  getSeguimientos: request("getSeguimientos"),
  getUltimosAgregados: request("getUltimosAgregados"),
  getDescargas: request("getDescargas"),
  syncDescargas: request("syncDescargas"),
  getAnimeDescargas: request("getAnimeDescargas"),
  askDescarga: request("askDescarga"),
  cancelDescarga: request("cancelDescarga"),
  resumeDescargas: request("resumeDescargas"),
  takeDescargasRequest: request("takeDescargasRequest"),
  retryLoading: request("retryLoading"),
  followAnime: request("followAnime"),
  unfollowAnime: request("unfollowAnime"),
  getJkanimeState: request("getJkanimeState"),
  openVerification: request("openVerification"),
  getRevision: request("getRevision"),
  getCarpetaRaiz: request("getCarpetaRaiz"),
  chooseCarpetaRaiz: request("chooseCarpetaRaiz"),
  setDownloads: request("setDownloads"),
  onSessionChange: subscribe(sessionChangedChannel),
  onJkanimeStateChange: subscribe(jkanimeChangedChannel),
  onAnimeDetailChange: subscribe(animeDetailChangedChannel),
  onSeguimientosChange: subscribe(seguimientosChangedChannel),
  onUltimosAgregadosChange: subscribe(ultimosAgregadosChangedChannel),
  onDescargasChange: subscribe(descargasChangedChannel),
  onDescargasRequested: subscribe(descargasRequestedChannel),
  onRevisionChange: subscribe(revisionChangedChannel),
  onCarpetaRaizChange: subscribe(carpetaRaizChangedChannel),
};

contextBridge.exposeInMainWorld("riceAnime", api);
