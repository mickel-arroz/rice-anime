import { basename } from "node:path";
import { minFreeBytes, type SitioId, sitioReasons } from "@rice-anime/shared";
import type { CarpetaProblem } from "../../shared/ajustes.ts";
import {
  type ApartadoReason,
  type EpisodioApartado,
  type Fallo,
  type FalloReason,
  keyOf,
  type SavedVideo,
  type WaitCause,
} from "../../shared/descargas.ts";
import { DiskError, type Root } from "../file-guard.ts";
import { ApartadoError, type Espera } from "./enlaces.ts";
import { type FindFicha, SitioUnresponsiveError } from "./episodio-en-sitios.ts";
import {
  createIntento,
  DescargaError,
  type EpisodioPorBajar,
  type Intento,
  type IntentoDependencies,
  type IntentoOptions,
  type Memoria,
  newMemoria,
  type VideoGuardado,
} from "./intento.ts";
import { TransientEnlaceError } from "./servidor-http.ts";

export type DescargaOutcome =
  ({ status: "completed" } & VideoGuardado) | Failed | Waiting | Apartada | { status: "cancelled" };

export interface Failed {
  status: "failed";
  fallo: Fallo;
  videoServer: string | null;
  /** Cuál de los reintentos de lo que falló toca ahora, desde el 1, o `null` si ya no le quedan. */
  retry: number | null;
}

/** No es culpa de este Episodio, y al siguiente le pasaría lo mismo: la cola tiene que esperar. */
export interface Waiting {
  status: "waiting";
  cause: WaitCause;
  saved: SavedVideo | null;
  /** Lo que la sigue teniendo parada, o `null` si ya se puede probar otra vez. */
  recheck(): Promise<WaitCause | null>;
}

/**
 * Este Episodio necesita algo del Usuario, o que haya un Sitio con su Anime. A los demás no les pasa: la cola sigue
 * con ellos.
 */
export interface Apartada {
  status: "apart";
  cause: ApartadoReason;
  enPrincipal: EpisodioApartado["enPrincipal"];
  /** El Sitio en el que falta elegir la Ficha de su Anime, aunque lo que conviene primero sea otra cosa. */
  porElegir: SitioId | null;
  /** Termina cuando ya se puede volver a intentar. Solo falla si se detiene `signal`. */
  untilSolved(signal: AbortSignal): Promise<void>;
}

interface IntentarOptions extends Omit<IntentoOptions, "waitForInternet" | "findFicha"> {
  /** Dice lo que la tiene parada, y espera a que se arregle o a que se detenga `signal`. */
  untilFixed(waiting: Waiting, signal: AbortSignal): Promise<void>;
}

/** Intenta la Descarga una vez, de principio a fin. Nunca rechaza. */
export type Intentar = (options: IntentarOptions) => Promise<DescargaOutcome>;

/** Empieza la Descarga de un Episodio. Sus intentos comparten lo que se aprendió en los anteriores. */
export type Descargar = (episodio: EpisodioPorBajar, findFicha: FindFicha) => Intentar;

/** La Carpeta raíz, recién comprobada, o por qué no se puede usar. */
export type OpenedRoot =
  { ok: true; root: Root } | { ok: false; path: string | null; problem: CarpetaProblem };

type ClosedRoot = Extract<OpenedRoot, { ok: false }>;

export type OpenRoot = () => Promise<OpenedRoot>;

interface DescargarDependencies extends IntentoDependencies {
  openRoot: OpenRoot;
}

/** Lo que también pasa si esta PC se queda sin internet. */
const maybeOffline: readonly FalloReason[] = [
  "network",
  "no-link",
  sitioReasons.unresponsive,
  sitioReasons.verification,
];

export function createDescargar({ openRoot, ...dependencies }: DescargarDependencies): Descargar {
  const { hasInternet } = dependencies;
  /** El último intento, de cualquier Usuario. */
  let last: Promise<unknown> = Promise.resolve();

  const noFolder = ({ path, problem }: ClosedRoot): WaitCause => ({
    name: "no-folder",
    path,
    problem,
  });
  async function checkFolder(): Promise<WaitCause | null> {
    const opened = await openRoot();
    return opened.ok ? null : noFolder(opened);
  }
  const checkInternet = async (): Promise<WaitCause | null> =>
    (await hasInternet()) ? null : { name: "no-internet" };
  async function checkSpace(neededBytes: number | null): Promise<WaitCause | null> {
    const opened = await openRoot();
    // Lo que pase con la Carpeta raíz ya lo dirá el siguiente intento.
    return opened.ok ? findNoSpace(opened.root, neededBytes) : null;
  }

  /** Sin el disco no se puede mirar lo que hay a medias: vale lo último que se vio. */
  const waitForFolder = (opened: ClosedRoot, seen: SavedVideo | null): Waiting => ({
    status: "waiting",
    cause: noFolder(opened),
    saved: seen,
    recheck: checkFolder,
  });

  /** Termina cuando el Usuario ya hizo lo que hacía falta. */
  async function untilDone({ cause, url }: Espera, memoria: Memoria, signal: AbortSignal) {
    // Elegir la Ficha no se nota aquí: quien la guarda suelta a los que la esperan.
    if (cause.name === "choose") return new Promise<void>(() => {});
    await dependencies.sitios[cause.sitio].passVerification(url, signal);
    if (url !== null) memoria.hasVerified = true;
  }

  function setApart(
    { esperas }: ApartadoError,
    memoria: Memoria,
    intento: Intento,
  ): Apartada | null {
    const [first] = esperas;
    if (!first) return null;
    return {
      status: "apart",
      cause: first.cause,
      porElegir: esperas.find(({ cause }) => cause.name === "choose")?.cause.sitio ?? null,
      enPrincipal: intento.enSitios.whyNotInPrincipal(),
      // Con cualquiera ya se puede seguir.
      untilSolved: (signal) =>
        Promise.race(esperas.map((espera) => untilDone(espera, memoria, signal))),
    };
  }

  /** Que vuelva un Sitio, o que aparezca en otro, no se nota aquí: quien lo sepa suelta a los que lo esperan. */
  const setSinSitio = ({ enSitios }: Intento): Apartada => ({
    ...{ status: "apart", cause: { name: "sin-sitio" }, porElegir: null },
    enPrincipal: enSitios.whyNotInPrincipal(),
    untilSolved: () => new Promise<void>(() => {}),
  });

  /** Qué significa un fallo para la cola. */
  async function explain(
    error: unknown,
    intento: Intento,
    seen: SavedVideo | null,
  ): Promise<DescargaOutcome> {
    const { videoServer, neededBytes, folder } = intento.progreso;
    // Al desconectar un disco, el sistema puede dar cualquier error.
    const opened = await openRoot();
    if (!opened.ok) return waitForFolder(opened, seen);
    const { root } = opened;
    const saved = await intento.findSaved(root);
    if (error instanceof DiskError && error.problem === "no-space") {
      const recheck = () => checkSpace(neededBytes);
      const { path } = root;
      const unknown: WaitCause = { name: "no-space", path, rule: "video", missingBytes: null };
      const cause = findNoSpace(root, neededBytes) ?? unknown;
      return { status: "waiting", cause, saved, recheck };
    }
    const reason = reasonOf(error);
    const cause = maybeOffline.includes(reason) ? await checkInternet() : null;
    if (cause) return { status: "waiting", cause, saved, recheck: checkInternet };
    if (await intento.enSitios.isSinSitio()) return setSinSitio(intento);
    const path =
      reason === "foreign-file" && error instanceof DiskError
        ? basename(error.path)
        : reason === "not-writable"
          ? (folder ?? root.path)
          : null;
    const sitios = intento.enSitios.getMirados();
    const fallo = { reason, sitios, path, saved };
    return { status: "failed", fallo, videoServer, retry: intento.spendRetry() };
  }

  return (episodio, findFicha) => {
    const memoria = newMemoria();
    /** Cuánto llevaba la última vez que se supo. */
    let seen: SavedVideo | null = null;
    const intentar: Intentar = async ({ onStage, untilFixed, ...more }) => {
      const options: IntentoOptions = {
        ...more,
        findFicha,
        waitForInternet: async (signal) => {
          const cause = await checkInternet();
          signal.throwIfAborted();
          if (!cause) return false;
          await untilFixed(
            { status: "waiting", cause, saved: null, recheck: checkInternet },
            signal,
          );
          signal.throwIfAborted();
          return true;
        },
        onStage: (stage) => {
          if (stage.name === "downloading") {
            const { receivedBytes, totalBytes } = stage;
            seen = totalBytes === null ? null : { receivedBytes, totalBytes };
          }
          onStage(stage);
        },
      };
      const intento = createIntento(dependencies, episodio, memoria, options);
      try {
        const opened = await openRoot();
        if (!opened.ok) return waitForFolder(opened, seen);
        const { root } = opened;
        // Solo aquí: la que ya está bajando termina, aunque mientras tanto quede menos.
        const cause = findNoSpace(root, null);
        if (cause) {
          const saved = await intento.findSaved(root);
          return { status: "waiting", cause, saved, recheck: () => checkSpace(null) };
        }
        return { status: "completed", ...(await intento.run(root)) };
      } catch (error) {
        if (options.signal.aborted) return { status: "cancelled" };
        const apartada = error instanceof ApartadoError ? setApart(error, memoria, intento) : null;
        if (apartada) return apartada;
        console.error(`No se descargó ${keyOf(episodio)}:`, error);
        return explain(error, intento, seen);
      }
    };
    return (options) => {
      // Al cambiar de Usuario, el del anterior puede estar soltando el mismo archivo.
      const outcome = last.then(() => intentar(options));
      last = outcome.catch(() => {});
      return outcome;
    };
  };
}

/**
 * Lo que falta para tener libre el mínimo y para lo que queda del video, si se sabe cuánto es: manda la
 * regla que más pide. `null` si hay sitio, o si el sistema no dice cuánto queda.
 */
function findNoSpace(
  { path, freeBytes }: Pick<Root, "path" | "freeBytes">,
  neededBytes: number | null,
): WaitCause | null {
  if (freeBytes === null) return null;
  const videoBytes = neededBytes ?? 0;
  const missingBytes = Math.max(minFreeBytes, videoBytes) - freeBytes;
  if (missingBytes <= 0) return null;
  const rule = videoBytes > minFreeBytes ? "video" : "minimum";
  return { name: "no-space", path, rule, missingBytes };
}

function reasonOf(error: unknown): FalloReason {
  if (error instanceof DescargaError) return error.reason;
  if (error instanceof SitioUnresponsiveError) return sitioReasons.unresponsive;
  if (error instanceof TransientEnlaceError) return "network";
  if (!(error instanceof DiskError)) return "unknown";
  const { problem } = error;
  // La Carpeta raíz está: lo que falta es algo suyo, que el siguiente intento vuelve a crear.
  return problem === "missing" || problem === "no-space" ? "unknown" : problem;
}
