import { z } from "zod";
import {
  type ActualizacionesState,
  type ActualizacionStatus,
  type ManualInstall,
  type VersionNueva,
  versionNueva,
} from "../shared/actualizaciones.ts";
import { createJsonFile } from "./json-file.ts";

/** Cada cuánto se busca sola, sin contar la de al abrir. */
const everyMs = 24 * 60 * 60_000;
/** Se mira el reloj a menudo: con la computadora suspendida, un temporizador de 24 horas no avanza. */
const tickMs = 15 * 60_000;

const savedSchema = z.object({
  checkedAt: z.string().nullable(),
  /** La última versión de la que salió una notificación. */
  notified: z.string().nullable(),
});

export interface UpdateProgress {
  percent: number;
  totalBytes: number;
}

/** Cómo se entera esta copia de que hay otra versión, y qué puede hacer con ella. */
export type Updater =
  | {
      install: "automatic";
      /** La versión nueva, o `null` si no la hay. Falla si no se pudo saber. */
      check(): Promise<string | null>;
      /** Baja la que encontró `check`, y la deja lista para instalar. */
      download(onProgress: (progress: UpdateProgress) => void): Promise<void>;
    }
  | { install: ManualInstall; check(): Promise<string | null> };

interface ActualizacionesOptions {
  /** La de esta copia. */
  version: string;
  /** `null` si no está instalada: no se actualiza. */
  updater: Updater | null;
  /** Donde se recuerda cuándo se buscó, y de qué versión se avisó. */
  file: string;
  /** La app tiene la ventana delante, así que el Usuario ya ve el aviso. */
  isInFront(): boolean;
  notify(title: string, body: string, onClick: () => void): void;
  showWindow(): void;
  /** Abre la página de descarga en el navegador. */
  openPage(): void;
  /** Cierra la app en orden, instala la que está lista y la vuelve a abrir. */
  restart(): void;
  onChange(state: ActualizacionesState): void;
}

/**
 * Busca versiones nuevas: al abrir la app, cada 24 horas y cuando se le pide. La baja si esta copia se
 * puede actualizar sola, y si no, solo avisa. Nunca reinicia sin que el Usuario lo pida. No conoce
 * Electron.
 */
export function createActualizaciones(options: ActualizacionesOptions) {
  const { version, updater } = options;
  const saved = createJsonFile(options.file, savedSchema, { checkedAt: null, notified: null });
  let status: ActualizacionStatus = { name: updater ? "never" : "unsupported" };
  /** La última vez que se intentó, saliera bien o no. */
  let triedAt = 0;
  let isStopped = false;
  let timer: ReturnType<typeof setInterval> | undefined;

  const getState = (): ActualizacionesState => ({
    version,
    checkedAt: saved.get().checkedAt,
    status,
  });

  function setStatus(next: ActualizacionStatus) {
    status = next;
    options.onChange(getState());
  }

  function save(change: Partial<z.infer<typeof savedSchema>>) {
    try {
      saved.set({ ...saved.get(), ...change });
    } catch (error) {
      // Como mucho, se repite un aviso la próxima vez que se abra la app.
      console.error("No se pudo recordar la búsqueda de actualizaciones:", error);
    }
  }

  /** Lo que se hacía sigue en pie: ni se cerró la app ni se pidió reiniciar mientras tanto. */
  const isStill = (name: ActualizacionStatus["name"]) => !isStopped && status.name === name;

  /** Hay una versión nueva para el Usuario. Con la ventana cerrada o detrás de otra, una notificación. */
  function announce(next: VersionNueva) {
    setStatus(next);
    if (options.isInFront() || saved.get().notified === next.version) return;
    save({ notified: next.version });
    const [title, body] =
      next.name === "ready"
        ? [
            `rice-anime ${next.version} está lista`,
            "Reinicia la app cuando quieras. Las Descargas se retoman después.",
          ]
        : [`Hay una versión nueva: rice-anime ${next.version}`, "Bájala de la página de descarga."];
    options.notify(title, body, options.showWindow);
  }

  async function check() {
    const isBusy = ["checking", "downloading", "restarting"].includes(status.name);
    if (!updater || isBusy || isStopped) return;
    triedAt = Date.now();
    const known = versionNueva(status);
    setStatus({ name: "checking", known });
    let found: string | null;
    try {
      found = await updater.check();
    } catch (error) {
      console.error("No se pudieron buscar actualizaciones:", error);
      // La que ya había sigue sirviendo.
      if (isStill("checking")) setStatus(known ?? { name: "check-failed" });
      return;
    }
    if (!isStill("checking")) return;
    save({ checkedAt: new Date().toISOString() });
    if (found === null) setStatus({ name: "up-to-date" });
    else if (found === known?.version) announce(known);
    else if (updater.install === "automatic") await download(found, updater.download);
    else announce({ name: "available", version: found, install: updater.install });
  }

  async function download(
    found: string,
    start: (onProgress: (progress: UpdateProgress) => void) => Promise<void>,
  ) {
    const downloading = { name: "downloading", version: found } as const;
    setStatus({ ...downloading, percent: 0, totalBytes: null });
    try {
      await start((progress) => {
        if (isStill("downloading")) setStatus({ ...downloading, ...progress });
      });
    } catch (error) {
      console.error(`No se pudo descargar la versión ${found}:`, error);
      if (isStill("downloading")) setStatus({ name: "download-failed", version: found });
      return;
    }
    if (isStill("downloading")) announce({ name: "ready", version: found });
  }

  return {
    getState,
    check,

    /** Busca ya, y desde ahí cada 24 horas. */
    start() {
      if (!updater) return;
      timer = setInterval(() => {
        // El reloj también puede retroceder.
        if (Math.abs(Date.now() - triedAt) >= everyMs) void check();
      }, tickMs);
      void check();
    },

    stop() {
      isStopped = true;
      clearInterval(timer);
    },

    /** El Usuario da permiso para reiniciar. Sin una versión lista, no hace nada. */
    restart() {
      const ready = versionNueva(status);
      if (ready?.name !== "ready") return;
      setStatus({ name: "restarting", version: ready.version });
      options.restart();
    },

    openPage: options.openPage,
  };
}

interface InstallModeOptions {
  platform: NodeJS.Platform;
  isPackaged: boolean;
  /** El archivo de la AppImage que se ejecuta, si lo es. */
  appImage: string | null;
  /** Si la app puede escribir en la carpeta de ese archivo. */
  canWrite(file: string): boolean;
}

/** Cómo se instala una versión nueva de esta copia, o `null` si no está instalada. */
export function installMode(options: InstallModeOptions): Updater["install"] | null {
  const { platform, isPackaged, appImage, canWrite } = options;
  if (!isPackaged) return null;
  if (platform === "win32") return "automatic";
  if (platform === "darwin") return "macos";
  if (appImage === null) return "deb";
  return canWrite(appImage) ? "automatic" : "appimage";
}
