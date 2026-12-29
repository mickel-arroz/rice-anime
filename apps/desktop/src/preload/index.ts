import { contextBridge, type IpcRendererEvent, ipcRenderer } from "electron";
import type { DesktopApi, DesktopEvents, DesktopRequests, Subscribe } from "../shared/ipc.ts";

/** Llama a la función del proceso principal con ese nombre. */
const request =
  <Name extends keyof DesktopRequests>(name: Name) =>
  (...args: Parameters<DesktopRequests[Name]>) =>
    ipcRenderer.invoke(name, ...args) as ReturnType<DesktopRequests[Name]>;

/** Escucha el aviso con ese nombre, sin entregarle a la ventana el evento de Electron. */
const subscribe =
  <Name extends keyof DesktopEvents>(name: Name): Subscribe<DesktopEvents[Name]> =>
  (listener) => {
    const forward = (_event: IpcRendererEvent, state: DesktopEvents[Name]) => listener(state);
    ipcRenderer.on(name, forward);
    return () => ipcRenderer.off(name, forward);
  };

// A mano, para que se vea en un solo sitio qué alcanza la ventana.
const api: DesktopApi = {
  getApiStatus: request("getApiStatus"),
  setTheme: request("setTheme"),
  isWindowShown: request("isWindowShown"),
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
  getAnimesNuevos: request("getAnimesNuevos"),
  setDescartado: request("setDescartado"),
  getDescargas: request("getDescargas"),
  sync: request("sync"),
  getDispositivos: request("getDispositivos"),
  renameDispositivo: request("renameDispositivo"),
  unlinkDispositivo: request("unlinkDispositivo"),
  checkAnimeDescargas: request("checkAnimeDescargas"),
  askDescarga: request("askDescarga"),
  askSueltos: request("askSueltos"),
  askFaltan: request("askFaltan"),
  validarAnime: request("validarAnime"),
  getValidarTodos: request("getValidarTodos"),
  validarTodos: request("validarTodos"),
  getAnimeEnDispositivos: request("getAnimeEnDispositivos"),
  cancelDescarga: request("cancelDescarga"),
  resumeDescargas: request("resumeDescargas"),
  takeViewRequest: request("takeViewRequest"),
  takeElegirRequest: request("takeElegirRequest"),
  retryLoading: request("retryLoading"),
  followAnime: request("followAnime"),
  unfollowAnime: request("unfollowAnime"),
  getVistos: request("getVistos"),
  markVisto: request("markVisto"),
  rateVisto: request("rateVisto"),
  removeVisto: request("removeVisto"),
  getFichasDeAnime: request("getFichasDeAnime"),
  chooseFicha: request("chooseFicha"),
  searchCandidatas: request("searchCandidatas"),
  readCandidata: request("readCandidata"),
  cancelCandidatas: request("cancelCandidatas"),
  redownloadQuitadas: request("redownloadQuitadas"),
  keepQuitadas: request("keepQuitadas"),
  getSitiosState: request("getSitiosState"),
  openVerification: request("openVerification"),
  getRevision: request("getRevision"),
  getPaso: request("getPaso"),
  dismissPaso: request("dismissPaso"),
  reviseNow: request("reviseNow"),
  getCarpetaRaiz: request("getCarpetaRaiz"),
  getCarpetaRaizPath: request("getCarpetaRaizPath"),
  chooseCarpetaRaiz: request("chooseCarpetaRaiz"),
  openCarpetaRaiz: request("openCarpetaRaiz"),
  setDownloads: request("setDownloads"),
  getBandeja: request("getBandeja"),
  dismissBandejaNotice: request("dismissBandejaNotice"),
  getAutostart: request("getAutostart"),
  setAutostart: request("setAutostart"),
  getAvisosDeAnimesNuevos: request("getAvisosDeAnimesNuevos"),
  setAvisosDeAnimesNuevos: request("setAvisosDeAnimesNuevos"),
  getOrden: request("getOrden"),
  setOrden: request("setOrden"),
  getOrdenDeVistos: request("getOrdenDeVistos"),
  setOrdenDeVistos: request("setOrdenDeVistos"),
  getPetalos: request("getPetalos"),
  setPetalos: request("setPetalos"),
  getActualizaciones: request("getActualizaciones"),
  checkActualizaciones: request("checkActualizaciones"),
  restartToUpdate: request("restartToUpdate"),
  openReleasePage: request("openReleasePage"),
  openEnSitio: request("openEnSitio"),
  showVideo: request("showVideo"),
  onWindowShownChange: subscribe("onWindowShownChange"),
  onSessionChange: subscribe("onSessionChange"),
  onSitiosStateChange: subscribe("onSitiosStateChange"),
  onAnimeDetailChange: subscribe("onAnimeDetailChange"),
  onSeguimientosChange: subscribe("onSeguimientosChange"),
  onVistosChange: subscribe("onVistosChange"),
  onUltimosAgregadosChange: subscribe("onUltimosAgregadosChange"),
  onAnimesNuevosChange: subscribe("onAnimesNuevosChange"),
  onDescargasChange: subscribe("onDescargasChange"),
  onDescargaProgress: subscribe("onDescargaProgress"),
  onDispositivosChange: subscribe("onDispositivosChange"),
  onViewRequested: subscribe("onViewRequested"),
  onElegirRequested: subscribe("onElegirRequested"),
  onRevisionChange: subscribe("onRevisionChange"),
  onPasoChange: subscribe("onPasoChange"),
  onCarpetaRaizChange: subscribe("onCarpetaRaizChange"),
  onValidarTodosChange: subscribe("onValidarTodosChange"),
  onActualizacionesChange: subscribe("onActualizacionesChange"),
};

contextBridge.exposeInMainWorld("riceAnime", api);
