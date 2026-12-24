import { basename } from "node:path";
import type { CarpetaProblem } from "../../shared/ajustes.ts";
import type { Fallo, FalloReason, SavedVideo, WaitCause } from "../../shared/descargas.ts";
import { DiskError, type Root } from "../file-guard.ts";
import { PlayerLostError } from "./enlaces.ts";
import {
  createIntento,
  DescargaError,
  type EpisodioEnCola,
  type IntentoDependencies,
  type IntentoOptions,
  newMemoria,
  type Progreso,
  type VideoGuardado,
} from "./intento.ts";
import { TransientEnlaceError } from "./transporte.ts";

export type DescargaOutcome =
  | ({ status: "completed" } & VideoGuardado)
  | { status: "failed"; fallo: Fallo; videoServer: string | null }
  | Waiting
  /** Se perdió la ventana del reproductor: ni es un fallo, ni se sabe cuándo volver a probar. */
  | { status: "interrupted" }
  | { status: "cancelled" };

/** No es culpa de este Episodio, y al siguiente le pasaría lo mismo: la cola tiene que esperar. */
export interface Waiting {
  status: "waiting";
  cause: WaitCause;
  saved: SavedVideo | null;
  /** Lo que la sigue teniendo parada, o `null` si ya se puede probar otra vez. */
  recheck(): Promise<WaitCause | null>;
}

/** Intenta la Descarga una vez, de principio a fin. Nunca rechaza. */
export type Intentar = (options: IntentoOptions) => Promise<DescargaOutcome>;

/** Empieza la Descarga de un Episodio. Sus intentos comparten lo que se aprendió en los anteriores. */
export type Descargar = (episodio: EpisodioEnCola) => Intentar;

/** La Carpeta raíz, recién comprobada, o por qué no se puede usar. */
export type OpenedRoot =
  { ok: true; root: Root } | { ok: false; path: string | null; problem: CarpetaProblem };

export type OpenRoot = () => Promise<OpenedRoot>;

interface DescargarDependencies extends IntentoDependencies {
  openRoot: OpenRoot;
}

/** Lo que hay que tener libre para un video que no dice cuánto pesa. */
const usualBytes = 300 * 1024 ** 2;

/** Lo que también pasa si esta PC se queda sin internet. */
const maybeOffline: readonly FalloReason[] = [
  "network",
  "no-link",
  "jkanime-unresponsive",
  "jkanime-verification",
];

export function createDescargar({ openRoot, ...dependencies }: DescargarDependencies): Descargar {
  const { hasInternet } = dependencies;

  /** La cola espera a que haya sitio para lo que falta. */
  async function waitForSpace(root: Root, { neededBytes, saved }: Progreso): Promise<Waiting> {
    const check = async (): Promise<WaitCause | null> => {
      const opened = await openRoot();
      // Lo que pase con la Carpeta raíz ya lo dirá el siguiente intento.
      if (!opened.ok) return null;
      const { freeBytes, path } = opened.root;
      const missing = (neededBytes ?? usualBytes) - (freeBytes ?? Number.POSITIVE_INFINITY);
      if (missing <= 0) return null;
      return { name: "no-space", path, missingBytes: neededBytes === null ? null : missing };
    };
    const cause = await check();
    return {
      status: "waiting",
      cause: cause ?? { name: "no-space", path: root.path, missingBytes: null },
      saved,
      recheck: check,
    };
  }

  /** La cola espera a la Carpeta raíz. */
  function waitForFolder(
    opened: Extract<OpenedRoot, { ok: false }>,
    saved: SavedVideo | null,
  ): Waiting {
    const causeOf = ({ path, problem }: typeof opened): WaitCause => ({
      name: "no-folder",
      path,
      problem,
    });
    return {
      status: "waiting",
      cause: causeOf(opened),
      saved,
      recheck: async () => {
        const again = await openRoot();
        return again.ok ? null : causeOf(again);
      },
    };
  }

  /** La cola espera a que vuelva internet. */
  function waitForInternet(saved: SavedVideo | null): Waiting {
    const cause: WaitCause = { name: "no-internet" };
    return {
      status: "waiting",
      cause,
      saved,
      recheck: async () => ((await hasInternet()) ? null : cause),
    };
  }

  /** Qué significa un fallo para la cola. */
  async function explain(error: unknown, progreso: Progreso): Promise<DescargaOutcome> {
    if (error instanceof PlayerLostError) return { status: "interrupted" };
    // Al desconectar un disco, el sistema puede dar cualquier error.
    const opened = await openRoot();
    if (!opened.ok) return waitForFolder(opened, progreso.saved);
    if (error instanceof DiskError && error.problem === "no-space") {
      return waitForSpace(opened.root, progreso);
    }
    const { servidores, saved, videoServer } = progreso;
    const reason = reasonOf(error);
    if (maybeOffline.includes(reason) && !(await hasInternet())) return waitForInternet(saved);
    const path =
      reason === "foreign-file" && error instanceof DiskError
        ? basename(error.path)
        : reason === "not-writable"
          ? (progreso.folder ?? opened.root.path)
          : null;
    return { status: "failed", fallo: { reason, servidores, path, saved }, videoServer };
  }

  return (episodio) => {
    const memoria = newMemoria();
    return async (options) => {
      const { progreso, run } = createIntento(dependencies, episodio, memoria, options);
      try {
        const opened = await openRoot();
        if (!opened.ok) return waitForFolder(opened, null);
        return { status: "completed", ...(await run(opened.root)) };
      } catch (error) {
        if (options.signal.aborted) return { status: "cancelled" };
        console.error(`No se descargó ${episodio.slug}/${episodio.number}:`, error);
        return explain(error, progreso);
      }
    };
  };
}

function reasonOf(error: unknown): FalloReason {
  if (error instanceof DescargaError) return error.reason;
  if (error instanceof TransientEnlaceError) return "network";
  if (!(error instanceof DiskError)) return "unknown";
  const { problem } = error;
  // La Carpeta raíz está: lo que falta es algo suyo, que el siguiente intento vuelve a crear.
  return problem === "missing" || problem === "no-space" ? "unknown" : problem;
}
