import { homedir, hostname } from "node:os";
import { join } from "node:path";
import { jkanimeUrl as defaultJkanimeUrl } from "@rice-anime/shared";
import { app, BrowserWindow, net, safeStorage, shell } from "electron";
import { systemName } from "../shared/avisos-descargas.ts";
import { noDescargas } from "../shared/descargas.ts";
import { noDispositivos } from "../shared/dispositivos.ts";
import type { DesktopEvents, DesktopRequests } from "../shared/ipc.ts";
import { noSeguimientos } from "../shared/seguimientos.ts";
import { noUltimosAgregados } from "../shared/ultimos-agregados.ts";
import { type Ajustes, createAjustes } from "./ajustes.ts";
import { createAnimeDetail } from "./anime-detail.ts";
import { createApiClient } from "./api-client.ts";
import { canReceiveAppLinks, receiveAppLinks, registerAppProtocol } from "./app-links.ts";
import { createCatalogo } from "./catalogo.ts";
import { createMeasure } from "./descargas/calidad.ts";
import { createCarpetas } from "./descargas/carpetas.ts";
import { createComprobar } from "./descargas/comprobacion.ts";
import { createDescargar, type OpenRoot } from "./descargas/descargar.ts";
import { findHerramientas } from "./descargas/herramientas.ts";
import { createDescargasNotifier } from "./descargas/notification.ts";
import { createParciales } from "./descargas/parciales.ts";
import { createPlayers } from "./descargas/reproductores.ts";
import { createResolvedor } from "./descargas/resolvedor.ts";
import { createFileTransport } from "./descargas/transporte.ts";
import { createHlsTransport } from "./descargas/transporte-hls.ts";
import { createYtDlp } from "./descargas/yt-dlp.ts";
import { computerName, createDispositivoId, osName } from "./dispositivo.ts";
import { createFileGuard, type FileGuard } from "./file-guard.ts";
import { pickFolder } from "./folder-picker.ts";
import { setDevDockIcon, windowIcon } from "./icon.ts";
import { connectivityUrls, createInternetCheck } from "./internet.ts";
import { registerIpcHandlers } from "./ipc.ts";
import { createAnimeReader } from "./jkanime/anime.ts";
import { createJkanimeBrowser, type JkanimeBrowser } from "./jkanime/browser.ts";
import { createEpisodioReader } from "./jkanime/episodio.ts";
import { notifyVerification } from "./jkanime/notification.ts";
import { createAnimeSearch } from "./jkanime/search.ts";
import { createUltimosAgregadosReader } from "./jkanime/ultimos-agregados.ts";
import { createJkanimeWindows, openJkanimeSession } from "./jkanime/windows.ts";
import { downloadPhoto } from "./photo.ts";
import type { Revision } from "./revision.ts";
import { createSession, type Session, type SignedInSession } from "./session.ts";
import { watchSession } from "./session-watch.ts";
import { createThemeSetting, windowBackground } from "./theme.ts";
import { createTokenStorage } from "./token-storage.ts";
import { createPerUsuario, createUsuarioServices } from "./usuario-services.ts";

const defaultApiUrl = import.meta.env.MAIN_VITE_API_URL ?? "http://localhost:8787";
// Una app instalada solo habla con la API que se fijó al compilar.
const apiUrl = (!app.isPackaged && process.env.RICE_ANIME_API_URL) || defaultApiUrl;
/** Los tests usan un jkanime falso: nunca se conectan al sitio. */
const jkanimeUrl = (!app.isPackaged && process.env.RICE_ANIME_JKANIME_URL) || defaultJkanimeUrl;
/** Los tests tampoco preguntan a sitios de verdad si hay internet. */
const onlineUrl = app.isPackaged ? undefined : process.env.RICE_ANIME_ONLINE_URL;
/** Sesión sembrada con `pnpm db:seed`, para entrar sin Google. Una app instalada la ignora. */
const devSessionToken = app.isPackaged ? undefined : process.env.RICE_ANIME_SESSION_TOKEN;
/**
 * Los tests abren la app sin cambiar qué programa atiende `rice-anime://` en el sistema, y le
 * entregan ellos mismos los enlaces.
 */
const skipProtocol = !app.isPackaged && process.env.RICE_ANIME_SKIP_PROTOCOL === "1";

/** Un archivo de la app en esta PC. */
const dataFile = (name: string) => join(app.getPath("userData"), name);

/** Ya se soltó el candado, o se intentó: la siguiente vez, la app se cierra. */
let isQuitting = false;
/** La ventana de la app. Las de jkanime son aparte. */
let mainWindow: BrowserWindow | null = null;

/** `stopDescargas` detiene la que está en curso. */
function createWindow(stopDescargas: () => void) {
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

  mainWindow = window;
  window.on("closed", () => {
    mainWindow = null;
    // En macOS la app sigue abierta sin su ventana, y lo que se está haciendo continúa.
    if (process.platform === "darwin") return;
    // Antes que sus ventanas: si las perdiera, contaría como un fallo.
    stopDescargas();
    // Las de jkanime, ocultas, impedirían que la app terminara.
    closeJkanimeWindows();
  });

  // La ventana solo muestra la app: no navega a otros sitios ni abre ventanas nuevas.
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());

  // La define `electron-vite dev`; en una compilación no existe.
  const devServerUrl = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL;
  if (devServerUrl) window.loadURL(devServerUrl);
  else window.loadFile(join(import.meta.dirname, "../renderer/index.html"));
}

/** Las cierra sin preguntarles: una página de jkanime podría negarse. */
function closeJkanimeWindows() {
  for (const window of BrowserWindow.getAllWindows()) if (window !== mainWindow) window.destroy();
}

/** Trae la app al frente. En macOS puede seguir abierta sin ventanas: entonces abre otra. */
function showWindow(openWindow: () => void) {
  if (!mainWindow) return openWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
}

/** Le avisa de algo a la ventana, si está abierta. */
const sendToWindow =
  <Name extends keyof DesktopEvents>(name: Name) =>
  (state: DesktopEvents[Name]): void =>
    mainWindow?.webContents.send(name, state);

const apiClient = createApiClient({ baseUrl: apiUrl, fetch });

interface DescargadorOptions {
  ajustes: Ajustes;
  guard: FileGuard;
  jkanime: JkanimeBrowser;
  jkanimeSession: Electron.Session;
}

/** Con qué se bajan los Episodios en esta PC, sea de quien sea la sesión. */
function createDescargador({ ajustes, guard, jkanime, jkanimeSession }: DescargadorOptions) {
  const herramientas = findHerramientas(join(import.meta.dirname, "../../tools"));
  if (!herramientas) {
    console.error("Faltan ffmpeg y yt-dlp: no se bajan listas HLS ni se comparan calidades");
  }
  const openRoot: OpenRoot = async () => {
    const carpeta = await ajustes.getCarpetaRaiz();
    if (!carpeta) return { ok: false, path: null, problem: "missing" };
    const opened = await guard.openRoot(carpeta.path);
    return opened.ok ? opened : { ...opened, path: carpeta.path };
  };
  const carpetas = createCarpetas(dataFile("carpetas.json"));
  const descargar = createDescargar({
    openRoot,
    carpetas,
    parciales: createParciales(dataFile("descargas-a-medias.json")),
    hasInternet: createInternetCheck({
      urls: onlineUrl ? [onlineUrl] : connectivityUrls,
      isConnected: () => onlineUrl !== undefined || net.isOnline(),
      fetch,
    }),
    passVerification: jkanime.waitVerification,
    readServidores: createEpisodioReader({ browser: jkanime, siteUrl: jkanimeUrl }),
    resolve: createResolvedor({
      players: createPlayers(jkanimeUrl, jkanimeSession),
      askYtDlp:
        herramientas &&
        createYtDlp({ ytDlp: herramientas.ytDlp, referer: new URL("/", jkanimeUrl).href }),
    }),
    measure: herramientas
      ? createMeasure({ fetch, ffprobe: herramientas.ffprobe })
      : async () => null,
    transports: {
      file: createFileTransport({ fetch }),
      ...(herramientas && { hls: createHlsTransport({ fetch, ffmpeg: herramientas.ffmpeg }) }),
    },
  });
  return { descargar, comprobar: createComprobar({ openRoot, carpetas }) };
}

interface OpenedApp {
  session: Session;
  showWindow(): void;
  /** La del Usuario con sesión, si hay. */
  getRevision(): Revision | undefined;
  stopDescargas(): void;
}

async function openApp(): Promise<OpenedApp> {
  setDevDockIcon();
  const themeSetting = createThemeSetting(dataFile("theme.json"), () => mainWindow);
  const sessionFile = createTokenStorage({
    file: dataFile("session.bin"),
    cipher: safeStorage,
    platform: process.platform,
  });
  const session = createSession({
    file: sessionFile,
    api: apiClient,
    openBrowser: (url) => shell.openExternal(url),
    canReceiveLinks: skipProtocol || canReceiveAppLinks(app.isPackaged, process.platform),
    dispositivo: {
      ...createDispositivoId(dataFile("dispositivo.json")),
      name: computerName(hostname()),
      os: osName(process.platform, process.getSystemVersion()),
    },
    onChange: (state) => {
      sendToWindow("onSessionChange")(state);
      delUsuario.sessionChanged(state);
    },
  });
  const jkanimeSession = openJkanimeSession();
  const jkanime = createJkanimeBrowser({
    ...createJkanimeWindows(jkanimeUrl, jkanimeSession),
    isAppFocused: () => BrowserWindow.getFocusedWindow() !== null,
    notifyVerification,
    onStateChange: (state) => {
      sendToWindow("onJkanimeStateChange")(state);
      delUsuario.current()?.revision.verificationChanged();
    },
  });
  const animeSearch = createAnimeSearch({ browser: jkanime, siteUrl: jkanimeUrl });
  const animeReader = createAnimeReader({ browser: jkanime, siteUrl: jkanimeUrl });
  const catalogo = createCatalogo({
    request: session.request,
    onEpisodiosSaved: (slug) => delUsuario.current()?.episodiosSaved(slug),
  });
  const animeDetail = createAnimeDetail({
    reader: animeReader,
    catalogo,
    onChange: sendToWindow("onAnimeDetailChange"),
  });
  const guard = createFileGuard({
    platform: process.platform,
    home: homedir(),
    env: process.env,
    createdFile: dataFile("archivos-creados.json"),
  });
  const ajustes = createAjustes({
    file: dataFile("carpeta-raiz.json"),
    guard,
    pickFolder: (current) => pickFolder(mainWindow, current),
    saveDownloads: session.setDownloads,
    onChange: (carpeta) => {
      sendToWindow("onCarpetaRaizChange")(carpeta);
      if (carpeta && !carpeta.problem) delUsuario.current()?.descargas.resume();
    },
  });
  const { descargar, comprobar } = createDescargador({ ajustes, guard, jkanime, jkanimeSession });
  /** Se pulsó una notificación, y la ventana todavía no abrió Descargas. */
  let isDescargasRequested = false;
  const openDescargas = () => {
    isDescargasRequested = true;
    showWindow(openWindow);
    sendToWindow("onDescargasRequested")(undefined);
  };
  const system = systemName(osName(process.platform, process.getSystemVersion()));
  const descargasNotifier = createDescargasNotifier(system, openDescargas);
  /** Un archivo con datos de un solo Usuario en un solo Dispositivo: uno nuevo empieza de cero. */
  const fileOf = (name: string, { usuario, dispositivo }: SignedInSession) =>
    dataFile(`${name}-${encodeURIComponent(usuario.id)}-${dispositivo.id}.json`);
  const delUsuario = createPerUsuario({
    request: session.request,
    create: (request, signedIn) =>
      createUsuarioServices({
        request,
        catalogo,
        seguimientos: {
          // Si no hay conexión, la app lo dice; si la hay, la lista se pone al día.
          onFailure: () => void session.refresh().catch(() => {}),
          onChange: sendToWindow("onSeguimientosChange"),
        },
        descargas: {
          descargar,
          comprobar,
          registroFile: fileOf("descargas", signedIn),
          colaFile: fileOf("cola", signedIn),
          ...descargasNotifier,
          onChange: sendToWindow("onDescargasChange"),
          onProgress: sendToWindow("onDescargaProgress"),
        },
        dispositivos: {
          checkSession: () => void session.refresh().catch(() => {}),
          onChange: sendToWindow("onDispositivosChange"),
        },
        ultimosAgregados: { onChange: sendToWindow("onUltimosAgregadosChange") },
        revision: {
          reader: animeReader,
          ultimosReader: createUltimosAgregadosReader({ browser: jkanime, siteUrl: jkanimeUrl }),
          needsVerification: () => jkanime.getState().needsVerification,
          onEpisodiosSaved: (slug) => {
            delUsuario.current()?.episodiosSaved(slug);
            animeDetail.refresh(slug);
          },
          onChange: sendToWindow("onRevisionChange"),
        },
      }),
  });
  const stopDescargas = () => delUsuario.current()?.descargas.stop();
  const openWindow = () => createWindow(stopDescargas);
  if (devSessionToken) await session.start(devSessionToken);

  const handlers: DesktopRequests = {
    getApiStatus: apiClient.getStatus,
    setTheme: themeSetting.setTheme,
    getSession: session.getState,
    retrySession: session.retry,
    signIn: session.signIn,
    cancelSignIn: session.cancelSignIn,
    signOut: async () => {
      // Sin la sesión ya no podría soltar el candado.
      await delUsuario.current()?.revision.stop();
      await session.signOut();
    },
    getPhoto: async () => {
      const state = await session.getState();
      const photoUrl = state.status === "signed-in" ? state.usuario.photoUrl : null;
      return photoUrl && downloadPhoto(photoUrl, fetch);
    },
    getTokenProtection: sessionFile.getProtection,
    searchAnimes: animeSearch.search,
    cancelSearch: async () => animeSearch.cancel(),
    openAnime: animeDetail.open,
    closeAnime: async () => animeDetail.close(),
    getSeguimientos: async () => delUsuario.current()?.seguimientos.getState() ?? noSeguimientos,
    getUltimosAgregados: async () =>
      delUsuario.current()?.ultimosAgregados.getState() ?? noUltimosAgregados,
    getDescargas: async () => delUsuario.current()?.descargas.getState() ?? noDescargas,
    sync: async () => {
      await session.refresh();
      await delUsuario.current()?.synced();
    },
    getDispositivos: async () => delUsuario.current()?.dispositivos.getState() ?? noDispositivos,
    renameDispositivo: async (id, name) =>
      (await delUsuario.current()?.dispositivos.rename(id, name)) ?? false,
    unlinkDispositivo: async (id) => (await delUsuario.current()?.dispositivos.unlink(id)) ?? false,
    checkAnimeDescargas: async (slug, title) =>
      delUsuario.current()?.descargas.checkAnime(slug, title),
    askDescarga: async (slug, number, kind) =>
      (await delUsuario.current()?.descargas.ask(slug, number, kind)) ?? false,
    cancelDescarga: async (slug, number) => delUsuario.current()?.descargas.cancel(slug, number),
    resumeDescargas: async () => delUsuario.current()?.descargas.resume(),
    takeDescargasRequest: async () => {
      const isRequested = isDescargasRequested;
      isDescargasRequested = false;
      return isRequested;
    },
    retryLoading: session.refresh,
    followAnime: async (...args) =>
      (await delUsuario.current()?.seguimientos.follow(...args)) ?? false,
    unfollowAnime: async (slug) =>
      (await delUsuario.current()?.seguimientos.unfollow(slug)) ?? false,
    getJkanimeState: async () => jkanime.getState(),
    openVerification: async () => jkanime.openVerification(),
    getRevision: async () => delUsuario.current()?.revision.getState() ?? null,
    getCarpetaRaiz: ajustes.getCarpetaRaiz,
    chooseCarpetaRaiz: ajustes.chooseCarpetaRaiz,
    setDownloads: ajustes.setDownloads,
  };
  registerIpcHandlers(handlers, (sender) => sender === mainWindow?.webContents);
  openWindow();
  app.on("browser-window-focus", watchSession(session));
  app.on("activate", () => {
    if (!mainWindow) openWindow();
  });
  return {
    session,
    showWindow: () => showWindow(openWindow),
    getRevision: () => delUsuario.current()?.revision,
    stopDescargas,
  };
}

/** Al salir detiene la Descarga en curso y cierra las ventanas de jkanime. A mitad de una Revisión, suelta antes el candado. */
function cleanUpOnQuit({ getRevision, stopDescargas }: OpenedApp) {
  app.on("before-quit", (event) => {
    stopDescargas();
    const revision = getRevision();
    if (!revision?.isRunning() || isQuitting) return closeJkanimeWindows();
    event.preventDefault();
    isQuitting = true;
    revision.stop().finally(() => app.quit());
  });
}

// Una sola instancia: el enlace que abre una segunda le llega a la primera.
if (app.requestSingleInstanceLock()) {
  if (!skipProtocol) registerAppProtocol(app, process.platform);
  const opened = app.whenReady().then(openApp);
  opened.then(cleanUpOnQuit);
  receiveAppLinks({
    app,
    argv: process.argv,
    onOpen: async (link) => {
      const { session, showWindow } = await opened;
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
