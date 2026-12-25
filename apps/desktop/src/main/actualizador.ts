import { existsSync } from "node:fs";
import electronUpdater, { type AppUpdater, type UpdateCheckResult } from "electron-updater";
import type { UpdateProgress, Updater } from "./actualizaciones.ts";
import { canReplaceAppImage } from "./appimage.ts";

// Es CommonJS: solo tiene la exportación por defecto.
const { AppImageUpdater, NsisUpdater } = electronUpdater;

type SelfUpdater = Extract<Updater, { install: "automatic" }> & {
  /**
   * Instala la que ya bajó. Con todo detenido y justo antes de cerrar la app. Devuelve el programa que
   * hay que volver a abrir, o `null` si lo abre el instalador.
   */
  installReady(): Promise<string | null>;
};

/** Lo que se usa de electron-updater. */
type ElectronUpdater = Pick<AppUpdater, "checkForUpdates" | "downloadUpdate" | "on" | "off"> & {
  install(isSilent: boolean, isForceRunAfter: boolean): boolean;
};

/** Con lo que se cancela una descarga. */
type Token = UpdateCheckResult["cancellationToken"];

interface SelfUpdaterOptions {
  /** El archivo de la AppImage que se ejecuta; si no, es la app instalada en Windows. */
  appImage: string | null;
  /** El programa de esta copia, para volver a abrirla si no se puede instalar. */
  program: string;
  /** Los tests ponen el suyo. */
  create?: () => ElectronUpdater;
}

/**
 * La clase se elige aquí: electron-updater la elegiría por un archivo de los recursos que el `.deb` y
 * la AppImage comparten al empaquetarse.
 */
function createElectronUpdater(isAppImage: boolean): ElectronUpdater {
  const updater = isAppImage ? new AppImageUpdater() : new NsisUpdater();
  updater.logger = null;
  // Decide `actualizaciones.ts`.
  updater.autoDownload = false;
  // Instalar al salir no lo ha pedido nadie. Además, correría a la vez que un apagado, que lo cortaría,
  // o que la app que se vuelve a abrir (`reopen`).
  updater.autoInstallOnAppQuit = false;
  updater.allowPrerelease = false;
  updater.disableWebInstaller = true;
  return updater;
}

/** electron-updater, para las copias que se actualizan solas. */
export function createSelfUpdater({
  appImage,
  program,
  create = () => createElectronUpdater(appImage !== null),
}: SelfUpdaterOptions): SelfUpdater {
  /** Lo que encontró la última búsqueda, y cómo dejar de bajarlo. */
  let found: { updater: ElectronUpdater; token: Token } | undefined;
  /** La que se bajó, y quién lo hizo, que es quien la puede instalar. */
  let ready: { updater: ElectronUpdater; file: string } | undefined;

  return {
    install: "automatic",

    async check(signal) {
      // Uno nuevo cada vez: si una petición se queda colgada, el mismo seguiría esperándola siempre.
      const updater = create();
      try {
        const result = await updater.checkForUpdates();
        // Si ya no se la esperaba, no puede quitarle el sitio a lo que encontró otra.
        signal.throwIfAborted();
        if (!result?.isUpdateAvailable) return null;
        found = { updater, token: result.cancellationToken };
        return result.updateInfo.version;
      } catch (error) {
        if (isNothingPublished(error)) return null;
        throw error;
      }
    },

    async download(onProgress, signal) {
      if (!found) throw new Error("No se ha encontrado ninguna versión");
      const { updater, token } = found;
      const report = ({ percent, total }: { percent: number; total: number }) =>
        onProgress({ percent: Math.floor(percent), totalBytes: total } satisfies UpdateProgress);
      signal.addEventListener("abort", () => token?.cancel(), { once: true });
      updater.on("download-progress", report);
      try {
        const [file] = await updater.downloadUpdate(token);
        // Puede terminar después de que se dejara de esperar.
        signal.throwIfAborted();
        if (file === undefined) throw new Error("electron-updater no dice qué archivo bajó");
        ready = { updater, file };
      } finally {
        updater.off("download-progress", report);
      }
    },

    async installReady() {
      if (!ready || !canInstall(appImage, ready.file)) {
        console.error(`No se puede instalar ${ready?.file}`);
        return program;
      }
      const { updater } = ready;
      let next = program;
      let isFailed = false;
      updater.on("appimage-filename-updated", (path) => {
        next = path;
      });
      updater.on("error", (error) => {
        isFailed = true;
        console.error("No se pudo instalar la versión nueva:", error);
      });
      // No `quitAndInstall`, que no dice si falló y dejaría la app detenida y abierta. La AppImage no se
      // abre desde aquí: lo haría con esta todavía abierta, y se cerraría por ser la segunda.
      let isStarted = false;
      try {
        isStarted = updater.install(true, appImage === null);
      } catch (error) {
        // Pase lo que pase, la app tiene que terminar de cerrarse.
        console.error("No se pudo instalar la versión nueva:", error);
      }
      // Si el instalador de Windows no arranca, se sabe un instante después.
      await new Promise((resolve) => setImmediate(resolve));
      return appImage || isFailed || !isStarted ? next : null;
    },
  };
}

/**
 * Si se puede instalar lo que se bajó. Un antivirus o un limpiador pudo borrarlo, y en Windows
 * electron-updater daría por bueno que no está.
 */
const canInstall = (appImage: string | null, downloaded: string) =>
  appImage ? canReplaceAppImage(appImage, downloaded) : existsSync(downloaded);

/** Todavía no hay ningún Release publicado, o solo de prueba. No es un fallo: no hay versión nueva. */
const isNothingPublished = (error: unknown) =>
  error instanceof Error && error.message.includes("No published versions on GitHub");
