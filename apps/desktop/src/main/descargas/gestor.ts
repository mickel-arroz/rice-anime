import type {
  DescargaEnCurso,
  DescargaStage,
  EpisodioDescarga,
  EpisodioRef,
  Fallo,
  FalloReason,
  WaitCause,
} from "../../shared/descargas.ts";
import { isSameEpisodio } from "../../shared/descargas.ts";
import type { DescargaOutcome, Descargar, Waiting } from "./descargar.ts";
import type { EpisodioPorBajar } from "./intento.ts";

/** Cada cuánto se cuenta el avance. */
const progressMs = 500;
/** La velocidad es la de este último rato. */
const speedWindowMs = 5000;

export interface Esperas {
  /** Lo que se espera antes de cada reintento automático. Son tantos como esperas. */
  retryMs: readonly number[];
  /** Con la cola parada, cada cuánto se mira si ya se arregló. */
  recheckMs: number;
}
const usualEsperas: Esperas = { retryMs: [10_000, 40_000, 120_000], recheckMs: 30_000 };

/** Los que no cambian por esperar unos segundos: hace falta que el Usuario haga algo. */
const lasting: readonly FalloReason[] = ["foreign-file", "path-too-long"];

/** Cómo terminó una Descarga, ya sin más intentos. */
export type DescargaFinal = Extract<
  DescargaOutcome,
  { status: "completed" | "failed" | "cancelled" }
>;

/** Lo que tiene parada a la cola y solo arregla el Usuario. */
export type NoticedCause = Exclude<WaitCause, { name: "no-internet" }>;

interface GestorOptions {
  descargar: Descargar;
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
}

interface Current {
  state: DescargaEnCurso;
  controller: AbortController;
  /** La canceló el Usuario. Si no, se detuvo porque ya no toca. */
  isCancelled: boolean;
}

/** La cola de Descargas de un Usuario: hace una a la vez, en orden, y dice cómo va. */
export function createGestor(options: GestorOptions) {
  const { descargar, onChange, onProgress, onFinished, onWaiting } = options;
  const { retryMs, recheckMs } = options.esperas ?? usualEsperas;
  let queue: EpisodioPorBajar[] = [];
  let current: Current | null = null;
  let isWorking = false;
  /** Se cumple cuando no queda nada en marcha. */
  let working = Promise.resolve();
  /** La app se cierra: no empieza ninguna más. */
  let isStopped = false;
  /** Adelanta la comprobación de lo que tiene parada a la cola. */
  let recheckNow = () => {};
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

  /** Todos los intentos de una Descarga. Esperar a que se arregle la cola no gasta ninguno. */
  async function tryAll(episodio: EpisodioPorBajar, signal: AbortSignal, report: ReportStage) {
    const intentar = descargar(episodio);
    for (let attempts = 1; ; ) {
      report({ name: "resolving", servidor: null });
      const isLast = attempts > retryMs.length;
      const outcome = await intentar({ signal, onStage: report, isLast });
      if (signal.aborted) return { outcome, attempts };
      if (outcome.status === "waiting") {
        await untilFixed(outcome, signal, report);
        continue;
      }
      const wait = retryMs[attempts - 1];
      if (outcome.status !== "failed" || wait === undefined || isLasting(outcome.fallo)) {
        return { outcome, attempts };
      }
      report({
        name: "retrying",
        fallo: outcome.fallo,
        retry: attempts,
        retries: retryMs.length,
        at: new Date(Date.now() + wait).toISOString(),
      });
      await sleep(wait, signal);
      if (signal.aborted) return { outcome, attempts };
      attempts++;
    }
  }

  async function run({ isAgain, ...episodio }: EpisodioPorBajar) {
    const startedAt = new Date();
    const controller = new AbortController();
    const { signal } = controller;
    const doing: Current = {
      state: { ...episodio, stage: { name: "resolving", servidor: null } },
      controller,
      isCancelled: false,
    };
    current = doing;
    const reporter = createStageReporter((stage) => {
      if (signal.aborted) return;
      doing.state = { ...episodio, stage };
      if (stage.name === "downloading") onProgress(doing.state);
      else onChange();
    });
    const { outcome, attempts } = await tryAll({ ...episodio, isAgain }, signal, reporter.report);
    reporter.stop();
    const final = finalOf(outcome, doing);
    if (final) {
      queue = queue.filter((one) => !isSameEpisodio(one, episodio));
      warned.clear();
      try {
        onFinished(episodio, final, { startedAt, attempts });
      } catch (error) {
        // Las demás no tienen la culpa.
        console.error("No se pudo contar cómo terminó una Descarga:", error);
      }
    }
    current = null;
    onChange();
  }

  async function runAll() {
    isWorking = true;
    for (let [next] = queue; next; [next] = queue) await run(next);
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

  /** Lo que hay que bajar, en orden. Detiene la que está en curso si ya no toca. */
  function setQueue(next: EpisodioPorBajar[]) {
    if (isStopped) return;
    queue = next;
    const doing = current;
    if (doing && !next.some((one) => isSameEpisodio(one, doing.state))) doing.controller.abort();
    resume();
  }

  return {
    getCurrent(): DescargaEnCurso | null {
      if (!current) return null;
      const { state, controller, isCancelled } = current;
      return controller.signal.aborted && !isCancelled ? null : state;
    },

    setQueue,
    resume,

    /** Detiene la que está en curso y no empieza más. Termina cuando ya soltó su archivo. */
    async stop() {
      setQueue([]);
      isStopped = true;
      await working;
    },

    /** Cancela la que está en curso, si es esa. */
    cancel(episodio: EpisodioRef) {
      if (!current || current.controller.signal.aborted || !isSameEpisodio(current.state, episodio))
        return;
      current.isCancelled = true;
      current.controller.abort();
    },
  };
}

type ReportStage = (stage: DescargaStage) => void;

const isLasting = ({ reason }: Fallo) => lasting.includes(reason);

/** Cómo queda registrada, o `null` si no terminó: quien la detuvo ya no la quiere. */
function finalOf(outcome: DescargaOutcome, { controller, isCancelled }: Current) {
  if (!controller.signal.aborted) {
    return outcome.status === "completed" || outcome.status === "failed" ? outcome : null;
  }
  if (!isCancelled) return null;
  // Pudo terminar justo a la vez: el archivo ya está en su sitio.
  return outcome.status === "completed" ? outcome : ({ status: "cancelled" } as const);
}

/** Espera ese tiempo, o hasta que se detenga. */
function sleep(ms: number, signal: AbortSignal) {
  const { promise, resolve } = Promise.withResolvers<void>();
  const done = () => {
    clearTimeout(timer);
    signal.removeEventListener("abort", done);
    resolve();
  };
  const timer = setTimeout(done, ms);
  signal.addEventListener("abort", done, { once: true });
  if (signal.aborted) done();
  return promise;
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
    samples = samples.filter((sample) => at - sample.at <= speedWindowMs);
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
        const wait = reportedAt + progressMs - performance.now();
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
