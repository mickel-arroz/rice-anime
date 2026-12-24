import type { EpisodioRef, Resolution } from "../../shared/descargas.ts";
import type { Servidor } from "../jkanime/reader.ts";
import type { Measure } from "./calidad.ts";
import type { Medidas } from "./ffmpeg.ts";
import { pixels } from "./lista-hls.ts";
import { TransientEnlaceError } from "./servidor-http.ts";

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

  /** Los enlaces de esos Servidores, del de más resolución al de menos. */
  async function compare({ servidores: group, isLastResort }: Group): Promise<FoundEnlace[]> {
    const unresolved: TransientEnlaceError[] = [];
    const unmeasured: TransientEnlaceError[] = [];
    /** Lo que dé, o `null` si falla quizá solo por ahora, y lo anota. */
    const orNull = async <T>(promise: Promise<T> | undefined, failures: TransientEnlaceError[]) => {
      try {
        return (await promise) ?? null;
      } catch (error) {
        if (!(error instanceof TransientEnlaceError) || signal.aborted) throw error;
        failures.push(error);
        return null;
      }
    };
    const stop = new AbortController();
    const stopped = AbortSignal.any([signal, stop.signal]);
    onTry(tried + 1, total);
    try {
      const links = resolve(group, stopped);
      const found = await Promise.all(
        group.map(async (servidor, index) => {
          const enlace = await orNull(links[index], unresolved);
          const isUsable = enlace !== null && canUse(enlace);
          const medidas = isUsable ? await orNull(measure(enlace, stopped), unmeasured) : null;
          // Otro ya detuvo la comparación: contar este taparía lo que se dice de aquel.
          stopped.throwIfAborted();
          tried++;
          if (tried < total) onTry(tried + 1, total);
          if (!isUsable || isAd(servidor, medidas)) return null;
          return { servidor, enlace, resolution: medidas?.resolution ?? null };
        }),
      );
      // Con uno solo no hay nada que comparar.
      const isSingle = found.filter(Boolean).length === 1;
      const failures = [...unresolved, ...(isSingle ? [] : unmeasured)];
      lastFailure = failures.find(({ isHostMissing }) => !isHostMissing) ?? lastFailure;
      const hasLeft = resume?.hasLeft === true && group.includes(resume.servidor);
      if (!isLastResort) await settle(failures, hasLeft);
      // Sin medidas valen 0. A igual resolución, `toSorted` conserva el orden global.
      return found
        .filter((one) => one !== null)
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
