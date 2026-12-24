import type { DescargaEnCurso, DescargaStage, EpisodioDescarga } from "../../shared/descargas.ts";
import type { DescargaOutcome, Descargar } from "./descargar.ts";

/** Cada cuánto se cuenta el avance: cada aviso viaja entero hasta la ventana. */
const progressMs = 500;
/** La velocidad es la de este último rato. */
const speedWindowMs = 5000;

export type DescargaCompletada = Extract<DescargaOutcome, { status: "completed" }>;

interface GestorOptions {
  descargar: Descargar;
  onChange(): void;
  /** Terminó bien. Se avisa antes de empezar la siguiente. */
  onCompleted(episodio: EpisodioDescarga, completada: DescargaCompletada, startedAt: Date): void;
}

const keyOf = ({ slug, number }: EpisodioDescarga) => `${slug}/${number}`;

/** La cola de Descargas de un Usuario: hace una a la vez, en orden, y dice cómo va. */
export function createGestor({ descargar, onChange, onCompleted }: GestorOptions) {
  let queue: EpisodioDescarga[] = [];
  let current: { state: DescargaEnCurso; controller: AbortController } | null = null;
  let isWorking = false;
  /** Algo impide seguir con cualquiera: se vuelve a probar con `resume`. */
  let isWaiting = false;
  /** Las que fallaron. No se repiten mientras la app siga abierta. */
  const failed = new Set<string>();

  async function run(episodio: EpisodioDescarga) {
    const startedAt = new Date();
    const controller = new AbortController();
    const { signal } = controller;
    const reporter = createStageReporter((stage) => {
      if (signal.aborted) return;
      current = { state: { ...episodio, stage }, controller };
      onChange();
    });
    reporter.report({ name: "resolving", servidor: null });
    const outcome = await descargar(episodio, { signal, onStage: reporter.report });
    reporter.stop();
    // Quien la detuvo ya no la quiere, aunque terminara justo a la vez.
    if (!signal.aborted) {
      queue = queue.filter((one) => keyOf(one) !== keyOf(episodio));
      if (outcome.status === "completed") onCompleted(episodio, outcome, startedAt);
      else if (outcome.status === "failed") failed.add(keyOf(episodio));
      else isWaiting = true;
    }
    current = null;
    onChange();
  }

  async function work() {
    if (isWorking) return;
    isWorking = true;
    const next = () =>
      isWaiting ? undefined : queue.find((episodio) => !failed.has(keyOf(episodio)));
    for (let episodio = next(); episodio; episodio = next()) await run(episodio);
    isWorking = false;
  }

  /** Vuelve a probar lo que esperaba. */
  function resume() {
    isWaiting = false;
    work();
  }

  return {
    getCurrent: () => (current?.controller.signal.aborted ? null : (current?.state ?? null)),

    /** Lo que hay que bajar, en orden. Detiene la que está en curso si ya no toca. */
    setQueue(next: EpisodioDescarga[]) {
      queue = next;
      const doing = current && keyOf(current.state);
      if (doing && !next.some((episodio) => keyOf(episodio) === doing)) current?.controller.abort();
      resume();
    },
    resume,
  };
}

/** Cuenta cada etapa, y el avance solo cada cierto tiempo y con su velocidad. */
function createStageReporter(onStage: (stage: DescargaStage) => void) {
  let samples: { at: number; bytes: number }[] = [];
  let reportedAt = Number.NEGATIVE_INFINITY;
  /** Lo que aún no se cuenta. Si el video deja de llegar, se cuenta igual. */
  let pending: NodeJS.Timeout | undefined;

  function reportProgress(stage: Extract<DescargaStage, { name: "downloading" }>) {
    const at = Date.now();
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
        const wait = reportedAt + progressMs - Date.now();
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
