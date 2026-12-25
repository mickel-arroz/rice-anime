import electronUpdater from "electron-updater";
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

interface SelfUpdaterOptions {
  /** El archivo de la AppImage que se ejecuta; si no, es la app instalada en Windows. */
  appImage: string | null;
  /** El programa de esta copia, para volver a abrirla si no se puede instalar. */
  program: string;
}

/**
 * electron-updater, para las copias que se actualizan solas. La clase se elige aquí: él la elegiría por
 * un archivo de los recursos que el `.deb` y la AppImage comparten al empaquetarse.
 */
export function createSelfUpdater({ appImage, program }: SelfUpdaterOptions): SelfUpdater {
  const updater = appImage ? new AppImageUpdater() : new NsisUpdater();
  updater.logger = null;
  // Decide `actualizaciones.ts`.
  updater.autoDownload = false;
  // Instalar al salir no lo ha pedido nadie. Además, correría a la vez que un apagado, que lo cortaría,
  // o que la app que se vuelve a abrir (`reopen`).
  updater.autoInstallOnAppQuit = false;
  updater.allowPrerelease = false;
  updater.disableWebInstaller = true;
  /** El archivo que se bajó. */
  let downloaded: string | undefined;

  return {
    install: "automatic",

    async check() {
      try {
        const result = await updater.checkForUpdates();
        return result?.isUpdateAvailable ? result.updateInfo.version : null;
      } catch (error) {
        if (isNothingPublished(error)) return null;
        throw error;
      }
    },

    async download(onProgress) {
      const report = ({ percent, total }: { percent: number; total: number }) =>
        onProgress({ percent: Math.floor(percent), totalBytes: total } satisfies UpdateProgress);
      updater.on("download-progress", report);
      try {
        [downloaded] = await updater.downloadUpdate();
      } finally {
        updater.off("download-progress", report);
      }
    },

    async installReady() {
      if (appImage && !(downloaded && canReplaceAppImage(appImage, downloaded))) {
        console.error(`No se puede reemplazar ${appImage}`);
        return program;
      }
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

/** Todavía no hay ningún Release publicado, o solo de prueba. No es un fallo: no hay versión nueva. */
const isNothingPublished = (error: unknown) =>
  error instanceof Error && error.message.includes("No published versions on GitHub");
