import { z } from "zod";
import {
  type ActualizacionesState,
  type ActualizacionStatus,
  isUpdating,
  type ManualInstall,
  type VersionNueva,
  versionNueva,
} from "../shared/actualizaciones.ts";
import { createJsonFile } from "./json-file.ts";

/** Cada cuánto se busca sola, sin contar la de al abrir. */
const everyMs = 24 * 60 * 60_000;
/** Se mira el reloj a menudo: con la computadora suspendida, un temporizador de 24 horas no avanza. */
const tickMs = 15 * 60_000;
/** Lo que se espera a saber si hay otra. Sin un límite, una conexión colgada impediría buscar más. */
const checkLimitMs = 60_000;
/** Lo que puede pasar sin que llegue nada mientras se baja. */
const downloadLimitMs = 2 * 60_000;

const savedSchema = z.object({
  checkedAt: z.string().nullable(),
  /** La última versión de la que salió una notificación. */
  notified: z.string().nullable(),
  /** La última que se quiso instalar, y desde cuál. */
  tried: z.object({ version: z.string(), from: z.string() }).nullable(),
});

export interface UpdateProgress {
  percent: number;
  totalBytes: number;
}

/** Para una copia que se actualiza sola. */
export interface SelfUpdater {
  install: "automatic";
  /** La versión nueva, o `null` si no la hay. Falla si no se pudo saber. */
  check(signal: AbortSignal): Promise<string | null>;
  /** Baja la que encontró `check`, y la deja lista para instalar. */
  download(onProgress: (progress: UpdateProgress) => void, signal: AbortSignal): Promise<void>;
  /**
   * Instala la que ya bajó. Con todo detenido y justo antes de cerrar la app. Devuelve el programa que
   * hay que volver a abrir, o `null` si lo abre el instalador.
   */
  installReady(): Promise<string | null>;
}

/** Cómo se entera esta copia de que hay otra versión, y qué puede hacer con ella. */
export type Updater =
  | SelfUpdater
  | {
      install: Exclude<ManualInstall, "failed">;
      check(signal: AbortSignal): Promise<string | null>;
    };

interface ActualizacionesOptions {
  /** La de esta copia. */
  version: string;
  /** `null` si no está instalada: no se actualiza. */
  updater: Updater | null;
  /** Donde se recuerda cuándo se buscó, de qué versión se avisó y cuál se quiso instalar. */
  file: string;
  /** La app tiene la ventana delante, así que el Usuario ya ve el aviso. */
  isInFront(): boolean;
  notify(title: string, body: string, onClick: () => void): void;
  showWindow(): void;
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
  const saved = createJsonFile(options.file, savedSchema, {
    checkedAt: null,
    notified: null,
    tried: null,
  });
  let status = firstStatus();
  /** La última vez que se intentó, saliera bien o no. */
  let triedAt = 0;
  let isStopped = false;
  let timer: ReturnType<typeof setInterval> | undefined;

  function firstStatus(): ActualizacionStatus {
    if (!updater) return { name: "unsupported" };
    const { tried } = saved.get();
    // Se cerró para instalarla y sigue siendo la misma: otra vez acabaría igual, sin decir por qué.
    if (tried?.from === version) {
      return { name: "available", version: tried.version, install: "failed" };
    }
    return { name: "never" };
  }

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
    if (!updater || isUpdating(status) || isStopped) return;
    triedAt = Date.now();
    const known = versionNueva(status);
    setStatus({ name: "checking", known });
    let found: string | null;
    try {
      found = await withLimit(checkLimitMs, updater.check);
    } catch (error) {
      console.error("No se pudieron buscar actualizaciones:", error);
      if (isStill("checking")) setStatus({ name: "check-failed", known });
      return;
    }
    if (!isStill("checking")) return;
    save({ checkedAt: new Date().toISOString() });
    if (found === null) setStatus({ name: "up-to-date" });
    else if (found === known?.version) announce(known);
    else if (updater.install === "automatic") await download(found, updater.download);
    else announce({ name: "available", version: found, install: updater.install });
  }

  async function download(found: string, start: SelfUpdater["download"]) {
    const downloading = { name: "downloading", version: found } as const;
    setStatus({ ...downloading, percent: 0, totalBytes: null });
    try {
      await withLimit(downloadLimitMs, (signal, renew) =>
        start((progress) => {
          renew();
          if (isStill("downloading")) setStatus({ ...downloading, ...progress });
        }, signal),
      );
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

    /**
     * Instala la versión para la que se pidió reiniciar, como `SelfUpdater.installReady`. Antes anota que
     * lo intenta, para saber al volver a abrirse si falló. Si se apaga la computadora, no se llega aquí.
     */
    async installReady() {
      if (status.name !== "restarting" || updater?.install !== "automatic") return null;
      save({ tried: { version: status.version, from: version } });
      return updater.installReady();
    },
  };
}

/** Hace algo, y lo corta si pasa ese tiempo sin que `renew` vuelva a empezar la cuenta. */
async function withLimit<T>(
  limitMs: number,
  action: (signal: AbortSignal, renew: () => void) => Promise<T>,
): Promise<T> {
  const { promise: expired, reject } = Promise.withResolvers<never>();
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
    // Por si no hace caso.
    reject(new Error(`Sin respuesta en ${limitMs / 1000} s`));
  }, limitMs);
  try {
    return await Promise.race([action(controller.signal, () => timer.refresh()), expired]);
  } finally {
    clearTimeout(timer);
  }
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
