import {
  type DescargaPaso,
  descargaPasos,
  type FichaRef,
  goodMarginMs,
  goodResolution,
  lastMeasureTimeoutMs,
  maxAdSeconds,
  maxDoubtfulSeconds,
  measureTimeoutMs,
  remeasureMs,
  type SitioId,
  sitioPrincipal,
} from "@rice-anime/shared";
import type { ApartadoCause, EpisodioRef, Resolution } from "../../shared/descargas.ts";
import { type Servidor, servidorKey } from "../sitios/adapter.ts";
import { sleep } from "../sleep.ts";
import type { Measure } from "./calidad.ts";
import type { Medidas } from "./ffmpeg.ts";
import { pixels } from "./lista-hls.ts";
import { TransientEnlaceError } from "./servidor-http.ts";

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

/** Un Servidor de video de un Episodio, y en qué Ficha está. */
export interface ServidorDeSitio extends Servidor, FichaRef {}

/** Lo que le toca hacer al Usuario. */
export interface Espera {
  cause: ApartadoCause;
  /** La página que pide la verificación, o `null` si es todo el Sitio. */
  url: string | null;
}

/** Hace falta el Usuario para seguir. Basta con que haga una de esas cosas; la primera es la que conviene. */
export class ApartadoError extends Error {
  override name = "ApartadoError";
  readonly esperas: Espera[];

  constructor(esperas: Espera[]) {
    super("Hace falta que el Usuario haga algo");
    this.esperas = esperas;
  }
}

/** Qué da un Sitio para un Episodio. */
export type Apertura =
  /** Los Servidores que tiene; ninguno, si no tiene el Episodio. */
  | { status: "open"; servidores: ServidorDeSitio[] }
  /** Nada: no tiene el Anime, solo lo tiene doblado o no se puede leer. */
  | { status: "closed" }
  /** Para saberlo hace falta el Usuario. */
  | { status: "blocked"; espera: Espera };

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
  servidor: ServidorDeSitio;
  enlace: EnlaceDirecto;
  /** `null` si no se pudo medir. */
  resolution: Resolution | null;
}

interface EnlaceSearchOptions {
  /**
   * Abre un Sitio, cuando le toca a uno de sus pasos: uno que no hace falta ni se visita. Falla con
   * `TransientEnlaceError` si puede ser solo por ahora.
   */
  open(sitio: SitioId): Promise<Apertura>;
  /** Los que se le piden de una vez son del mismo Sitio. */
  resolve(servidores: ServidorDeSitio[], signal: AbortSignal): Promise<EnlaceDirecto | null>[];
  measure: Measure;
  /** Si se sabe descargar. */
  canUse(enlace: EnlaceDirecto): boolean;
  signal: AbortSignal;
  /** Empieza a probar esos Servidores a la vez. `hasLower`: ya hay un video, pero no se sabe si a 1080p. */
  onTry(servidores: ServidorDeSitio[], hasLower: boolean): void;
  /**
   * El Servidor de una Descarga a medias, o el mejor de un intento anterior: se prueba antes que nada, sin
   * compararlo con los demás.
   */
  resume: { sitio: SitioId; isIt(servidor: Servidor): boolean } | null;
  /** Si le quedan reintentos. Sin ellos se sigue con los demás. `isSilent`: cargó, y no dio ningún video. */
  hasRetries(fuente: ServidorDeSitio | SitioId, isSilent?: boolean): boolean;
  /** La búsqueda falla para volver a probar esos después. Ninguno, si ya no les quedan reintentos. */
  onRetry(fuentes: (ServidorDeSitio | SitioId)[]): void;
  hasInternet(): Promise<boolean>;
  /** Cuántos segundos dura el más largo de los demás Episodios de su Anime en esta PC, o `null` si no se sabe. */
  longestOnPc(): Promise<number | null>;
}

const isGood = (resolution: Resolution | null | undefined) =>
  Boolean(
    resolution &&
      (resolution.width >= goodResolution.width || resolution.height >= goodResolution.height),
  );

/** Algo que falló quizá solo por ahora. */
interface Fallo {
  error: TransientEnlaceError;
  /** El Servidor, o el Sitio si fue la página del Episodio. */
  fuente: ServidorDeSitio | SitioId;
}

/** Un Servidor que dio enlace. */
interface Candidate {
  servidor: ServidorDeSitio;
  enlace: EnlaceDirecto;
  medidas: Medidas | null;
  /** Por qué no se pudo medir, si puede ser solo por ahora. */
  failure: TransientEnlaceError | null;
  /** Lo que parece, por lo que dura: `other` es un anuncio, o un aviso de que el video se eliminó. */
  looks: "episodio" | "doubtful" | "other";
}

const isGoodOne = (one: Candidate | null): one is Candidate =>
  one?.looks === "episodio" && isGood(one.medidas?.resolution);

/**
 * Busca el Enlace directo de un Episodio. Aquí, y solo aquí, se decide de dónde se baja: recorre los
 * `descargaPasos` en orden y abre cada Sitio cuando le toca.
 * - Con 1080p no se sigue mirando. Con menos se sigue hasta el último paso que se compara, y gana el de más
 *   resolución.
 * - Se pasa al siguiente si el Sitio no tiene nada, o si el Servidor no da un enlace que sirva.
 * - Lo que falla solo por ahora se intenta otra vez con el mismo. Sin más reintentos, se sigue con los demás.
 * - Lo que ya se encontró no espera al Usuario. Si no hay nada, el Sitio principal se salta, porque está el
 *   de respaldo; con este se para, antes de probar los que casi nunca dan un enlace.
 * - Un video de pocos minutos puede ser un aviso de que se eliminó, o un Episodio corto. Si nada lo aclara, va
 *   detrás de todos: solo se baja si nadie da otro.
 */
export function searchEnlaces(options: EnlaceSearchOptions) {
  const { open, resolve, measure, canUse, signal, onTry, resume, hasInternet } = options;
  const { hasRetries, onRetry, longestOnPc } = options;
  /** El último que falló quizá solo por ahora: sin ningún otro, es la explicación. */
  let lastFailure: TransientEnlaceError | null = null;
  /** Todo lo que falló así. */
  const noted: Fallo[] = [];
  const noteFailures = (fallos: Fallo[]) => {
    const found = fallos.filter(({ error }) => !error.isHostMissing && !error.isSilent);
    lastFailure = found[0]?.error ?? lastFailure;
    noted.push(...found);
  };

  /**
   * Unos Servidores fallaron, quizá solo por ahora, y cualquiera podía ser el mejor. Falla con ese
   * error, salvo que sus sitios ya no existan o no les queden reintentos.
   */
  async function settle(fallos: Fallo[]) {
    const [first] = fallos;
    if (!first) return;
    const awaited = fallos.filter(
      ({ error, fuente }) => !error.isHostMissing && hasRetries(fuente, error.isSilent),
    );
    if (awaited[0]) {
      onRetry(awaited.map(({ fuente }) => fuente));
      throw awaited[0].error;
    }
    if (!(await hasInternet())) throw first.error;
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
    candidate.looks = await judge(candidate);
  }

  /** Si el Sitio dice cuánto pesa el Episodio, eso descarta mejor lo que no lo es. */
  async function judge({ servidor, medidas }: Candidate): Promise<Candidate["looks"]> {
    const seconds = medidas?.durationSeconds ?? null;
    if (servidor.sizeBytes !== null || seconds === null || seconds > maxDoubtfulSeconds) {
      return "episodio";
    }
    if (seconds <= maxAdSeconds) return "other";
    const longest = await longestOnPc();
    if (longest === null) return "doubtful";
    return longest > maxDoubtfulSeconds ? "other" : "episodio";
  }

  /** Los que son el Episodio. Los que no se sabe quedan para el final. */
  function onlyEpisodios(candidates: Candidate[]) {
    doubtful.push(...candidates.filter(({ looks }) => looks === "doubtful"));
    return candidates.filter(({ looks }) => looks === "episodio");
  }

  /**
   * Los enlaces de esos Servidores que ya se pueden usar, del de más resolución al de menos, y los que
   * quedan por probar si ninguno sirve. De los que se comparan, solo los de 1080p: los demás quedan en
   * `lower`, hasta ver qué dan los siguientes.
   */
  async function tryGroup({ servidores: group, isCompared, isAwaited }: Group) {
    const unresolved: Fallo[] = [];
    const found: (Candidate | null)[] = group.map(() => null);
    /** Los que ya dijeron, sin fallar, si tienen el video y cómo es. */
    const known = new Set<Servidor>();
    const foundGood = Promise.withResolvers<void>();
    const stop = new AbortController();
    const stopped = AbortSignal.any([signal, stop.signal]);
    onTry(group, lower.length > 0);
    try {
      const links = resolve(group, stopped);
      const all = Promise.all(
        group.map(async (servidor, index) => {
          let hasFailed = false;
          let candidate: Candidate | null = null;
          try {
            const enlace = await orNull(links[index], (error) => {
              hasFailed = true;
              unresolved.push({ error, fuente: servidor });
            });
            if (enlace && canUse(enlace)) {
              candidate = { servidor, enlace, medidas: null, failure: null, looks: "episodio" };
              const options = { signal: stopped, timeoutMs: measureTimeoutMs };
              await measureInto(candidate, measure(enlace, options));
            }
          } catch (error) {
            if (!(error instanceof VerificationNeededError)) throw error;
            // Solo se espera al Usuario si nadie más lo da.
            asked = { cause: { name: "verification", sitio: servidor.sitio }, url: error.url };
            hasFailed = true;
          }
          // Otro ya detuvo la comparación.
          stopped.throwIfAborted();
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
        return { found: rank(good), rest };
      }
      const candidates = onlyEpisodios(found.filter((one) => one !== null));
      noteFailures(unresolved);
      if (isAwaited) await settle(unresolved);
      if (!isCompared) return { found: rank(candidates), rest: [] };
      lower.push(...candidates.filter((one) => !good.includes(one)));
      return { found: rank(good), rest: [] };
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
    // Si a alguno le quedan reintentos, se vuelve a medir en el siguiente.
    if (!pending.some(({ servidor }) => hasRetries(servidor))) {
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
    const fallos = pending.flatMap(({ failure, servidor }) =>
      failure ? [{ error: failure, fuente: servidor }] : [],
    );
    noteFailures(fallos);
    await settle(fallos);
    return rank(onlyEpisodios(candidates));
  }

  /** Lo que dio cada Sitio. Se abre una sola vez. */
  const abiertos = new Map<SitioId, Apertura>();
  async function openOnce(sitio: SitioId): Promise<Apertura> {
    const known = abiertos.get(sitio);
    if (known) return known;
    const [opened] = await Promise.allSettled([open(sitio)]);
    signal.throwIfAborted();
    let apertura: Apertura = { status: "closed" };
    if (opened.status === "fulfilled") apertura = opened.value;
    else {
      const { reason } = opened;
      if (!(reason instanceof TransientEnlaceError)) throw reason;
      const fallos = [{ error: reason, fuente: sitio }];
      noteFailures(fallos);
      await settle(fallos);
    }
    abiertos.set(sitio, apertura);
    return apertura;
  }

  /** Los de los pasos que se comparan que no dieron 1080p. */
  const lower: Candidate[] = [];
  /** Los que solo se bajan si nadie da otro. */
  const doubtful: Candidate[] = [];
  /** Un reproductor pidió la verificación. */
  let asked: Espera | null = null;

  /** Los de un grupo, hasta que no quede ninguno por probar. */
  async function* tryAll(group: Group): AsyncGenerator<FoundEnlace, void> {
    // Los que no se comparan van detrás de lo que ya se sabe.
    if (!group.isCompared) yield* settleComparison();
    const { found, rest } = await tryGroup(group);
    yield* found;
    if (rest.length > 0) yield* tryAll({ ...group, servidores: rest });
  }

  /** Ya no queda nada que comparar: lo que dio menos y, si nada sirvió, el Usuario. */
  async function* settleComparison() {
    yield* await settleForLower();
    if (asked) throw new ApartadoError([asked]);
  }

  /** Lo que seguro que es el Episodio, en el orden en que conviene. */
  async function* findEpisodios(): AsyncGenerator<FoundEnlace, void> {
    /** El que se retoma, si sigue ahí. Los pasos ya no lo repiten. */
    let resumed: ServidorDeSitio | undefined;
    if (resume) {
      const apertura = await openOnce(resume.sitio);
      if (apertura.status === "open") resumed = apertura.servidores.find(resume.isIt);
      if (resumed) yield* tryAll({ servidores: [resumed], isCompared: false, isAwaited: true });
    }
    /** Lo que le falta por hacer al Usuario en cada Sitio, en el orden en que se usan. */
    const esperas = new Map<SitioId, Espera>();
    for (const [index, paso] of descargaPasos.entries()) {
      const { sitio, isLastResort } = paso;
      if (isLastResort) yield* settleComparison();
      const apertura = await openOnce(sitio);
      if (apertura.status === "blocked") {
        yield* await settleForLower();
        esperas.set(sitio, apertura.espera);
        const hasRespaldo = descargaPasos.slice(index).some((other) => other.sitio !== sitio);
        if (sitio !== sitioPrincipal.id || !hasRespaldo)
          throw new ApartadoError([...esperas.values()]);
      }
      if (apertura.status !== "open") continue;
      for (const group of groupsOf(paso, apertura.servidores, resumed)) yield* tryAll(group);
    }
    yield* settleComparison();
  }

  /** Todo lo que se puede bajar. Lo siguiente no se busca hasta que se pide. */
  async function* findAll(): AsyncGenerator<FoundEnlace, void> {
    let waiting: ApartadoError | null = null;
    try {
      yield* findEpisodios();
    } catch (error) {
      if (!(error instanceof ApartadoError)) throw error;
      waiting = error;
    }
    yield* rank(doubtful);
    if (waiting) throw waiting;
    if (!lastFailure) return;
    onRetry(noted.map(({ fuente }) => fuente).filter((fuente) => hasRetries(fuente)));
    throw lastFailure;
  }

  const all = findAll();
  let given: FoundEnlace | null = null;
  return {
    /** El último que dio falló, quizá solo por ahora. Falla si toca esperarlo en vez de seguir con otro. */
    async failed(error: TransientEnlaceError) {
      const fallos = given ? [{ error, fuente: given.servidor }] : [];
      await settle(fallos);
      lastFailure = error;
      noted.push(...fallos);
    },

    /**
     * El mejor enlace de los Servidores que quedan, o `null` si ninguno da uno que se pueda usar. Falla
     * si alguno podría darlo después, y con `ApartadoError` si hace falta el Usuario.
     * Volver a pedirlo descarta el anterior, que no sirvió.
     */
    async best(): Promise<FoundEnlace | null> {
      given = (await all.next()).value ?? null;
      return given;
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

/** Unos Servidores del mismo Sitio que se prueban a la vez. */
interface Group {
  servidores: ServidorDeSitio[];
  /** Con menos de 1080p no basta: hay que ver qué dan los siguientes que también se comparan. */
  isCompared: boolean;
  /** Si no da su enlace, quizá solo por ahora, toca esperarlo antes que seguir. */
  isAwaited: boolean;
}

/** Los Servidores de un Sitio que tocan en un paso suyo, sin el que se retomó. */
function groupsOf(
  paso: DescargaPaso,
  servidores: ServidorDeSitio[],
  resumed: ServidorDeSitio | undefined,
): Group[] {
  const { sitio, isLastResort = false } = paso;
  const kind = { isCompared: !isLastResort, isAwaited: !isLastResort };
  const left = servidores.filter((servidor) => servidor !== resumed);
  if (paso.servidores !== "others") {
    const found = servidoresOf(paso, left);
    return found.length > 0 ? [{ servidores: found, ...kind }] : [];
  }
  const deSitio = descargaPasos.filter((other) => other.sitio === sitio);
  const named = new Set(deSitio.flatMap((other) => servidoresOf(other, left)));
  return left.filter((one) => !named.has(one)).map((one) => ({ servidores: [one], ...kind }));
}

/** Los que nombra un paso, en su orden, y después los propios del Sitio, si también son suyos. */
function servidoresOf({ servidores: names, hasOwn = false }: DescargaPaso, all: ServidorDeSitio[]) {
  if (names === "others") return [];
  const named = names.flatMap((name) =>
    all.filter((one) => servidorKey(one.name) === servidorKey(name)),
  );
  return hasOwn
    ? [...named, ...all.filter((one) => one.tab !== null && !named.includes(one))]
    : named;
}
