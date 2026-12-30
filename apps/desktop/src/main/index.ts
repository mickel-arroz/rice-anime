import { cpus, homedir, hostname } from "node:os";
import { dirname, join } from "node:path";
import {
  episodioNumber,
  episodioUrl,
  fichaRef,
  fichaUrl,
  porSitio,
  type Sitio,
  type SitioId,
  sitioOf,
  sitiosActivosFrom,
} from "@rice-anime/shared";
import { app, BrowserWindow, net, powerMonitor, safeStorage, shell } from "electron";
import { noAnimesNuevos } from "../shared/animes-nuevos.ts";
import { esperanVerificacionText, systemName } from "../shared/avisos-descargas.ts";
import { type FichaPorElegir, noDescargas } from "../shared/descargas.ts";
import { noDispositivos } from "../shared/dispositivos.ts";
import type { DesktopEvents, DesktopRequests, RequestedView } from "../shared/ipc.ts";
import { noSeguimientos } from "../shared/seguimientos.ts";
import { noDisponible } from "../shared/sitios.ts";
import { noUltimosAgregados } from "../shared/ultimos-agregados.ts";
import { noValidarTodos } from "../shared/validar.ts";
import { noVistos } from "../shared/vistos.ts";
import { createActualizaciones, installMode, type Updater } from "./actualizaciones.ts";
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
import {
  appImageFile,
  canWriteBeside,
  installAppImageLinks,
  linuxProgram,
  reopenAppImage,
} from "./appimage.ts";
import { createAutostart } from "./autostart.ts";
import { createAjusteDeAvisos } from "./avisos-animes-nuevos.ts";
import { createCandidatas } from "./candidatas.ts";
import { createCatalogo } from "./catalogo.ts";
import { createKeyAndQuit, ensureCipherKey, onlyCreatesKey } from "./clave-de-cifrado.ts";
import { createBuscarVideos } from "./descargas/buscar-videos.ts";
import { createMeasure } from "./descargas/calidad.ts";
import { createCarpetas } from "./descargas/carpetas.ts";
import { createComprobar } from "./descargas/comprobacion.ts";
import { createConexionesPorServidor } from "./descargas/conexiones.ts";
import { createDescargar } from "./descargas/descargar.ts";
import type { SitioDeDescargas } from "./descargas/episodio-en-sitios.ts";
import { findHerramientas, preparedDir } from "./descargas/herramientas.ts";
import { createDescargasNotifier } from "./descargas/notification.ts";
import { createParciales } from "./descargas/parciales.ts";
import { createPlayers } from "./descargas/reproductores.ts";
import { createResolvedor } from "./descargas/resolvedor.ts";
import { createFileTransport } from "./descargas/transporte.ts";
import { createHlsTransport } from "./descargas/transporte-hls.ts";
import { createYtDlp } from "./descargas/yt-dlp.ts";
import { computerName, createDispositivoId, osName } from "./dispositivo.ts";
import { createFileGuard } from "./file-guard.ts";
import { pickFolder } from "./folder-picker.ts";
import { setDevDockIcon } from "./icon.ts";
import { connectivityUrls, createInternetCheck } from "./internet.ts";
import { registerIpcHandlers } from "./ipc.ts";
import { createLifecycle } from "./lifecycle.ts";
import { createMainWindow } from "./main-window.ts";
import { notify } from "./notify.ts";
import { createAjusteDeOrden } from "./orden.ts";
import { createAjusteDePetalos } from "./petalos.ts";
import { downloadPhoto } from "./photo.ts";
import { createRegistroLocal } from "./registro-local.ts";
import { createReleasesFeed, releasePage } from "./releases.ts";
import { createSession, type Session, type SignedInSession } from "./session.ts";
import { watchSession } from "./session-watch.ts";
import { createActivos, type GetActivos, isLibreEn } from "./sitios/activos.ts";
import { adapters } from "./sitios/adapters.ts";
import { openSitio, type SitioAbierto } from "./sitios/open-sitio.ts";
import { createSitios, type Sitios } from "./sitios/sitios.ts";
import { createThemeSetting } from "./theme.ts";
import { createTokenStorage } from "./token-storage.ts";
import { createTray } from "./tray.ts";
import { createTraySupport } from "./tray-support.ts";
import { createPerUsuario, createUsuarioServices } from "./usuario-services.ts";

const defaultApiUrl = import.meta.env.MAIN_VITE_API_URL ?? "http://localhost:8787";
// Una app instalada solo habla con la API que se fijó al compilar.
const apiUrl = (!app.isPackaged && process.env.RICE_ANIME_API_URL) || defaultApiUrl;
/** Los tests usan un Sitio falso, en `RICE_ANIME_<SITIO>_URL`: nunca se conectan al de verdad. */
const connectionUrl = ({ id, url }: Sitio) =>
  (!app.isPackaged && process.env[`RICE_ANIME_${id.toUpperCase()}_URL`]) || url;
/** Los Sitios activos que trae la app. Los tests pueden usar otra lista; una app instalada la ignora. */
const activosDeLaApp = sitiosActivosFrom(
  app.isPackaged ? undefined : process.env.RICE_ANIME_SITIOS_ACTIVOS,
);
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

const hasInternet = createInternetCheck({
  urls: onlineUrl ? [onlineUrl] : connectivityUrls,
  isConnected: () => onlineUrl !== undefined || net.isOnline(),
  fetch,
});

interface DescargadorOptions {
  ajustes: Ajustes;
  sitios: Sitios;
  abiertos: Record<SitioId, SitioAbierto>;
  getActivos: GetActivos;
}

/** Con qué se bajan los Episodios en esta PC, sea de quien sea la sesión. */
function createDescargador({ ajustes, sitios, abiertos, getActivos }: DescargadorOptions) {
  const herramientas = findHerramientas(
    // Instalada, la app solo trae los de su sistema.
    app.isPackaged
      ? join(process.resourcesPath, "tools")
      : preparedDir(join(import.meta.dirname, "../../tools")),
  );
  if (!herramientas) {
    console.error("Faltan ffmpeg y yt-dlp: no se bajan listas HLS ni se comparan calidades");
  }
  const openRoot = ajustes.openCarpetaRaiz;
  const carpetas = createCarpetas(dataFile("carpetas.json"));
  const deDescargas = (id: SitioId): SitioDeDescargas => {
    const abierto = abiertos[id];
    const referer = new URL("/", abierto.siteUrl).href;
    return {
      readServidores: sitios.readServidores,
      isDown: () => sitios.isDown(id),
      confirmDown: () => sitios.confirmDown(id),
      passVerification: abierto.browser.waitVerification,
      resolve: createResolvedor({
        players: createPlayers(abierto),
        askYtDlp: herramientas && createYtDlp({ ytDlp: herramientas.ytDlp, referer }),
      }),
    };
  };
  const descargar = createDescargar({
    openRoot,
    carpetas,
    parciales: createParciales(dataFile("descargas-a-medias.json")),
    hasInternet,
    sitios: porSitio(deDescargas),
    getActivos,
    measure: herramientas
      ? createMeasure({ fetch, ffprobe: herramientas.ffprobe })
      : async () => null,
    conexionesDe: createConexionesPorServidor(),
    transports: {
      file: createFileTransport({ fetch }),
      ...(herramientas && { hls: createHlsTransport({ fetch, ffmpeg: herramientas.ffmpeg }) }),
    },
  });
  return {
    descargar,
    comprobar: createComprobar({ openRoot, carpetas }),
    buscarVideos: createBuscarVideos({ openRoot, carpetas }),
    shareCarpeta: carpetas.share,
    releaseCarpeta: carpetas.release,
    adoptCarpeta: carpetas.adopt,
  };
}

/** Cómo se actualiza esta copia. Solo la instalada busca versiones nuevas. */
function createUpdater(): Updater | null {
  const { platform, execPath, env } = process;
  const appImage = platform === "linux" ? appImageFile({ execPath, env }) : null;
  const install = installMode({
    platform,
    isPackaged: app.isPackaged,
    appImage,
    canWrite: canWriteBeside,
  });
  if (install === null) return null;
  if (install === "automatic") {
    return createSelfUpdater({ appImage, program: linuxProgram({ execPath, env }) });
  }
  // La red de Chromium, como electron-updater: usa el proxy del sistema.
  const check = createReleasesFeed({
    version: app.getVersion(),
    fetch: (url, init) => net.fetch(url, init),
  });
  return { install, check };
}

interface OpenedApp {
  session: Session;
  showWindow(): void;
}

/** La abre en el navegador del Usuario. */
function openPage(url: string) {
  shell.openExternal(url).catch((error: unknown) => {
    console.error("No se pudo abrir la página en el navegador:", error);
  });
}

async function openApp(): Promise<OpenedApp> {
  setDevDockIcon();
  const mainWindow = createMainWindow({
    onClose: (event) => lifecycle.windowClosing(event),
    onSessionEnd: (event) => lifecycle.shuttingDown(event),
    onShownChange: (isShown) => sendToWindow("onWindowShownChange")(isShown),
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
  const registroLocal = createRegistroLocal({
    folder: app.getPath("userData"),
    version: app.getVersion(),
    cores: cpus().length,
    getMetrics: () => app.getAppMetrics(),
    hasInternet,
  });
  const activos = createActivos({
    file: dataFile("sitios-activos.json"),
    deLaApp: activosDeLaApp,
    onChange: () => {
      sendToWindow("onSitiosActivosChange")(getActivos());
      sitios.activosChanged();
      delUsuario.current()?.activosChanged();
      lifecycle.activityChanged();
    },
  });
  const getActivos = activos.get;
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
    cortes: registroLocal.cortes,
    onSitiosActivos: activos.learn,
    onChange: (state) => {
      sendToWindow("onSessionChange")(state);
      delUsuario.sessionChanged(state);
    },
  });
  const open = (id: SitioId) =>
    openSitio({
      adapter: adapters[id],
      siteUrl: connectionUrl(sitioOf(id)),
      isLibre: () => isLibreEn(getActivos(), id),
      isUsed: () => getActivos().some((sitio) => sitio.id === id),
      getEsperan: () => {
        const descargas = delUsuario.current()?.descargas.getState();
        return descargas ? esperanVerificacionText(descargas, id) : null;
      },
      onStateChange: () => sitios.verificationChanged(id),
    });
  const abiertos: Record<SitioId, SitioAbierto> = porSitio(open);
  const sitios = createSitios(abiertos, {
    hasInternet,
    getActivos,
    onChange: () => {
      sendToWindow("onSitiosStateChange")(sitios.getState());
      delUsuario.current()?.revision.sitiosChanged();
      delUsuario.current()?.emparejador.sitiosChanged();
      const disponibles = getActivos().flatMap(({ id }) => (sitios.isDown(id) ? [] : [id]));
      delUsuario.current()?.descargas.sitiosChanged(disponibles);
      lifecycle.activityChanged();
    },
  });
  const catalogo = createCatalogo({
    request: session.request,
    onEpisodiosSaved: (ficha) => delUsuario.current()?.episodiosSaved(ficha),
  });
  const animeDetail = createAnimeDetail({
    reader: sitios,
    catalogo,
    onChange: sendToWindow("onAnimeDetailChange"),
  });
  const candidatas = createCandidatas({ sitios, catalogo });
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
      if (carpeta && !carpeta.problem) delUsuario.current()?.descargas.retryWaiting();
    },
    onAvailable: () => delUsuario.current()?.descargas.resume(),
    onChosen: () => delUsuario.current()?.validador.folderChosen(),
  });
  const descargador = createDescargador({ ajustes, sitios, abiertos, getActivos });
  const ajusteDeAvisos = createAjusteDeAvisos({
    file: dataFile("avisos.json"),
    // Se da por visto lo que ya haya, no lo que salga después.
    onEnabled: () => void delUsuario.current()?.animesNuevos.reload(),
  });
  const ajusteDeOrden = createAjusteDeOrden(dataFile("orden.json"));
  const ajusteDePetalos = createAjusteDePetalos(dataFile("petalos.json"));
  /** La vista de la notificación que se pulsó, hasta que la ventana la abra. */
  let requestedView: RequestedView | null = null;
  const openView = (view: RequestedView) => () => {
    requestedView = view;
    lifecycle.showWindow();
    sendToWindow("onViewRequested")(undefined);
  };
  /** El Anime de la notificación que se pulsó, hasta que la ventana abra la elección de su Ficha. */
  let elegirRequest: FichaPorElegir | null = null;
  const system = systemName(osName(process.platform, process.getSystemVersion()));
  const descargasNotifier = createDescargasNotifier({
    system,
    onClick: openView("descargas"),
    onChoose: ({ sitio, slug, title, cause }) => {
      elegirRequest = { sitio, slug, title, en: cause.sitio };
      lifecycle.showWindow();
      sendToWindow("onElegirRequested")(undefined);
    },
  });
  /** Un archivo con datos de un solo Usuario en un solo Dispositivo: uno nuevo empieza de cero. */
  const fileOf = (name: string, { usuario, dispositivo }: SignedInSession) =>
    dataFile(`${name}-${encodeURIComponent(usuario.id)}-${dispositivo.id}.json`);
  /** Algo no se pudo guardar. Si no hay conexión, la app lo dice; si la hay, sus listas se ponen al día. */
  const checkSession = () => void session.refreshNow().catch(() => {});
  const delUsuario = createPerUsuario({
    request: session.request,
    create: (request, signedIn) =>
      createUsuarioServices({
        request,
        catalogo,
        seguimientos: {
          onFailure: checkSession,
          onChange: sendToWindow("onSeguimientosChange"),
        },
        vistos: { onFailure: checkSession, onChange: sendToWindow("onVistosChange") },
        descargas: {
          ...descargador,
          registroFile: fileOf("descargas", signedIn),
          colaFile: fileOf("cola", signedIn),
          pausaFile: fileOf("pausa", signedIn),
          ...descargasNotifier,
          onChange: (state) => {
            sendToWindow("onDescargasChange")(state);
            lifecycle.activityChanged();
          },
          onProgress: sendToWindow("onDescargaProgress"),
        },
        dispositivos: {
          checkSession,
          onChange: sendToWindow("onDispositivosChange"),
        },
        ultimosAgregados: { onChange: sendToWindow("onUltimosAgregadosChange") },
        animesNuevos: {
          avisos: {
            file: fileOf("animes-nuevos", signedIn),
            ajuste: ajusteDeAvisos,
            isInFront: mainWindow.isInFront,
            notify: (title, body) => notify(title, body, openView("viendo")),
          },
          onFailure: checkSession,
          onChange: sendToWindow("onAnimesNuevosChange"),
        },
        revision: {
          sitios,
          getActivos,
          hasInternet,
          onEpisodiosSaved: (ficha) => {
            delUsuario.current()?.episodiosSaved(ficha);
            animeDetail.refresh(ficha);
          },
          onChange: sendToWindow("onRevisionChange"),
        },
        emparejador: {
          reader: sitios,
          getActivos,
          whyUnavailable: (id) => noDisponible(sitios.getState()[id]),
          file: fileOf("paso", signedIn),
          onChange: sendToWindow("onPasoChange"),
        },
        validador: {
          openRoot: ajustes.openCarpetaRaiz,
          onChange: sendToWindow("onValidarTodosChange"),
        },
      }),
  });
  const sessionWatch = watchSession({
    refresh: session.refreshNow,
    needsRetry: session.needsRetry,
  });
  const sync = async () => {
    await session.refresh();
    await delUsuario.current()?.synced();
  };
  const actualizaciones = createActualizaciones({
    version: app.getVersion(),
    updater: createUpdater(),
    file: dataFile("actualizaciones.json"),
    isInFront: mainWindow.isInFront,
    notify,
    showWindow: () => lifecycle.showWindow(),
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
      sitioToVerify: sitios.getToVerify()?.name ?? null,
      current: delUsuario.current()?.descargas.getState().current ?? null,
    }),
    sync,
    stop: async () => {
      sessionWatch.stop();
      session.stop();
      actualizaciones.stop();
      await Promise.all([registroLocal.stop(), delUsuario.current()?.stop()]);
    },
    // Aparte: `app.quit()` no funciona dentro del mismo evento que lo acaba de impedir.
    exit: ({ reopen, install }) =>
      setImmediate(async () => {
        // Sin preguntarles: una página de un Sitio podría negarse.
        for (const window of BrowserWindow.getAllWindows())
          if (window !== mainWindow.get()) window.destroy();
        const { execPath, env, argv } = process;
        let program = reopen ? linuxProgram({ execPath, env }) : null;
        if (install) program = await actualizaciones.installReady();
        if (program) {
          const args = reopenArgs(argv);
          if (appImageFile({ execPath, env })) reopenAppImage(program, args);
          else app.relaunch({ execPath: program, args });
        }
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
    isWindowShown: async () => mainWindow.isShown(),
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
    searchAnimes: async (sitio, text, options) => sitios.search(sitio, text, options),
    cancelSearch: async () => sitios.cancelSearch(),
    openAnime: animeDetail.open,
    closeAnime: async () => animeDetail.close(),
    getSeguimientos: async () => delUsuario.current()?.seguimientos.getState() ?? noSeguimientos,
    getUltimosAgregados: async () =>
      delUsuario.current()?.ultimosAgregados.getState() ?? noUltimosAgregados,
    getAnimesNuevos: async () => delUsuario.current()?.animesNuevos.getState() ?? noAnimesNuevos,
    setDescartado: async (...args) =>
      (await delUsuario.current()?.animesNuevos.setDescartado(...args)) ?? false,
    getDescargas: async () => delUsuario.current()?.descargas.getState() ?? noDescargas,
    sync,
    getDispositivos: async () => delUsuario.current()?.dispositivos.getState() ?? noDispositivos,
    renameDispositivo: async (id, name) =>
      (await delUsuario.current()?.dispositivos.rename(id, name)) ?? false,
    unlinkDispositivo: async (id) => (await delUsuario.current()?.dispositivos.unlink(id)) ?? false,
    checkAnimeDescargas: async (ficha, title) =>
      // Aunque no haya ningún video suyo que comprobar: así se nota si la Carpeta raíz volvió, o ya no está.
      delUsuario
        .current()
        ?.descargas.checkAnime(ficha, title, { opened: ajustes.openCarpetaRaiz() }),
    askDescarga: async (episodio, kind) =>
      (await delUsuario.current()?.descargas.ask(episodio, kind)) ?? false,
    askSueltos: async (ficha, numbers) =>
      (await delUsuario.current()?.descargas.askSueltos(ficha, numbers)) ?? false,
    askFaltan: async (ficha) => (await delUsuario.current()?.descargas.askFaltan(ficha)) ?? false,
    validarAnime: async (...args) =>
      (await delUsuario.current()?.validador.validar(...args)) ?? { status: "failed" },
    getValidarTodos: async () => delUsuario.current()?.validador.getState() ?? noValidarTodos,
    validarTodos: async () => delUsuario.current()?.validador.validarTodos(),
    getAnimeEnDispositivos: async (ficha) =>
      (await delUsuario.current()?.enDispositivos.get(ficha)) ?? null,
    cancelDescarga: async (episodio) => delUsuario.current()?.descargas.cancel(episodio),
    setPausaDeTodo: async (isPaused) =>
      delUsuario.current()?.descargas.setPausaDeTodo(isPaused === true),
    setPausa: async (episodio, isPaused) =>
      delUsuario.current()?.descargas.setPausa(episodio, isPaused === true),
    downloadNow: async (episodio) => delUsuario.current()?.descargas.downloadNow(episodio),
    resumeDescargas: async () => delUsuario.current()?.descargas.resume(),
    takeElegirRequest: async () => {
      const request = elegirRequest;
      elegirRequest = null;
      return request;
    },
    takeViewRequest: async () => {
      const view = requestedView;
      requestedView = null;
      return view;
    },
    retryLoading: session.refresh,
    followAnime: async (...args) =>
      (await delUsuario.current()?.seguimientos.follow(...args)) ?? false,
    unfollowAnime: async (ficha) =>
      (await delUsuario.current()?.seguimientos.unfollow(ficha)) ?? false,
    getVistos: async () => delUsuario.current()?.vistos.getState() ?? noVistos,
    getTandaDeVistos: async (query) =>
      (await delUsuario.current()?.vistos.tanda(query)) ?? { status: "failed" },
    markVisto: async (...args) => (await delUsuario.current()?.vistos.mark(...args)) ?? false,
    rateVisto: async (...args) => (await delUsuario.current()?.vistos.rate(...args)) ?? false,
    finishVisto: async (...args) => (await delUsuario.current()?.vistos.finish(...args)) ?? false,
    removeVisto: async (...args) => (await delUsuario.current()?.vistos.remove(...args)) ?? false,
    getFichasDeAnime: async (ficha) =>
      (await delUsuario.current()?.fichasDeAnime.get(ficha)) ?? null,
    chooseFicha: async (...args) =>
      (await delUsuario.current()?.fichasDeAnime.choose(...args)) ?? null,
    searchCandidatas: candidatas.search,
    readCandidata: candidatas.read,
    cancelCandidatas: async () => candidatas.cancel(),
    redownloadQuitadas: async (...args) =>
      (await delUsuario.current()?.descargas.redownloadQuitadas(...args)) ?? false,
    keepQuitadas: async (ficha) => delUsuario.current()?.descargas.keepQuitadas(ficha),
    getSitiosState: async () => sitios.getState(),
    getSitiosActivos: async () => getActivos(),
    openVerification: async (sitio) => sitios.openVerification(sitio),
    getRevision: async () => delUsuario.current()?.revision.getState() ?? null,
    getPaso: async () => delUsuario.current()?.emparejador.getState() ?? null,
    dismissPaso: async () => delUsuario.current()?.emparejador.dismiss(),
    reviseNow: async () => (await delUsuario.current()?.revision.reviseNow()) ?? false,
    getCarpetaRaiz: ajustes.getCarpetaRaiz,
    getCarpetaRaizPath: async () => ajustes.getPath(),
    chooseCarpetaRaiz: ajustes.chooseCarpetaRaiz,
    openCarpetaRaiz: async () => {
      const carpeta = await ajustes.getCarpetaRaiz();
      if (!carpeta || carpeta.problem) return false;
      // Si falla, devuelve por qué.
      return (await shell.openPath(carpeta.path)) === "";
    },
    setDownloads: ajustes.setDownloads,
    getBandeja: lifecycle.getBandeja,
    dismissBandejaNotice: lifecycle.dismissBandejaNotice,
    getAutostart: autostart.isEnabled,
    setAutostart: autostart.setEnabled,
    getAvisosDeAnimesNuevos: async () => ajusteDeAvisos.isEnabled(),
    setAvisosDeAnimesNuevos: async (enabled) => ajusteDeAvisos.setEnabled(enabled),
    getOrden: async () => ajusteDeOrden.seguimientos.get(),
    setOrden: async (orden) => ajusteDeOrden.seguimientos.set(orden),
    getOrdenDeVistos: async () => ajusteDeOrden.vistos.get(),
    setOrdenDeVistos: async (orden) => ajusteDeOrden.vistos.set(orden),
    getPetalos: async () => ajusteDePetalos.get(),
    setPetalos: async (petalos) => ajusteDePetalos.set(petalos),
    getActualizaciones: async () => actualizaciones.getState(),
    checkActualizaciones: actualizaciones.check,
    restartToUpdate: async () => actualizaciones.restart(),
    openReleasePage: async () => openPage(releasePage),
    // La dirección sale siempre de la de un Sitio: la ventana no la elige.
    openEnSitio: async (ficha, number) => {
      const ref = fichaRef.parse(ficha);
      openPage(number === null ? fichaUrl(ref) : episodioUrl(ref, episodioNumber.parse(number)));
    },
    // Lo mismo: la ventana dice qué Episodio, no qué archivo.
    showVideo: async (episodio) => {
      const path = delUsuario.current()?.descargas.pathOf(episodio);
      if (!path) return;
      if (await guard.isThere(path)) shell.showItemInFolder(path);
      else await shell.openPath(dirname(path));
    },
  };
  registerIpcHandlers(handlers, (sender) => sender === mainWindow.get()?.webContents);
  // Salir, Cmd+Q, el Dock y, en Linux, el fin de la sesión del escritorio.
  app.on("before-quit", lifecycle.quitting);
  // Los tipos de Electron olvidan que el evento se puede impedir, para retrasar el apagado de macOS
  // y Linux hasta que la app salga.
  powerMonitor.on("shutdown", lifecycle.shuttingDown as () => void);
  app.on("browser-window-focus", (_event, window) => {
    sessionWatch.windowFocused();
    // La de la verificación de un Sitio no los muestra.
    if (window === mainWindow.get()) delUsuario.current()?.animesNuevos.windowFocused();
  });
  app.on("activate", lifecycle.activated);
  // Sin esperar a que cargue la ventana, que la pide después: así la lista sale antes.
  void session.getState().catch(() => {});
  await lifecycle.start({ isHidden: autostart.isHiddenStart() });
  actualizaciones.start();
  registroLocal.start();
  return { session, showWindow: lifecycle.showWindow };
}

// El mismo que el instalador pone en los accesos: sin él, Windows no reconoce como suyas las
// notificaciones ni agrupa la ventana con su acceso.
if (app.isPackaged && process.platform === "win32") app.setAppUserModelId(appId);

if (onlyCreatesKey(process.argv)) {
  void createKeyAndQuit(app, safeStorage);
  // Una sola instancia: el enlace que abre una segunda le llega a la primera.
} else if (app.requestSingleInstanceLock()) {
  ensureCipherKey({
    userData: app.getPath("userData"),
    // Sin empaquetar, Electron necesita que le digan qué app abrir.
    args: app.isPackaged ? [] : [app.getAppPath()],
  });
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
