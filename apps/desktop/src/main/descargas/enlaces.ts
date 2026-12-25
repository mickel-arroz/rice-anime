import {
  type DescargaPaso,
  descargaPasos,
  goodMarginMs,
  goodResolution,
  lastMeasureTimeoutMs,
  maxAdSeconds,
  measureTimeoutMs,
  remeasureMs,
  type SitioId,
} from "@rice-anime/shared";
import type { EpisodioRef, Resolution } from "../../shared/descargas.ts";
import { type Servidor, servidorKey } from "../sitios/adapter.ts";
import type { Measure } from "./calidad.ts";
import type { Medidas } from "./ffmpeg.ts";
import { pixels } from "./lista-hls.ts";
import { TransientEnlaceError } from "./servidor-http.ts";
import { sleep } from "./sleep.ts";

/** El video de un Episodio, fuera del reproductor. No se guarda ni se registra: caduca, y puede llevar tokens. */
export interface EnlaceDirecto {
  url: string;
  /** Un archivo entero, o una lista HLS. */
  kind: "file" | "hls";
  /** Las cabeceras con las que lo pidió el reproductor: algunos Servidores las exigen. */
  headers: Record<string, string>;
}

/** Hace falta la Verificación anti-bots del Sitio. */
export class VerificationNeededError extends Error {
  override name = "VerificationNeededError";
  /** La página que la pide, como la de un reproductor. `null` si es todo el Sitio. */
  readonly url: string | null;

  constructor(url: string | null) {
    super("El Sitio pide la verificación");
    this.url = url;
  }
}

/**
 * Saca los Enlaces directos de unos Servidores de video de un Episodio, a la vez: una promesa por cada
 * uno, en su orden, con `null` si no lo da. Falla con `TransientEnlaceError` si es solo por ahora, y con
 * `VerificationNeededError` si el Sitio la pide.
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
  /** De qué Sitio son: cada uno tiene sus pasos. */
  sitio: SitioId;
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

const isGood = (resolution: Resolution | null | undefined) =>
  Boolean(
    resolution &&
      (resolution.width >= goodResolution.width || resolution.height >= goodResolution.height),
  );

/** Un Servidor que dio enlace. */
interface Candidate {
  servidor: Servidor;
  enlace: EnlaceDirecto;
  medidas: Medidas | null;
  /** Por qué no se pudo medir, si puede ser solo por ahora. */
  failure: TransientEnlaceError | null;
}

/** Un anuncio en lugar del Episodio. Si el Sitio dice cuánto pesa, eso lo descarta mejor. */
const isAd = ({ sizeBytes }: Servidor, medidas: Medidas | null) =>
  sizeBytes === null && (medidas?.durationSeconds ?? Number.POSITIVE_INFINITY) <= maxAdSeconds;

const isEpisodio = ({ servidor, medidas }: Candidate) => !isAd(servidor, medidas);
const isGoodOne = (one: Candidate | null): one is Candidate =>
  one !== null && isEpisodio(one) && isGood(one.medidas?.resolution);

/** Busca el Enlace directo de un Episodio entre sus Servidores de video, paso a paso. */
export function searchEnlaces(servidores: Servidor[], options: EnlaceSearchOptions) {
  const { sitio, resolve, measure, canUse, signal, onTry, resume, isLast, hasInternet } = options;
  const total = servidores.length;
  let tried = 0;
  /** El último que falló quizá solo por ahora: sin ningún otro, es la explicación. */
  let lastFailure: TransientEnlaceError | null = null;
  const noteFailures = (failures: TransientEnlaceError[]) => {
    lastFailure =
      failures.find(({ isHostMissing, isSilent }) => !isHostMissing && !isSilent) ?? lastFailure;
  };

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
    const deadline = performance.now() + lastMeasureTimeoutMs;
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

  /** Lo que dé, o `null` si falla quizá solo por ahora, y lo anota. */
  async function orNull<T>(
    promise: Promise<T> | undefined,
    onFailed: (error: TransientEnlaceError) => void,
  ) {
    try {
      return (await promise) ?? null;
    } catch (error) {
      if (!(error instanceof TransientEnlaceError) || signal.aborted) throw error;
      onFailed(error);
      return null;
    }
  }
  async function measureInto(candidate: Candidate, measuring: Promise<Medidas | null>) {
    candidate.failure = null;
    candidate.medidas = await orNull(measuring, (error) => {
      candidate.failure = error;
    });
  }

  /**
   * Los enlaces de esos Servidores que ya se pueden usar, del de más resolución al de menos. De los que se
   * comparan, solo los de 1080p: los demás quedan en `lower`, hasta ver qué dan los siguientes.
   */
  async function tryGroup(current: Group): Promise<FoundEnlace[]> {
    const { servidores: group, isCompared, isAwaited } = current;
    const unresolved: TransientEnlaceError[] = [];
    const found: (Candidate | null)[] = group.map(() => null);
    /** Los que ya dijeron, sin fallar, si tienen el video y cómo es. */
    const known = new Set<Servidor>();
    let answered = 0;
    const foundGood = Promise.withResolvers<void>();
    const stop = new AbortController();
    const stopped = AbortSignal.any([signal, stop.signal]);
    onTry(tried + 1, total);
    try {
      const links = resolve(group, stopped);
      const all = Promise.all(
        group.map(async (servidor, index) => {
          let hasFailed = false;
          let candidate: Candidate | null = null;
          try {
            const enlace = await orNull(links[index], (error) => {
              hasFailed = true;
              unresolved.push(error);
            });
            if (enlace && canUse(enlace)) {
              candidate = { servidor, enlace, medidas: null, failure: null };
              const options = { signal: stopped, timeoutMs: measureTimeoutMs };
              await measureInto(candidate, measure(enlace, options));
            }
          } catch (error) {
            // Con uno bueno ya medido, no hace falta que alguien pase la verificación de otro.
            const canSkip = error instanceof VerificationNeededError && found.some(isGoodOne);
            if (!canSkip) throw error;
            hasFailed = true;
          }
          // Otro ya detuvo la comparación: contar este taparía lo que se dice de aquel.
          stopped.throwIfAborted();
          answered++;
          tried++;
          // El paso siguiente, si hace falta, lo dirá al empezar.
          if (answered < group.length) onTry(tried + 1, total);
          found[index] = candidate;
          if (!hasFailed && !candidate?.failure) known.add(servidor);
          if (isGoodOne(candidate)) foundGood.resolve();
        }),
      );
      await Promise.race([all, foundGood.promise.then(() => sleep(goodMarginMs, stopped))]);
      signal.throwIfAborted();
      const good = found.filter(isGoodOne);
      if (good.length > 0 && known.size < group.length) {
        // Los demás, solo si estos no sirven: antes de conformarse con menos hay que saber qué daban.
        const rest = group.filter((servidor) => !good.some((one) => one.servidor === servidor));
        groups.unshift({ ...current, servidores: rest });
        tried -= answered - good.length;
        return rank(good);
      }
      const candidates = found.filter((one) => one !== null).filter(isEpisodio);
      noteFailures(unresolved);
      const hasLeft = resume?.hasLeft === true && group.includes(resume.servidor);
      if (isAwaited) await settle(unresolved, hasLeft);
      if (!isCompared) return rank(candidates);
      lower.push(...candidates.filter((one) => !good.includes(one)));
      return rank(good);
    } finally {
      // Si uno falla, los demás no siguen abiertos.
      stop.abort();
    }
  }

  /** Ninguno de los que se comparan dio 1080p: los que dieron menos, y los que no se pudieron medir. */
  async function settleForLower(): Promise<FoundEnlace[]> {
    const candidates = lower.splice(0);
    // Con uno solo no hay nada que comparar.
    const pending = candidates.length > 1 ? candidates.filter(({ failure }) => failure) : [];
    if (isLast) {
      const stop = new AbortController();
      const stopped = AbortSignal.any([signal, stop.signal]);
      try {
        await Promise.all(
          pending.map((one) => measureInto(one, measurePatiently(one.enlace, stopped))),
        );
      } finally {
        // Si uno falla, los demás no siguen abiertos.
        stop.abort();
      }
    }
    const failures = pending.map(({ failure }) => failure).filter((one) => one !== null);
    noteFailures(failures);
    await settle(failures, false);
    return rank(candidates.filter(isEpisodio));
  }

  const groups = groupServidores(sitio, servidores, resume?.servidor);
  /** Los de los pasos que se comparan que no dieron 1080p. */
  const lower: Candidate[] = [];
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
        if (lower.length > 0 && !groups[0]?.isCompared) {
          ranked = await settleForLower();
          continue;
        }
        const group = groups.shift();
        if (!group && lastFailure) throw lastFailure;
        if (!group) return null;
        ranked = await tryGroup(group);
      }
      return ranked.shift() ?? null;
    },
  };
}

/** Del de más resolución al de menos. Sin medidas valen 0, y a igual resolución queda el orden de los pasos. */
const rank = (candidates: Candidate[]): FoundEnlace[] =>
  candidates
    .map(({ servidor, enlace, medidas }) => ({
      ...{ servidor, enlace },
      resolution: medidas?.resolution ?? null,
    }))
    .toSorted((a, b) => pixels(b.resolution) - pixels(a.resolution));

/** Unos Servidores que se prueban a la vez. */
interface Group {
  servidores: Servidor[];
  /** Con menos de 1080p no basta: hay que ver qué dan los siguientes que también se comparan. */
  isCompared: boolean;
  /** Si no da su enlace, quizá solo por ahora, toca esperarlo antes que seguir. */
  isAwaited: boolean;
}

/** Los Servidores de un Episodio, repartidos en los pasos de su Sitio. El que se retoma va antes. */
function groupServidores(
  sitio: SitioId,
  servidores: Servidor[],
  resumeWith: Servidor | undefined,
): Group[] {
  const pasos = descargaPasos.filter((paso) => paso.sitio === sitio);
  const others = servidores.filter((servidor) => servidor !== resumeWith);
  /** Los que nombra algún paso. */
  const named = new Set(pasos.flatMap((paso) => servidoresOf(paso, others)));
  const groups = pasos.flatMap((paso): Group[] => {
    const { isLastResort = false } = paso;
    const kind = { isCompared: !isLastResort, isAwaited: !isLastResort };
    return paso.servidores === "others"
      ? others.filter((one) => !named.has(one)).map((one) => ({ servidores: [one], ...kind }))
      : [{ servidores: servidoresOf(paso, others), ...kind }];
  });
  const resumed = resumeWith ? [resumeWith] : [];
  return [{ servidores: resumed, isCompared: false, isAwaited: true }, ...groups].filter(
    (group) => group.servidores.length > 0,
  );
}

/** Los que nombra un paso, en su orden, y después los propios del Sitio, si también son suyos. */
function servidoresOf({ servidores: names, hasOwn = false }: DescargaPaso, all: Servidor[]) {
  if (names === "others") return [];
  const named = names.flatMap((name) =>
    all.filter((one) => servidorKey(one.name) === servidorKey(name)),
  );
  return hasOwn
    ? [...named, ...all.filter((one) => one.tab !== null && !named.includes(one))]
    : named;
}
