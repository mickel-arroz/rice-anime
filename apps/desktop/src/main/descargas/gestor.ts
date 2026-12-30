import {
  colaRecheckMs,
  descargaProgressMs,
  descargaRetryMs,
  descargaSpeedWindowMs,
  type SitioId,
} from "@rice-anime/shared";
import type {
  DescargaEnCurso,
  DescargaStage,
  EpisodioDescarga,
  EpisodioRef,
  Fallo,
  FalloReason,
  WaitCause,
} from "../../shared/descargas.ts";
import { isSameEpisodio, keyOf } from "../../shared/descargas.ts";
import { sleep } from "../sleep.ts";
import type { Apartada, DescargaOutcome, Descargar, Intentar, Waiting } from "./descargar.ts";
import type { FindFicha } from "./episodio-en-sitios.ts";
import type { EpisodioPorBajar } from "./intento.ts";

export interface Esperas {
  /** Lo que se espera antes de cada reintento automático con lo mismo. Son tantos como esperas. */
  retryMs: readonly number[];
  /** Con la cola parada, cada cuánto se mira si ya se arregló. */
  recheckMs: number;
}
const usualEsperas: Esperas = { retryMs: descargaRetryMs, recheckMs: colaRecheckMs };

/** Los que no cambian por esperar unos segundos: les hace falta el Usuario, o que el Sitio suba algo. */
const lasting: readonly FalloReason[] = ["foreign-file", "path-too-long", "dubbed-only"];
const isLasting = ({ reason, sitios }: Fallo) =>
  lasting.includes(reason) ||
  // Ningún Sitio tiene el Episodio.
  (reason === "no-link" && sitios.length > 0 && sitios.every(({ found }) => found === "missing"));

/** Cómo terminó una Descarga, ya sin más intentos. */
export type DescargaFinal = Extract<
  DescargaOutcome,
  { status: "completed" | "failed" | "cancelled" }
>;

/** Lo que tiene parada a la cola y solo arregla el Usuario. */
export type NoticedCause = Exclude<WaitCause, { name: "no-internet" }>;

interface GestorOptions {
  descargar: Descargar;
  findFicha: FindFicha;
  esperas?: Esperas | undefined;
  onChange(): void;
  /** Cuánto lleva la que está bajando. */
  onProgress(current: DescargaEnCurso): void;
  /** Terminó. Se avisa antes de empezar la siguiente. */
  onFinished(
    episodio: EpisodioDescarga,
    final: DescargaFinal,
    more: { startedAt: Date; attempts: number },
  ): void;
  /**
   * La cola quedó parada, y le toca al Usuario arreglarlo. Se avisa una vez por cada causa, hasta que
   * termine alguna Descarga.
   */
  onWaiting(cause: NoticedCause): void;
  /** Un Episodio quedó aparte. También cada vez que se vuelve a probar y sigue igual. */
  onApart(episodio: Aparte): void;
}

/** Un Episodio de la cola que está aparte, y por qué. */
export interface Aparte
  extends EpisodioDescarga,
    Pick<Apartada, "cause" | "enPrincipal" | "porElegir"> {}

/** Una Descarga que ya empezó. Si se aparta, después sigue con lo que ya sabía. */
interface Empezada {
  intentar: Intentar;
  startedAt: Date;
  attempts: number;
  /** El último intento falló, y el siguiente es un reintento: cuenta cuando empieza. */
  isRetrying: boolean;
}

interface Current {
  state: DescargaEnCurso;
  controller: AbortController;
  /** Por qué la detuvo el Usuario. `null` si sigue, o si se detuvo porque ya no toca. */
  stoppedBy: "cancel" | "pausa" | null;
  /** De qué Sitio está bajando el video. `null` si todavía lo busca, o si tiene que volver a buscarlo. */
  desde: SitioId | null;
}

/** La cola de Descargas de un Usuario: hace una a la vez, en orden, y dice cómo va. */
export function createGestor(options: GestorOptions) {
  const { descargar, findFicha, onChange, onProgress, onFinished, onWaiting, onApart } = options;
  const { retryMs, recheckMs } = options.esperas ?? usualEsperas;
  let queue: EpisodioPorBajar[] = [];
  /** Los de la cola que el Usuario puso en pausa. */
  let pausados: ReadonlySet<string> = new Set();
  let current: Current | null = null;
  let isWorking = false;
  /** Se cumple cuando no queda nada en marcha. */
  let working = Promise.resolve();
  /** La app se cierra: no empieza ninguna más. */
  let isStopped = false;
  /** Adelanta la comprobación de lo que tiene parada a la cola. */
  let recheckNow = () => {};
  /** Las de la cola que ya empezaron, por su Episodio. */
  const empezadas = new Map<string, Empezada>();
  /** Los de la cola que están aparte, y cómo dejar de esperar por ellos. */
  const apartados = new Map<
    string,
    Omit<Apartada, "status" | "untilSolved"> & { controller: AbortController }
  >();
  /** De qué causas ya se avisó. */
  const warned = new Set<WaitCause["name"]>();

  /** Espera a que se arregle lo que tiene parada a la cola. */
  async function untilFixed(waiting: Waiting, signal: AbortSignal, report: ReportStage) {
    const { saved, recheck } = waiting;
    let cause: WaitCause | null = waiting.cause;
    while (cause && !signal.aborted) {
      report({ name: "waiting", cause, saved });
      // Internet vuelve solo, y puede ir y venir.
      if (cause.name !== "no-internet" && !warned.has(cause.name)) {
        warned.add(cause.name);
        onWaiting(cause);
      }
      const asked = Promise.withResolvers<void>();
      recheckNow = asked.resolve;
      await Promise.race([asked.promise, sleep(recheckMs, signal)]);
      if (!signal.aborted) cause = await recheck();
    }
  }

  /**
   * Todos los intentos que le quedan a una Descarga. Esperar a que se arregle la cola no gasta ninguno, y
   * apartarla tampoco.
   */
  async function tryAll(empezada: Empezada, signal: AbortSignal, report: ReportStage) {
    while (true) {
      if (empezada.isRetrying) empezada.attempts++;
      empezada.isRetrying = false;
      report({ name: "resolving", probando: null });
      const outcome = await empezada.intentar({
        signal,
        onStage: report,
        maxRetries: retryMs.length,
        untilFixed: (waiting, stopped) => untilFixed(waiting, stopped, report),
      });
      if (signal.aborted) return outcome;
      if (outcome.status === "waiting") {
        await untilFixed(outcome, signal, report);
        continue;
      }
      if (outcome.status !== "failed" || outcome.retry === null) return outcome;
      const { fallo, retry } = outcome;
      const wait = retryMs[retry - 1];
      if (wait === undefined || isLasting(fallo)) return outcome;
      report({
        name: "retrying",
        fallo,
        retry,
        retries: retryMs.length,
        at: new Date(Date.now() + wait).toISOString(),
      });
      empezada.isRetrying = true;
      await sleep(wait, signal);
      if (signal.aborted) return outcome;
    }
  }

  /** Deja aparte a un Episodio. Cuando ya puede seguir, le llega otra vez su turno. */
  function setApart(episodio: EpisodioRef, { untilSolved, ...apartada }: Apartada) {
    const key = keyOf(episodio);
    const controller = new AbortController();
    const { signal } = controller;
    apartados.set(key, { ...apartada, controller });
    untilSolved(signal).then(
      () => {
        if (signal.aborted) return;
        apartados.delete(key);
        // Podía esperar además otra cosa.
        controller.abort();
        onChange();
        // Lo mismo puede soltar a varios: se espera a que estén todos, para seguir por el primero.
        setImmediate(work);
      },
      (error) => {
        if (!signal.aborted) console.error(`No se pudo esperar por ${key}:`, error);
      },
    );
  }

  async function run({ isAgain, ...episodio }: EpisodioPorBajar) {
    const key = keyOf(episodio);
    const empezada = empezadas.get(key) ?? {
      intentar: descargar({ ...episodio, isAgain }, findFicha),
      startedAt: new Date(),
      attempts: 1,
      isRetrying: false,
    };
    empezadas.set(key, empezada);
    const controller = new AbortController();
    const { signal } = controller;
    const doing: Current = {
      state: { ...episodio, stage: { name: "resolving", probando: null } },
      controller,
      stoppedBy: null,
      desde: null,
    };
    current = doing;
    const reporter = createStageReporter((stage) => {
      if (signal.aborted) return;
      doing.state = { ...episodio, stage };
      if (stage.name === "downloading") doing.desde = stage.origen.sitio;
      else if (stage.name === "resolving" || stage.name === "retrying") doing.desde = null;
      if (stage.name === "downloading") onProgress(doing.state);
      else onChange();
    });
    const outcome = await tryAll(empezada, signal, reporter.report);
    reporter.stop();
    if (outcome.status === "apart" && !signal.aborted) {
      const { cause, enPrincipal, porElegir } = outcome;
      setApart(episodio, outcome);
      onApart({ ...episodio, cause, enPrincipal, porElegir });
    }
    const final = finalOf(outcome, doing);
    if (final) {
      // Mientras bajaba pudo dejar de seguirse su Anime: se cuenta con lo último que se supo.
      const { startEpisodio } = queue.find((one) => isSameEpisodio(one, episodio)) ?? episodio;
      queue = queue.filter((one) => !isSameEpisodio(one, episodio));
      empezadas.delete(key);
      warned.clear();
      try {
        const { startedAt, attempts } = empezada;
        onFinished({ ...episodio, startEpisodio }, final, { startedAt, attempts });
      } catch (error) {
        // Las demás no tienen la culpa.
        console.error("No se pudo contar cómo terminó una Descarga:", error);
      }
    }
    current = null;
    onChange();
  }

  /** El primero que no está aparte ni en pausa. */
  const findNext = () =>
    queue.find((one) => !apartados.has(keyOf(one)) && !pausados.has(keyOf(one)));

  /** El Usuario detiene la que está en curso, si no se estaba deteniendo ya. */
  function stopCurrent(stoppedBy: NonNullable<Current["stoppedBy"]>) {
    if (!current || current.controller.signal.aborted) return;
    current.stoppedBy = stoppedBy;
    current.controller.abort();
  }

  async function runAll() {
    isWorking = true;
    for (let next = findNext(); next; next = findNext()) await run(next);
    isWorking = false;
  }

  function work() {
    if (!isWorking) working = runAll();
  }

  /** Vuelve a probar lo que esperaba. No adelanta los reintentos. */
  function resume() {
    recheckNow();
    work();
  }

  /** Lo que hay que bajar, en orden. Detiene la que está en curso si ya no toca o si está en pausa. */
  function setQueue(next: EpisodioPorBajar[], enPausa: EpisodioRef[] = []) {
    if (isStopped) return;
    queue = next;
    pausados = new Set(enPausa.map(keyOf));
    const keys = new Set(next.map(keyOf));
    for (const key of empezadas.keys()) if (!keys.has(key)) empezadas.delete(key);
    for (const [key, { controller }] of apartados) {
      if (keys.has(key)) continue;
      apartados.delete(key);
      controller.abort();
    }
    const doing = current;
    if (doing && !next.some((one) => isSameEpisodio(one, doing.state))) doing.controller.abort();
    if (doing && pausados.has(keyOf(doing.state))) stopCurrent("pausa");
    resume();
  }

  return {
    getCurrent(): DescargaEnCurso | null {
      if (!current) return null;
      const { state, controller, stoppedBy } = current;
      return controller.signal.aborted && stoppedBy !== "cancel" ? null : state;
    },

    /** De qué Sitio está bajando ya la que está en curso. */
    getDesde: (): SitioId | null => current?.desde ?? null,

    /** Los que están aparte, en el orden de la cola: los que esperan al Usuario y los que no tienen Sitio. */
    getAparte: (): Aparte[] =>
      queue.flatMap(({ isAgain: _, ...episodio }) => {
        const apartado = apartados.get(keyOf(episodio));
        if (!apartado) return [];
        const { cause, enPrincipal, porElegir } = apartado;
        return [{ ...episodio, cause, enPrincipal, porElegir }];
      }),

    setQueue,
    resume,

    /**
     * Vuelve a probar los apartados que cumplen `isWanted`, aunque el Usuario no haya hecho nada: quizá ya no
     * haga falta. No les gasta ningún intento.
     */
    retryApartados(isWanted: (apartado: Aparte) => boolean = () => true) {
      let isAny = false;
      for (const { isAgain: _, ...episodio } of queue) {
        const key = keyOf(episodio);
        const apartado = apartados.get(key);
        if (!apartado || !isWanted({ ...episodio, ...apartado })) continue;
        isAny = true;
        apartados.delete(key);
        apartado.controller.abort();
      }
      if (!isAny) return;
      onChange();
      work();
    },

    /** Detiene la que está en curso y no empieza más. Termina cuando ya soltó su archivo. */
    async stop() {
      setQueue([]);
      isStopped = true;
      await working;
    },

    /** Cancela la que está en curso, si es esa. */
    cancel(episodio: EpisodioRef) {
      if (current && isSameEpisodio(current.state, episodio)) stopCurrent("cancel");
    },

    /** La que está en curso vuelve a la cola, y sigue la primera que toque. */
    yieldCurrent: () => stopCurrent("pausa"),
  };
}

type ReportStage = (stage: DescargaStage) => void;

/** Cómo queda registrada, o `null` si no terminó: quien la detuvo ya no la quiere. */
function finalOf(outcome: DescargaOutcome, { controller, stoppedBy }: Current) {
  if (!controller.signal.aborted) {
    return outcome.status === "completed" || outcome.status === "failed" ? outcome : null;
  }
  if (stoppedBy === null) return null;
  // Pudo terminar justo a la vez: el archivo ya está en su sitio.
  if (outcome.status === "completed") return outcome;
  return stoppedBy === "cancel" ? ({ status: "cancelled" } as const) : null;
}

/**
 * Cuenta cada etapa, y el avance solo cada cierto tiempo y con su velocidad. No usa la hora, que puede
 * atrasarse y dejar el avance sin contar.
 */
function createStageReporter(onStage: (stage: DescargaStage) => void) {
  let samples: { at: number; bytes: number }[] = [];
  let reportedAt = Number.NEGATIVE_INFINITY;
  /** Lo que aún no se cuenta. Si el video deja de llegar, se cuenta igual. */
  let pending: NodeJS.Timeout | undefined;

  function reportProgress(stage: Extract<DescargaStage, { name: "downloading" }>) {
    const at = performance.now();
    reportedAt = at;
    samples = samples.filter((sample) => at - sample.at <= descargaSpeedWindowMs);
    samples.push({ at, bytes: stage.receivedBytes });
    const [first] = samples;
    const bytesPerSecond =
      first && at > first.at
        ? ((stage.receivedBytes - first.bytes) * 1000) / (at - first.at)
        : null;
    onStage({ ...stage, bytesPerSecond });
  }

  return {
    report(stage: DescargaStage) {
      clearTimeout(pending);
      if (stage.name === "downloading") {
        const wait = reportedAt + descargaProgressMs - performance.now();
        if (wait <= 0) reportProgress(stage);
        else pending = setTimeout(reportProgress, wait, stage);
        return;
      }
      samples = [];
      reportedAt = Number.NEGATIVE_INFINITY;
      onStage(stage);
    },
    stop: () => clearTimeout(pending),
  };
}
