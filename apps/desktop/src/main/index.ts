import { homedir, hostname } from "node:os";
import { dirname, join } from "node:path";
import { jkanimeUrl as defaultJkanimeUrl } from "@rice-anime/shared";
import { app, BrowserWindow, net, powerMonitor, safeStorage, shell } from "electron";
import { systemName } from "../shared/avisos-descargas.ts";
import { noDescargas } from "../shared/descargas.ts";
import { noDispositivos } from "../shared/dispositivos.ts";
import type { DesktopEvents, DesktopRequests } from "../shared/ipc.ts";
import { noSeguimientos } from "../shared/seguimientos.ts";
import { noUltimosAgregados } from "../shared/ultimos-agregados.ts";
import { createActualizaciones, installMode } from "./actualizaciones.ts";
import { createSelfUpdater } from "./actualizador.ts";
import { type Ajustes, createAjustes } from "./ajustes.ts";
import { createAnimeDetail } from "./anime-detail.ts";
import { createApiClient } from "./api-client.ts";
import { appId } from "./app-id.ts";
import {
  canReceiveAppLinks,
  receiveAppLinks,
  registerAppProtocol,
  reopenArgs,
} from "./app-links.ts";
import { appImageFile, canWriteBeside, installAppImageLinks, linuxProgram } from "./appimage.ts";
import { createAutostart } from "./autostart.ts";
import { createCatalogo } from "./catalogo.ts";
import { createMeasure } from "./descargas/calidad.ts";
import { createCarpetas } from "./descargas/carpetas.ts";
import { createComprobar } from "./descargas/comprobacion.ts";
import { createDescargar, type OpenRoot } from "./descargas/descargar.ts";
import { findHerramientas, preparedDir } from "./descargas/herramientas.ts";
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
import { setDevDockIcon } from "./icon.ts";
import { connectivityUrls, createInternetCheck } from "./internet.ts";
import { registerIpcHandlers } from "./ipc.ts";
import { createAnimeReader } from "./jkanime/anime.ts";
import { createJkanimeBrowser, type JkanimeBrowser } from "./jkanime/browser.ts";
import { createEpisodioReader } from "./jkanime/episodio.ts";
import { notifyVerification } from "./jkanime/notification.ts";
import { createAnimeSearch } from "./jkanime/search.ts";
import { createUltimosAgregadosReader } from "./jkanime/ultimos-agregados.ts";
import { createJkanimeWindows, openJkanimeSession } from "./jkanime/windows.ts";
import { createLifecycle } from "./lifecycle.ts";
import { createMainWindow } from "./main-window.ts";
import { notify } from "./notify.ts";
import { downloadPhoto } from "./photo.ts";
import { createReleasesFeed, releasePage } from "./releases.ts";
import { createSession, type Session, type SignedInSession } from "./session.ts";
import { watchSession } from "./session-watch.ts";
import { createThemeSetting } from "./theme.ts";
import { createTokenStorage } from "./token-storage.ts";
import { createTray } from "./tray.ts";
import { createTraySupport } from "./tray-support.ts";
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
 * entregan ellos mismos los enlaces. También vale empaquetada, para probarla sin tocar el sistema.
 */
const skipProtocol = process.env.RICE_ANIME_SKIP_PROTOCOL === "1";

/** Los tests deciden si hay bandeja, para probar también un escritorio sin ella. */
const testTray = app.isPackaged ? undefined : process.env.RICE_ANIME_TRAY;

/** Un archivo de la app en esta PC. */
const dataFile = (name: string) => join(app.getPath("userData"), name);

const apiClient = createApiClient({ baseUrl: apiUrl, fetch });

interface DescargadorOptions {
  ajustes: Ajustes;
  guard: FileGuard;
  jkanime: JkanimeBrowser;
  jkanimeSession: Electron.Session;
}

/** Con qué se bajan los Episodios en esta PC, sea de quien sea la sesión. */
function createDescargador({ ajustes, guard, jkanime, jkanimeSession }: DescargadorOptions) {
  const herramientas = findHerramientas(
    // Instalada, la app solo trae los de su sistema.
    app.isPackaged
      ? join(process.resourcesPath, "tools")
      : preparedDir(join(import.meta.dirname, "../../tools")),
  );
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

/** Cómo se actualiza esta copia. Solo la instalada busca versiones nuevas. */
function createUpdater() {
  const { platform, execPath, env } = process;
  const appImage = platform === "linux" ? appImageFile({ execPath, env }) : null;
  const install = installMode({
    platform,
    isPackaged: app.isPackaged,
    appImage,
    canWrite: canWriteBeside,
  });
  if (install === null) return { updater: null };
  if (install === "automatic") {
    const updater = createSelfUpdater({ appImage, program: linuxProgram({ execPath, env }) });
    return { updater, installReady: updater.installReady };
  }
  // La red de Chromium, como electron-updater: usa el proxy del sistema.
  const check = createReleasesFeed({
    version: app.getVersion(),
    fetch: (url, init) => net.fetch(url, init),
  });
  return { updater: { install, check } };
}

interface OpenedApp {
  session: Session;
  showWindow(): void;
}

async function openApp(): Promise<OpenedApp> {
  setDevDockIcon();
  const mainWindow = createMainWindow({
    onClose: (event) => lifecycle.windowClosing(event),
    onSessionEnd: (event) => lifecycle.shuttingDown(event),
  });
  /** Le avisa de algo a la ventana, si está abierta. */
  const sendToWindow =
    <Name extends keyof DesktopEvents>(name: Name) =>
    (state: DesktopEvents[Name]): void =>
      mainWindow.get()?.webContents.send(name, state);
  const themeSetting = createThemeSetting(dataFile("theme.json"), mainWindow.get);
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
      lifecycle.activityChanged();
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
    appFolders: [app.getPath("userData"), dirname(process.execPath)],
  });
  const ajustes = createAjustes({
    file: dataFile("carpeta-raiz.json"),
    guard,
    pickFolder: (current) => pickFolder(mainWindow.get(), current),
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
    lifecycle.showWindow();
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
          onChange: (state) => {
            sendToWindow("onDescargasChange")(state);
            lifecycle.activityChanged();
          },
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
  const sessionWatch = watchSession(session);
  const sync = async () => {
    await session.refresh();
    await delUsuario.current()?.synced();
  };
  const { updater, installReady } = createUpdater();
  const actualizaciones = createActualizaciones({
    version: app.getVersion(),
    updater,
    file: dataFile("actualizaciones.json"),
    isInFront: () => BrowserWindow.getFocusedWindow() !== null,
    notify,
    showWindow: () => lifecycle.showWindow(),
    openPage: () => {
      shell.openExternal(releasePage).catch((error: unknown) => {
        console.error("No se pudo abrir la página de descarga:", error);
      });
    },
    restart: () => lifecycle.quitAndInstall(),
    onChange: sendToWindow("onActualizacionesChange"),
  });
  const lifecycle = createLifecycle({
    window: mainWindow,
    tray: {
      ...createTray(),
      isSupported: testTray
        ? async () => testTray === "supported"
        : createTraySupport(process.platform),
    },
    file: dataFile("bandeja.json"),
    system,
    notify,
    getActivity: () => ({
      needsVerification: jkanime.getState().needsVerification,
      current: delUsuario.current()?.descargas.getState().current ?? null,
    }),
    sync,
    stop: async () => {
      sessionWatch.stop();
      actualizaciones.stop();
      await delUsuario.current()?.stop();
    },
    // Aparte: `app.quit()` no funciona dentro del mismo evento que lo acaba de impedir.
    exit: ({ reopen, install }) =>
      setImmediate(async () => {
        // Sin preguntarles: una página de jkanime podría negarse.
        for (const window of BrowserWindow.getAllWindows())
          if (window !== mainWindow.get()) window.destroy();
        const { execPath, env, argv } = process;
        let program = reopen ? linuxProgram({ execPath, env }) : null;
        if (install && installReady) program = await installReady();
        if (program) app.relaunch({ execPath: program, args: reopenArgs(argv) });
        app.quit();
      }),
  });
  const autostart = createAutostart({
    platform: process.platform,
    isPackaged: app.isPackaged,
    execPath: process.execPath,
    appPath: app.getAppPath(),
    argv: process.argv,
    env: process.env,
    home: homedir(),
    file: dataFile("inicio.json"),
    loginItems: app,
  });
  await autostart.repair();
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
    sync,
    getDispositivos: async () => delUsuario.current()?.dispositivos.getState() ?? noDispositivos,
    renameDispositivo: async (id, name) =>
      (await delUsuario.current()?.dispositivos.rename(id, name)) ?? false,
    unlinkDispositivo: async (id) => (await delUsuario.current()?.dispositivos.unlink(id)) ?? false,
    checkAnimeDescargas: async (slug, title) =>
      delUsuario.current()?.descargas.checkAnime(slug, title),
    askDescarga: async (slug, number, kind) =>
      (await delUsuario.current()?.descargas.ask(slug, number, kind)) ?? false,
    askFaltan: async (slug) => (await delUsuario.current()?.descargas.askFaltan(slug)) ?? false,
    getAnimeEnDispositivos: async (slug) =>
      (await delUsuario.current()?.enDispositivos.get(slug)) ?? null,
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
    getBandeja: lifecycle.getBandeja,
    dismissBandejaNotice: lifecycle.dismissBandejaNotice,
    getAutostart: autostart.isEnabled,
    setAutostart: autostart.setEnabled,
    getActualizaciones: async () => actualizaciones.getState(),
    checkActualizaciones: actualizaciones.check,
    restartToUpdate: async () => actualizaciones.restart(),
    openReleasePage: async () => actualizaciones.openPage(),
  };
  registerIpcHandlers(handlers, (sender) => sender === mainWindow.get()?.webContents);
  // Salir, Cmd+Q, el Dock y, en Linux, el fin de la sesión del escritorio.
  app.on("before-quit", lifecycle.quitting);
  // Los tipos de Electron olvidan que el evento se puede impedir, para retrasar el apagado de macOS
  // y Linux hasta que la app salga.
  powerMonitor.on("shutdown", lifecycle.shuttingDown as () => void);
  app.on("browser-window-focus", sessionWatch.windowFocused);
  app.on("activate", lifecycle.activated);
  await lifecycle.start({ isHidden: autostart.isHiddenStart() });
  actualizaciones.start();
  return { session, showWindow: lifecycle.showWindow };
}

// El mismo que el instalador pone en los accesos: sin él, Windows no reconoce como suyas las
// notificaciones ni agrupa la ventana con su acceso.
if (app.isPackaged && process.platform === "win32") app.setAppUserModelId(appId);

// Una sola instancia: el enlace que abre una segunda le llega a la primera.
if (app.requestSingleInstanceLock()) {
  if (!skipProtocol) {
    const { execPath, env } = process;
    const desktopName = installAppImageLinks({ execPath, env, home: homedir() });
    // Con ese nombre asocia Electron los enlaces, y reconoce el escritorio la ventana.
    if (desktopName) app.setDesktopName(desktopName);
    registerAppProtocol(app, process.platform);
  }
  const opened = app.whenReady().then(openApp);
  receiveAppLinks({
    app,
    argv: process.argv,
    onOpen: async (link) => {
      const { session, showWindow } = await opened;
      showWindow();
      if (link) await session.receiveLink(link);
    },
  });
  // Con alguien escuchando, quedarse sin ventanas no cierra la app: sigue en la bandeja.
  app.on("window-all-closed", () => {});
} else {
  app.quit();
}
