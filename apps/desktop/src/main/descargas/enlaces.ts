import type { EpisodioRef, Resolution } from "../../shared/descargas.ts";
import type { Servidor } from "../jkanime/reader.ts";
import type { Measure } from "./calidad.ts";
import type { Medidas } from "./ffmpeg.ts";
import { pixels } from "./lista-hls.ts";
import { TransientEnlaceError } from "./servidor-http.ts";
import { sleep } from "./sleep.ts";

/**
 * El orden global de los Servidores de video, por el nombre que les da jkanime. Los que no están van
 * después, en el orden de la página. Es la única configuración que hay de esto. Entre estos y los propios
 * de jkanime se baja el de más resolución, y el orden solo desempata; los demás casi nunca dan un
 * enlace, y se prueban si ninguno de aquellos sirve.
 */
const servidorOrder = ["Mp4upload", "VOE", "Streamwish"];

/** El video de un Episodio, fuera del reproductor. No se guarda ni se registra: caduca, y puede llevar tokens. */
export interface EnlaceDirecto {
  url: string;
  /** Un archivo entero, o una lista HLS. */
  kind: "file" | "hls";
  /** Las cabeceras con las que lo pidió el reproductor: algunos Servidores las exigen. */
  headers: Record<string, string>;
}

/** jkanime pide la Verificación anti-bots para enseñar sus reproductores. */
export class VerificationNeededError extends Error {
  override name = "VerificationNeededError";
  /** La página que la pide. */
  readonly url: string;

  constructor(url: string) {
    super("jkanime pide la verificación en sus reproductores");
    this.url = url;
  }
}

/**
 * Saca los Enlaces directos de unos Servidores de video de un Episodio, a la vez: una promesa por cada
 * uno, en su orden, con `null` si no lo da. Falla con `TransientEnlaceError` si es solo por ahora, y con
 * `VerificationNeededError` si jkanime la pide.
 */
export type ResolveEnlaces = (
  episodio: EpisodioRef,
  servidores: Servidor[],
  signal: AbortSignal,
) => Promise<EnlaceDirecto | null>[];

export interface FoundEnlace {
  servidor: Servidor;
  enlace: EnlaceDirecto;
  /** `null` si no se pudo medir. */
  resolution: Resolution | null;
}

interface EnlaceSearchOptions {
  resolve(servidores: Servidor[], signal: AbortSignal): Promise<EnlaceDirecto | null>[];
  measure: Measure;
  /** Si se sabe descargar. */
  canUse(enlace: EnlaceDirecto): boolean;
  signal: AbortSignal;
  /** Va por ese Servidor, desde el 1, de todos los que hay. */
  onTry(position: number, total: number): void;
  /**
   * El Servidor de una Descarga a medias (`hasLeft`), o el mejor de un intento anterior: se prueba
   * antes que nada, sin compararlo con los demás.
   */
  resume: { servidor: Servidor; hasLeft: boolean } | null;
  /** No habrá otro intento. */
  isLast: boolean;
  hasInternet(): Promise<boolean>;
}

/** Lo que se espera a medir un video. Con una conexión de 0,2 MB/s se tarda hasta 16 s. */
const measureMs = 60_000;
/**
 * Lo que se espera en el último intento a los que faltan: ahí, uno sin medir pierde contra cualquiera. Es
 * mucho más de lo que tarda el más lento, y uno colgado no detiene la cola para siempre.
 */
const lastMeasureMs = 5 * 60_000;
/** Lo que se espera antes de volver a medir uno que falló. */
const remeasureMs = 5000;

/** Un Servidor que dio enlace. */
interface Candidate {
  servidor: Servidor;
  enlace: EnlaceDirecto;
  medidas: Medidas | null;
  /** Por qué no se pudo medir, si puede ser solo por ahora. */
  failure: TransientEnlaceError | null;
}

/** Lo que dura, como mucho, el anuncio de un reproductor. */
const maxAdSeconds = 60;
/** Un anuncio en lugar del Episodio. Si jkanime dice cuánto pesa, eso lo descarta mejor. */
const isAd = ({ sizeBytes }: Servidor, medidas: Medidas | null) =>
  sizeBytes === null && (medidas?.durationSeconds ?? Number.POSITIVE_INFINITY) <= maxAdSeconds;

/** Busca el Enlace directo de un Episodio entre sus Servidores de video. */
export function searchEnlaces(servidores: Servidor[], options: EnlaceSearchOptions) {
  const { resolve, measure, canUse, signal, onTry, resume, isLast, hasInternet } = options;
  const total = servidores.length;
  let tried = 0;
  /** El último que falló quizá solo por ahora: sin ningún otro, es la explicación. */
  let lastFailure: TransientEnlaceError | null = null;

  /**
   * Unos Servidores fallaron, quizá solo por ahora, y cualquiera podía ser el mejor. Falla con ese
   * error, salvo que sus sitios ya no existan o no quede otro intento. Lo que ya bajó no se tira por eso.
   */
  async function settle(failures: TransientEnlaceError[], hasLeft: boolean) {
    const [failure] = failures;
    if (!failure) return;
    const canGoOn = failures.every(({ isHostMissing }) => isHostMissing) || (isLast && !hasLeft);
    if (!canGoOn || !(await hasInternet())) throw failure;
  }

  /** Lo mide sin prisa, y otra vez si falla por ahora. */
  async function measurePatiently(enlace: EnlaceDirecto, stopped: AbortSignal) {
    const deadline = performance.now() + lastMeasureMs;
    while (true) {
      try {
        const timeoutMs = Math.max(1, Math.round(deadline - performance.now()));
        return await measure(enlace, { signal: stopped, timeoutMs });
      } catch (error) {
        const canRecover = error instanceof TransientEnlaceError && !error.isHostMissing;
        const isTooLate = deadline - performance.now() <= remeasureMs;
        // Sin internet, toca esperarlo: lo dirá quien reciba el fallo.
        if (!canRecover || isTooLate || !(await hasInternet())) throw error;
        await sleep(remeasureMs, stopped);
        stopped.throwIfAborted();
      }
    }
  }

  /** Los enlaces de esos Servidores, del de más resolución al de menos. */
  async function compare({ servidores: group, isLastResort }: Group): Promise<FoundEnlace[]> {
    const unresolved: TransientEnlaceError[] = [];
    /** Lo que dé, o `null` si falla quizá solo por ahora, y lo anota. */
    const orNull = async <T>(
      promise: Promise<T> | undefined,
      onFailed: (error: TransientEnlaceError) => void,
    ) => {
      try {
        return (await promise) ?? null;
      } catch (error) {
        if (!(error instanceof TransientEnlaceError) || signal.aborted) throw error;
        onFailed(error);
        return null;
      }
    };
    const measureInto = async (candidate: Candidate, measuring: Promise<Medidas | null>) => {
      candidate.failure = null;
      candidate.medidas = await orNull(measuring, (error) => {
        candidate.failure = error;
      });
    };
    const stop = new AbortController();
    const stopped = AbortSignal.any([signal, stop.signal]);
    onTry(tried + 1, total);
    try {
      const links = resolve(group, stopped);
      const found = await Promise.all(
        group.map(async (servidor, index) => {
          const enlace = await orNull(links[index], (error) => unresolved.push(error));
          const candidate: Candidate | null =
            enlace && canUse(enlace) ? { servidor, enlace, medidas: null, failure: null } : null;
          if (candidate) {
            const options = { signal: stopped, timeoutMs: measureMs };
            await measureInto(candidate, measure(candidate.enlace, options));
          }
          // Otro ya detuvo la comparación: contar este taparía lo que se dice de aquel.
          stopped.throwIfAborted();
          tried++;
          if (tried < total) onTry(tried + 1, total);
          return candidate;
        }),
      );
      const isEpisodio = ({ servidor, medidas }: Candidate) => !isAd(servidor, medidas);
      const candidates = found.filter((one) => one !== null).filter(isEpisodio);
      // Con uno solo no hay nada que comparar.
      const pending = candidates.length > 1 ? candidates.filter(({ failure }) => failure) : [];
      if (isLast) {
        await Promise.all(
          pending.map((one) => measureInto(one, measurePatiently(one.enlace, stopped))),
        );
      }
      const unmeasured = pending.map(({ failure }) => failure).filter((one) => one !== null);
      const failures = [...unresolved, ...unmeasured];
      lastFailure =
        failures.find(({ isHostMissing, isSilent }) => !isHostMissing && !isSilent) ?? lastFailure;
      const hasLeft = resume?.hasLeft === true && group.includes(resume.servidor);
      if (!isLastResort) await settle(failures, hasLeft);
      // Sin medidas valen 0. A igual resolución, `toSorted` conserva el orden global.
      return candidates
        .filter(isEpisodio)
        .map(({ servidor, enlace, medidas }) => ({
          ...{ servidor, enlace },
          resolution: medidas?.resolution ?? null,
        }))
        .toSorted((a, b) => pixels(b.resolution) - pixels(a.resolution));
    } finally {
      // Si uno falla, los demás no siguen abiertos.
      stop.abort();
    }
  }

  const groups = groupServidores(servidores, resume?.servidor);
  let ranked: FoundEnlace[] = [];
  return {
    /** El último que dio falló, quizá solo por ahora. Falla si toca esperarlo en vez de seguir con otro. */
    async failed(error: TransientEnlaceError, hasLeft: boolean) {
      await settle([error], hasLeft);
      lastFailure = error;
    },

    /**
     * El mejor enlace de los Servidores que quedan, o `null` si ninguno da uno que se pueda usar. Falla
     * si alguno podría darlo después.
     * Volver a pedirlo descarta el anterior, que no sirvió.
     */
    async best(): Promise<FoundEnlace | null> {
      while (ranked.length === 0) {
        const group = groups.shift();
        if (!group && lastFailure) throw lastFailure;
        if (!group) return null;
        ranked = await compare(group);
      }
      return ranked.shift() ?? null;
    },
  };
}

/** Unos Servidores que se comparan entre sí. */
interface Group {
  servidores: Servidor[];
  /** Casi nunca dan un enlace: que uno falle no es motivo para esperarlo. */
  isLastResort: boolean;
}

/** Los Servidores en el orden global, agrupados. */
function groupServidores(servidores: Servidor[], resumeWith: Servidor | undefined): Group[] {
  const rank = ({ name }: Servidor) => {
    const index = servidorOrder.indexOf(name);
    return index === -1 ? servidorOrder.length : index;
  };
  const sorted = servidores.toSorted((a, b) => rank(a) - rank(b));
  const others = sorted.filter((servidor) => servidor !== resumeWith);
  const isCompared = ({ name, tab }: Servidor) => tab !== null || servidorOrder.includes(name);
  const lastResort = others.filter((servidor) => !isCompared(servidor));
  return [
    { servidores: resumeWith ? [resumeWith] : [], isLastResort: false },
    { servidores: others.filter(isCompared), isLastResort: false },
    ...lastResort.map((servidor) => ({ servidores: [servidor], isLastResort: true })),
  ].filter((group) => group.servidores.length > 0);
}
