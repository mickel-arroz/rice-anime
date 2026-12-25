import {
  type FichaRef,
  type RevisionFicha,
  type RevisionStatus,
  revisionCheckMs,
  revisionFollowMs,
  revisionPauseMs,
  revisionStopMs,
  revisionTickMs,
  revisionVerificationMs,
  sitioDeRevision,
} from "@rice-anime/shared";
import type { RevisionRunning, RevisionState } from "../shared/revision.ts";
import type { SitioReading } from "../shared/sitios.ts";
import { createRevisionApi, isLockLost } from "./revision-api.ts";
import type { Session, SignedInSession } from "./session.ts";
import type { ReadOptions } from "./sitios/browser.ts";
import type { SitioReader } from "./sitios/sitio-reader.ts";

export interface RevisionOptions extends Pick<Session, "request"> {
  reader: Pick<SitioReader, "readAnime" | "readUltimosAgregados">;
  /** Si al Sitio le falta la Verificación anti-bots. Sus cambios van a `verificationChanged`. */
  needsVerification(): boolean;
  /** El Catálogo ya tiene Episodios de esa Ficha que antes no tenía. */
  onEpisodiosSaved(ficha: FichaRef): void;
  /** Hay una lista nueva de Últimos agregados, y sus Episodios están en el Catálogo. */
  onUltimosSaved(): void;
  /** Este Dispositivo completó una Revisión. */
  onCompleted(): void;
  /** Otro Dispositivo completó una Revisión, o subió los Últimos agregados de una. */
  onRevisedElsewhere(): void;
  /** `null` mientras no se sepa. */
  onChange(state: RevisionState | null): void;
}

export type Revision = ReturnType<typeof createRevision>;

type CancelledBy = RevisionState["cancelledBy"];

/** Por qué terminó una ejecución antes de tiempo. */
type StopReason = "stopped" | Exclude<CancelledBy, null>;

class RevisionStopped extends Error {
  override name = "RevisionStopped";
  readonly reason: StopReason;

  constructor(reason: StopReason) {
    super(`La Revisión se canceló: ${reason}`);
    this.reason = reason;
  }
}

/** Una visita al Sitio. Su lectura tiene que hacer caso a las opciones. */
type Visit = <T>(read: (options: ReadOptions) => Promise<SitioReading<T>>) => Promise<T>;

/**
 * La Revisión automática: con la app abierta comprueba si toca y, si este Dispositivo consigue el
 * candado, lee en el Sitio los Últimos agregados y cada Ficha seguida, y sube lo nuevo. Nunca hay dos ejecuciones a la vez.
 */
export function createRevision(options: RevisionOptions) {
  const { reader, needsVerification } = options;
  const { onEpisodiosSaved, onUltimosSaved, onCompleted, onRevisedElsewhere, onChange } = options;
  const api = createRevisionApi(options.request);

  let state: RevisionState | null = null;
  /** Lo último que se conoce, con las horas de la API. `null` si aún no se sabe nada. */
  let known: Pick<RevisionStatus, "lastCompletedAt" | "ultimosAt"> | null = null;
  /** `null` hasta la primera comprobación de la sesión. */
  let offline: boolean | null = null;
  /** No empieza otra: se está cerrando la sesión, o la app. */
  let stopped = false;
  /** Salió el Usuario: lo que termine después ya no se muestra ni se avisa. */
  let isDisposed = false;
  let current: { controller: AbortController; ended: Promise<void> } | null = null;
  /** La última ejecución se cortó porque falló la API. */
  let apiFailed = false;
  let checkedAt = 0;
  let followedAt = 0;

  const setState = (next: RevisionState | null) => {
    if (isDisposed) return;
    state = next;
    onChange(next);
  };

  /** Muestra lo que dijo la API. De una Revisión de aquí, por dónde va solo lo sabe la ejecución. */
  function show(status: RevisionStatus, cancelledBy: CancelledBy, here?: RevisionRunning) {
    // El reloj de este Dispositivo puede estar mal: lo que cuenta es cuánto hace, y cuánto falta.
    const drift = Date.now() - Date.parse(status.now);
    const toLocal = (time: string | null) =>
      time && new Date(Date.parse(time) + drift).toISOString();
    known = status;
    setState({
      lastCompletedAt: toLocal(status.lastCompletedAt),
      nextAt: toLocal(status.nextAt),
      running: here ?? (status.running === "elsewhere" ? { by: "elsewhere" } : null),
      cancelledBy,
    });
  }

  /** Lo que canceló la última. */
  const cancelledBy = (): CancelledBy => state?.cancelledBy ?? null;

  /** Lo que queda dicho al terminar una ejecución. Un corte ajeno al Sitio no cambia lo que se sabía. */
  function cancelledByAfter(reason: StopReason | "completed" | "failed"): CancelledBy {
    if (reason === "completed") return null;
    // Pudo resolverse mientras se cancelaba.
    if (reason === "verification" && !needsVerification()) return null;
    return reason === "stopped" || reason === "failed" ? cancelledBy() : reason;
  }

  /** Muestra lo que dijo la API, que puede traer lo que hicieron otros Dispositivos. */
  function showOthers(status: RevisionStatus, here?: RevisionRunning) {
    const isRevised = known !== null && known.lastCompletedAt !== status.lastCompletedAt;
    const hasUltimos = known !== null && known.ultimosAt !== status.ultimosAt;
    show(status, isRevised ? null : cancelledBy(), here);
    if (isRevised || hasUltimos) onRevisedElsewhere();
  }

  /** ¿Puede haber una Revisión? Antes nadie puede empezarla, así que no hay nada que preguntar. */
  const isDue = () => !state?.nextAt || Date.parse(state.nextAt) <= Date.now();

  /** Comprueba si toca y, si toca, revisa. Si ya hay una ejecución no empieza otra. */
  function check() {
    if (offline === null || stopped || current) return;
    const controller = new AbortController();
    const ended = run(controller.signal)
      .catch((error: unknown) => {
        console.error("No se pudo comprobar la Revisión:", error);
        apiFailed = true;
        // No se sabe cómo quedó en la API, pero aquí ya no se está revisando.
        if (state?.running?.by === "here") setState({ ...state, running: null });
        return false;
      })
      .then((retry) => {
        current = null;
        checkedAt = Date.now();
        // La sesión pudo cambiar mientras esta terminaba.
        if (retry || controller.signal.aborted) check();
      });
    current = { controller, ended };
  }

  /** Una ejecución. Devuelve si hay que repetirla ya. */
  async function run(signal: AbortSignal): Promise<boolean> {
    apiFailed = false;
    let { status, fichas } = await api.takeLock();
    if (!fichas && status.running === "here") {
      // Quedó tomado de una ejecución que se cortó, por ejemplo porque se apagó la computadora.
      await api.end("cancelled");
      ({ status, fichas } = await api.takeLock());
    }
    if (!fichas) {
      if (!signal.aborted) showOthers(status);
      return false;
    }

    let reason: StopReason | "completed" | "failed" = "completed";
    try {
      await review(fichas, status, signal);
    } catch (error) {
      reason = error instanceof RevisionStopped ? error.reason : "failed";
      if (reason === "failed") console.error("La Revisión se interrumpió:", error);
      if (isLockLost(error)) {
        showOthers(await api.getStatus());
        return false;
      }
    }
    apiFailed = reason === "failed";
    const isMissed = reason === "verification";
    try {
      const ended = await api.end(reason === "completed" ? "completed" : "cancelled");
      show(ended, cancelledByAfter(reason));
      if (reason === "completed") onCompleted();
    } catch (error) {
      // No se sabe cómo quedó en la API, pero sí por qué se canceló: si faltó la verificación, al
      // pasarla hay que reintentarla igual.
      console.error("No se pudo terminar la Revisión:", error);
      apiFailed = true;
      if (state) {
        const next = reason === "completed" ? state.cancelledBy : cancelledByAfter(reason);
        setState({ ...state, running: null, cancelledBy: next });
      }
    }
    // La verificación pudo resolverse mientras se cancelaba.
    return isMissed && !needsVerification();
  }

  /** Lee en el Sitio los Últimos agregados y las Fichas, y los sube. Falla si hay que cancelar. */
  async function review(all: RevisionFicha[], status: RevisionStatus, signal: AbortSignal) {
    // Las de otro Sitio las conserva la API, pero aquí todavía no se leen.
    const fichas = all.filter(({ sitio }) => sitio === sitioDeRevision.id);
    // El Usuario ya sabe que falta la verificación: solo se prueba si el Sitio la sigue pidiendo,
    // sin retener el candado, que otro Dispositivo puede aprovechar.
    const isProbe = cancelledBy() === "verification";
    const visit = createVisits(signal);
    const pending = fichas.filter(({ alreadyRevised }) => !alreadyRevised);
    let read = fichas.length - pending.length;
    const progress = (): RevisionRunning => ({ by: "here", read, total: fichas.length });

    if (signal.aborted) throw new RevisionStopped("stopped");
    showOthers(status, progress());
    // Lo primero: si la Revisión se cancela después, la lista ya quedó al día.
    const ultimos = await visit((options) =>
      reader.readUltimosAgregados(isProbe ? { ...options, verificationMs: 0 } : options),
    );
    await api.saveUltimosAgregados(ultimos);
    onUltimosSaved();
    for (const { listed, ...ficha } of pending) {
      const leido = await visit((options) =>
        reader.readAnime(ficha, { known: listed, ...options }),
      );
      // El Sitio puede haber quitado un Anime: no es un fallo, y los demás siguen.
      if (leido) {
        await api.saveFicha(ficha, leido);
        if (leido.episodios.length > 0) onEpisodiosSaved(ficha);
      }
      read++;
      if (state && !signal.aborted) {
        setState({ ...state, running: progress() });
      }
    }
  }

  /** Mira si otro Dispositivo ya terminó de revisar. */
  async function follow() {
    followedAt = Date.now();
    const status = await api.getStatus().catch(() => null);
    if (status && !current) showOthers(status);
  }

  const timer = setInterval(() => {
    if (offline === null || stopped || current) return;
    if (isDue() && Date.now() - checkedAt >= revisionCheckMs) check();
    else if (state?.running && Date.now() - followedAt >= revisionFollowMs) follow();
  }, revisionTickMs);

  return {
    /** `null` si todavía no se sabe. */
    getState: () => state,

    /** Empieza con la primera comprobación de la sesión. */
    sessionChecked(session: Pick<SignedInSession, "offline">) {
      const isFirst = offline === null;
      const isBack = offline === true && !session.offline;
      offline = session.offline;
      // Al volver la conexión se retoma lo que se cortó, sin esperar a la siguiente comprobación.
      if (isFirst || (isBack && apiFailed)) check();
    },

    /** Abandona la ejecución en curso. Para soltar el candado, antes hay que llamar a `stop`. */
    dispose() {
      if (state) setState(null);
      isDisposed = true;
      stopped = true;
      clearInterval(timer);
      current?.controller.abort();
    },

    /**
     * La verificación hace falta, o dejó de hacer falta. Si se resolvió cuando la Revisión ya se
     * había cancelado por ella, deja de contar y se reintenta en ese momento.
     */
    verificationChanged() {
      if (state?.cancelledBy !== "verification" || needsVerification()) return;
      setState({ ...state, cancelledBy: null });
      check();
    },

    isRunning: () => current !== null,

    /**
     * Detiene la Revisión en curso y suelta el candado, si la API responde pronto. Después no
     * empieza otra.
     */
    async stop() {
      stopped = true;
      if (!current) return;
      current.controller.abort();
      await Promise.race([current.ended, sleep(revisionStopMs)]);
    },
  };
}

/**
 * Visita el Sitio, una página tras otra, con pausas. Falla si una no se pudo leer. Si hace falta la
 * verificación notifica al Usuario, aunque ya hiciera falta, y lo espera hasta el límite.
 */
function createVisits(signal: AbortSignal): Visit {
  let isFirst = true;
  return async (read) => {
    if (!isFirst) await sleep(revisionPauseMs, signal);
    isFirst = false;
    if (signal.aborted) throw new RevisionStopped("stopped");

    const reading = await read({
      signal,
      verificationMs: revisionVerificationMs,
      notifyAgain: true,
    });
    if (reading.status === "read") return reading.value;
    throw new RevisionStopped(reading.status === "cancelled" ? "stopped" : reading.status);
  };
}

/** Espera ese tiempo, o hasta que se cancele. */
function sleep(ms: number, signal?: AbortSignal) {
  const { promise, resolve } = Promise.withResolvers<void>();
  const timer = setTimeout(resolve, ms);
  const onAbort = () => resolve();
  if (signal?.aborted) onAbort();
  signal?.addEventListener("abort", onAbort, { once: true });
  return promise.finally(() => {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  });
}
