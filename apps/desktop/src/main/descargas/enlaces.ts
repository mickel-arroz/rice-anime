import {
  type DescargaPaso,
  descargaPasosOf,
  enoughResolution,
  type FichaRef,
  goodMarginMs,
  goodResolution,
  lastMeasureTimeoutMs,
  maxAdSeconds,
  maxDoubtfulSeconds,
  measureTimeoutMs,
  remeasureMs,
  type Sitio,
  type SitioId,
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
  /** Los Sitios que se usan, por prioridad. */
  activos: readonly Sitio[];
  /**
   * Abre un Sitio, cuando le toca: uno que no hace falta ni se visita. Falla con
   * `TransientEnlaceError` si puede ser solo por ahora.
   */
  open(sitio: SitioId): Promise<Apertura>;
  /** Los que se le piden de una vez son del mismo Sitio. */
  resolve(servidores: ServidorDeSitio[], signal: AbortSignal): Promise<EnlaceDirecto | null>[];
  measure: Measure;
  /** Si se sabe descargar. */
  canUse(enlace: EnlaceDirecto): boolean;
  signal: AbortSignal;
  /**
   * Empieza a probar esos Servidores a la vez. `conMenos`: los Sitios que ya dieron un video, pero no se sabe si
   * a 1080p.
   */
  onTry(servidores: ServidorDeSitio[], conMenos: SitioId[]): void;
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

const reaches = (resolution: Resolution | null | undefined, wanted: Resolution) =>
  Boolean(resolution && (resolution.width >= wanted.width || resolution.height >= wanted.height));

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
  /** Si su medida falla por ahora, toca esperarla antes que conformarse. */
  isAwaited: boolean;
  /** Lo que parece, por lo que dura: `other` es un anuncio, o un aviso de que el video se eliminó. */
  looks: "episodio" | "doubtful" | "other";
}

const isGoodOne = (one: Candidate | null): one is Candidate =>
  one?.looks === "episodio" && reaches(one.medidas?.resolution, goodResolution);
const isEnough = ({ medidas }: Candidate) => reaches(medidas?.resolution, enoughResolution);

/**
 * Busca el Enlace directo de un Episodio. Aquí, y solo aquí, se decide de dónde se baja. Se pasa al siguiente
 * grupo solo si el anterior no dio nada, y dentro de cada uno manda el orden de los activos:
 * 1. 1080p en los Sitios libres.
 * 2. 720p en los Sitios libres.
 * 3. 1080p en los Sitios con verificación, que no se visitan hasta aquí.
 * 4. 720p en los Sitios con verificación.
 * 5. Cualquier video de menos calidad o sin medir, primero los de los libres.
 *
 * Además:
 * - Con 1080p no se sigue mirando. Los Servidores que casi nunca dan un enlace solo se prueban si los demás
 *   Servidores de esos Sitios no dieron uno suficiente.
 * - Una dirección que ya se probó en un Sitio no se prueba en otro.
 * - Lo que falla solo por ahora se intenta otra vez con el mismo. Sin más reintentos, se sigue con los demás.
 * - Lo que ya se encontró no espera al Usuario. Si no hay nada, se le espera antes de probar los que casi
 *   nunca dan un enlace en los Sitios con verificación.
 * - Un video de pocos minutos puede ser un aviso de que se eliminó, o un Episodio corto. Si nada lo aclara, va
 *   detrás de todos: solo se baja si nadie da otro.
 */
export function searchEnlaces(options: EnlaceSearchOptions) {
  const { activos, open, resolve, measure, canUse, signal, onTry, resume, hasInternet } = options;
  const { hasRetries, onRetry, longestOnPc } = options;
  const libres = activos.filter(({ isLibre }) => isLibre);
  const conVerificacion = activos.filter(({ isLibre }) => !isLibre);
  const orden = [...libres, ...conVerificacion].map(({ id }) => id);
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
   * Los enlaces de esos Servidores que ya se pueden usar, del mejor al peor, y los que quedan por probar si
   * ninguno sirve. Los que no bastan para dejar de mirar quedan en `lower`, hasta ver qué dan los siguientes.
   */
  async function tryGroup({ servidores: group, kind }: Group) {
    const isAwaited = kind !== "last-resort";
    /** Los que pidieron la verificación: esta vez no se vuelven a probar. */
    const asking = new Set<Servidor>();
    for (const { playerUrl, sitio } of group) {
      if (!probadas.has(playerUrl)) probadas.set(playerUrl, sitio);
    }
    const unresolved: Fallo[] = [];
    const found: (Candidate | null)[] = group.map(() => null);
    /** Los que ya dijeron, sin fallar, si tienen el video y cómo es. */
    const known = new Set<Servidor>();
    const foundGood = Promise.withResolvers<void>();
    const stop = new AbortController();
    const stopped = AbortSignal.any([signal, stop.signal]);
    onTry(group, [...new Set(lower.map(({ servidor }) => servidor.sitio))]);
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
              candidate = {
                ...{ servidor, enlace, isAwaited },
                ...{ medidas: null, failure: null, looks: "episodio" },
              };
              const options = { signal: stopped, timeoutMs: measureTimeoutMs };
              await measureInto(candidate, measure(enlace, options));
            }
          } catch (error) {
            if (!(error instanceof VerificationNeededError)) throw error;
            // Solo se espera al Usuario si nadie más lo da.
            const { sitio } = servidor;
            if (!esperas.has(sitio)) {
              esperas.set(sitio, { cause: { name: "verification", sitio }, url: error.url });
            }
            asking.add(servidor);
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
        const rest = group.filter(
          (servidor) => !asking.has(servidor) && !good.some((one) => one.servidor === servidor),
        );
        return { found: rank(good), rest };
      }
      const candidates = onlyEpisodios(found.filter((one) => one !== null));
      noteFailures(unresolved);
      if (isAwaited) await settle(unresolved);
      if (kind === "resumed") return { found: rank(candidates), rest: [] };
      const usable = kind === "last-resort" ? candidates.filter(isEnough) : good;
      lower.push(...candidates.filter((one) => !usable.includes(one)));
      return { found: rank(usable), rest: [] };
    } finally {
      // Si uno falla, los demás no siguen abiertos.
      stop.abort();
    }
  }

  /** Ya no queda con qué comparar estos, que dieron menos de 1080p o no se pudieron medir: del mejor al peor. */
  async function settleFor(candidates: Candidate[]): Promise<Candidate[]> {
    // Con uno solo no hay nada que comparar.
    const pending =
      candidates.length > 1
        ? candidates.filter(({ failure, isAwaited }) => failure && isAwaited)
        : [];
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
    return onlyEpisodios(candidates);
  }

  /** Todo lo que queda, sea como sea. */
  const settleForLower = async () => rank(await settleFor(lower.splice(0)));

  /** De los de esos Sitios, los suficientes. Si no hay ninguno, no se espera por los que fallaron. */
  async function settleForEnough(sitios: readonly Sitio[]) {
    const isOfThem = ({ servidor }: Candidate) => sitios.some(({ id }) => id === servidor.sitio);
    if (!lower.some((one) => isOfThem(one) && isEnough(one))) return [];
    const candidates = await settleFor(takeLower(isOfThem));
    lower.push(...candidates.filter((one) => !isEnough(one)));
    return rank(candidates.filter(isEnough));
  }
  function takeLower(isWanted: (one: Candidate) => boolean) {
    const taken = lower.filter(isWanted);
    lower.splice(0, lower.length, ...lower.filter((one) => !isWanted(one)));
    return taken;
  }

  /**
   * Del mejor al peor: primero los de 1080p, después los de 720p y después los demás. En cada grupo, por el
   * orden de los Sitios, y en el mismo Sitio, por su resolución y por el orden de los pasos.
   */
  const rank = (candidates: Candidate[]): FoundEnlace[] => {
    const levelOf = ({ medidas }: Candidate) =>
      [goodResolution, enoughResolution].filter((wanted) => reaches(medidas?.resolution, wanted))
        .length;
    return candidates
      .toSorted(
        (a, b) =>
          levelOf(b) - levelOf(a) ||
          orden.indexOf(a.servidor.sitio) - orden.indexOf(b.servidor.sitio) ||
          pixels(b.medidas?.resolution ?? null) - pixels(a.medidas?.resolution ?? null),
      )
      .map(({ servidor, enlace, medidas }) => ({
        ...{ servidor, enlace },
        resolution: medidas?.resolution ?? null,
      }));
  };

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

  /** Los que no bastaron para dejar de mirar. */
  const lower: Candidate[] = [];
  /** Los que solo se bajan si nadie da otro. */
  const doubtful: Candidate[] = [];
  /** Lo que le falta por hacer al Usuario en cada Sitio, en el orden en que se usan. */
  const esperas = new Map<SitioId, Espera>();
  /** Las direcciones que ya se probaron, y en qué Sitio. Repetidas en ese mismo, son reproductores distintos. */
  const probadas = new Map<string, SitioId>();

  /** Los de un grupo, hasta que no quede ninguno por probar. */
  async function* tryAll(group: Group): AsyncGenerator<FoundEnlace, void> {
    const { found, rest } = await tryGroup(group);
    yield* found;
    if (rest.length > 0) yield* tryAll({ ...group, servidores: rest });
  }

  /** Los Servidores de un Sitio que tocan en sus pasos normales, o en los que casi nunca dan un enlace. */
  async function* trySitio({ id }: Sitio, isLastResort: boolean) {
    const apertura = await openOnce(id);
    if (apertura.status === "blocked") esperas.set(id, apertura.espera);
    if (apertura.status !== "open") return;
    for (const paso of descargaPasosOf(id)) {
      if ((paso.isLastResort ?? false) !== isLastResort) continue;
      const left = apertura.servidores.filter(
        (one) => one !== resumed && (probadas.get(one.playerUrl) ?? id) === id,
      );
      for (const group of groupsOf(paso, id, left)) {
        if (isLastResort) yield* giveWhatThereIs();
        yield* tryAll(group);
      }
    }
  }

  /**
   * Antes de probar uno que casi nunca da un enlace, se usa lo que haya si ya es de un Sitio con verificación, y
   * si alguno de ellos espera al Usuario no se prueba nada más.
   */
  async function* giveWhatThereIs() {
    const isAsked = conVerificacion.some(({ id }) => esperas.has(id));
    const hasLower = conVerificacion.some(({ id }) =>
      lower.some(({ servidor }) => servidor.sitio === id),
    );
    if (isAsked || hasLower) yield* await settleForLower();
    if (isAsked) throw new ApartadoError([...esperas.values()]);
  }

  /** El que se retoma, si sigue ahí. Ya no se repite. */
  let resumed: ServidorDeSitio | undefined;

  /** Lo que seguro que es el Episodio, en el orden en que conviene. */
  async function* findEpisodios(): AsyncGenerator<FoundEnlace, void> {
    if (resume) {
      const apertura = await openOnce(resume.sitio);
      if (apertura.status === "open") resumed = apertura.servidores.find(resume.isIt);
      if (resumed) yield* tryAll({ servidores: [resumed], kind: "resumed" });
    }

    for (const sitio of libres) yield* trySitio(sitio, false);
    yield* await settleForEnough(libres);
    for (const sitio of libres) yield* trySitio(sitio, true);

    for (const sitio of conVerificacion) yield* trySitio(sitio, false);
    yield* await settleForEnough(conVerificacion);
    for (const sitio of conVerificacion) yield* trySitio(sitio, true);

    yield* await settleForLower();
    if (esperas.size > 0) throw new ApartadoError([...esperas.values()]);
  }

  /** Todo lo que se puede bajar. Lo siguiente no se busca hasta que se pide. */
  async function* findAll(): AsyncGenerator<FoundEnlace, void> {
    try {
      yield* findEpisodios();
    } catch (error) {
      if (error instanceof ApartadoError) yield* rank(doubtful);
      throw error;
    }
    yield* rank(doubtful);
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

/** Unos Servidores del mismo Sitio que se prueban a la vez. */
interface Group {
  servidores: ServidorDeSitio[];
  /**
   * - `resumed`: el que se retoma. Vale como sea, y si falla solo por ahora se le espera.
   * - `compared`: con menos de 1080p no basta, y hay que ver qué dan los siguientes. También se le espera.
   * - `last-resort`: casi nunca da un enlace. Con uno suficiente basta, y no se le espera.
   */
  kind: "resumed" | "compared" | "last-resort";
}

/** De esos Servidores de un Sitio, los que tocan en un paso suyo. */
function groupsOf(paso: DescargaPaso, sitio: SitioId, left: ServidorDeSitio[]): Group[] {
  const kind = paso.isLastResort ? "last-resort" : "compared";
  if (paso.servidores !== "others") {
    const found = servidoresOf(paso, left);
    return found.length > 0 ? [{ servidores: found, kind }] : [];
  }
  const named = new Set(descargaPasosOf(sitio).flatMap((other) => servidoresOf(other, left)));
  return left.filter((one) => !named.has(one)).map((one) => ({ servidores: [one], kind }));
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
