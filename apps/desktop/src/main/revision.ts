import {
  type RevisionStatus,
  revisionCheckMs,
  revisionFollowMs,
  revisionStopMs,
  revisionTickMs,
} from "@rice-anime/shared";
import type { RevisionRunning, RevisionState } from "../shared/revision.ts";
import type { NoDisponible } from "../shared/sitios.ts";
import { createRevisionApi, isLockLost } from "./revision-api.ts";
import { createEspera, type EsperaOptions } from "./revision-espera.ts";
import { createLectura, type LecturaOptions } from "./revision-lectura.ts";
import { RevisionStopped, type StopReason } from "./revision-visitas.ts";
import type { SignedInSession } from "./session.ts";
import { sleep } from "./sleep.ts";

export interface RevisionOptions
  extends Omit<LecturaOptions, "api" | "espera">,
    Pick<EsperaOptions, "hasInternet"> {
  /** Este Dispositivo completó una Revisión. */
  onCompleted(): void;
  /** Otro Dispositivo completó una Revisión (`isCompleted`), o solo subió otros Últimos agregados. */
  onRevisedElsewhere(change: { isCompleted: boolean }): void;
  /** Se terminó de leer lo que le faltó a la última, de un Sitio que volvió. */
  onPendienteRead(): void;
  /** `null` mientras no se sepa. */
  onChange(state: RevisionState | null): void;
}

export type Revision = ReturnType<typeof createRevision>;

/** Lo que dijo la API al pedirle el candado. `failed`: no lo dijo. */
type LockAnswer = "granted" | "denied" | "failed";

/** Cómo terminó una ejecución: hay que mirar otra vez si queda algo que hacer (`again`), o ya no. */
type Ended = "again" | "done";

/** Una ejecución. `answered` cuenta lo que dijo la API del candado. */
type Execution = (signal: AbortSignal, answered: (answer: LockAnswer) => void) => Promise<Ended>;

/**
 * La Revisión: con la app abierta comprueba si toca, o la pide el Usuario, y si este Dispositivo consigue
 * el candado, lee los Últimos agregados y cada Ficha seguida, y sube lo nuevo. Aquí está cuándo empieza y
 * cómo termina; qué se lee de cada Sitio, en `revision-lectura.ts`. Solo se cancela si no se puede usar
 * ninguno. Nunca hay dos ejecuciones a la vez.
 */
export function createRevision(options: RevisionOptions) {
  const { onCompleted, onRevisedElsewhere, onPendienteRead, onChange } = options;
  const api = createRevisionApi(options.request);
  const espera = createEspera(options);
  const lectura = createLectura({ ...options, api, espera });

  let state: RevisionState | null = null;
  /** Lo último que se conoce, con las horas de la API. `null` si aún no se sabe nada. */
  let known: Pick<RevisionStatus, "lastCompletedAt" | "ultimosAt"> | null = null;
  /** `null` hasta la primera comprobación de la sesión. */
  let offline: boolean | null = null;
  /** No empieza otra: se está cerrando la sesión, o la app. */
  let stopped = false;
  /** Salió el Usuario: lo que termine después ya no se muestra ni se avisa. */
  let isDisposed = false;
  let current: {
    controller: AbortController;
    lock: Promise<LockAnswer>;
    ended: Promise<void>;
    /** Se cortó porque cambió la lista de Sitios activos: empieza otra vez con la nueva. */
    isOutdated: boolean;
  } | null = null;
  /** La última la pidió el Usuario, y se cortó: al retomarla tampoco se espera a que toque. */
  let isManual = false;
  /** La última ejecución se cortó porque falló la API. */
  let apiFailed = false;
  /** Qué Sitio falló, si con eso se canceló la última. `null` si desde entonces alguna salió bien. */
  let cancelledBy: NoDisponible | null = null;
  /** La última que esperó una verificación se canceló sin ella, y sigue haciendo falta: no se insiste. */
  let isAlreadyAsked = false;
  let checkedAt = 0;
  /** Cambió la lista de Sitios activos: puede que ya toque una, y solo lo sabe la API. */
  let mustAsk = false;
  let followedAt = 0;

  const setState = (next: RevisionState | null) => {
    if (isDisposed) return;
    state = next;
    onChange(next);
  };

  /** Muestra lo que dijo la API. De una Revisión de aquí, por dónde va solo lo sabe la ejecución. */
  function show(status: RevisionStatus, here?: RevisionRunning) {
    // El reloj de este Dispositivo puede estar mal: lo que cuenta es cuánto hace, y cuánto falta.
    const drift = Date.now() - Date.parse(status.now);
    const toLocal = (time: string | null) =>
      time && new Date(Date.parse(time) + drift).toISOString();
    known = status;
    setState({
      lastCompletedAt: toLocal(status.lastCompletedAt),
      nextAt: toLocal(status.nextAt),
      manualAt: toLocal(status.manualAt),
      running: here ?? (status.running === "elsewhere" ? { by: "elsewhere" } : null),
    });
  }

  /** Muestra lo que dijo la API, que puede traer lo que hicieron otros Dispositivos. */
  function showOthers(status: RevisionStatus, here?: RevisionRunning) {
    const isRevised = known !== null && known.lastCompletedAt !== status.lastCompletedAt;
    const hasUltimos = known !== null && known.ultimosAt !== status.ultimosAt;
    if (isRevised) {
      cancelledBy = null;
      isAlreadyAsked = false;
    }
    show(status, here);
    if (isRevised || hasUltimos) onRevisedElsewhere({ isCompleted: isRevised });
  }

  /** ¿Toca una Revisión? Antes solo puede pedirla el Usuario, así que no hay nada que preguntar. */
  const isDue = () => !state?.nextAt || Date.parse(state.nextAt) <= Date.now();

  /**
   * Pide el candado y, si se concede, revisa. Si ya hay una ejecución no empieza otra. Sin decir si la
   * pide el Usuario, retoma la última.
   */
  function check(manual = isManual) {
    isManual = manual;
    if (!current) mustAsk = false;
    return start(run, (ended) => {
      checkedAt = Date.now();
      if (ended === "again") check();
      // Pudo volver un Sitio mientras esta terminaba.
      else checkMissed();
    });
  }

  /** Lee lo que faltó, si ya se puede y no hay que esperar para repetirlo. */
  function checkMissed() {
    if (espera.isWaiting("api")) return;
    // Otro Sitio pudo volver mientras tanto.
    if (lectura.canReadPendiente())
      start(readMissed, (ended) => ended === "again" && checkMissed());
    // No quedó nada que la API no dejara subir.
    else if (!apiFailed) espera.succeeded("api");
  }

  /**
   * Empieza una ejecución, si no hay otra. `onEnd` recibe cómo terminó: si falló, `done`. Devuelve lo
   * que diga la API del candado.
   */
  async function start(execute: Execution, onEnd: (ended: Ended) => void): Promise<LockAnswer> {
    if (offline === null || stopped || current) return "failed";
    const controller = new AbortController();
    const { promise: lock, resolve: answered } = Promise.withResolvers<LockAnswer>();
    apiFailed = false;
    const ended = execute(controller.signal, answered)
      .catch((error: unknown) => {
        if (!(error instanceof RevisionStopped)) {
          console.error("No se pudo comprobar la Revisión:", error);
          apiFailed = true;
        }
        // No se sabe cómo quedó en la API, pero aquí ya no se está revisando.
        if (state?.running?.by === "here") setState({ ...state, running: null });
        return "done" as const;
      })
      .then(async (result) => {
        // Si ya lo dijo, esto no lo cambia.
        answered("failed");
        if (apiFailed && !stopped) await espera.failed("api");
        const isOutdated = current?.isOutdated === true;
        current = null;
        onEnd(isOutdated ? "again" : result);
        // Lo que estuviera cancelado por no poder usar ninguno quizá ya se pueda leer en otro.
        if (isOutdated) sitiosChanged();
      });
    current = { controller, lock, ended, isOutdated: false };
    return lock;
  }

  /** Una Revisión, si se consigue el candado. `again` si hay que repetirla ya. */
  const run: Execution = async (signal, answered) => {
    let { status, fichas } = await api.takeLock(isManual);
    if (!fichas && status.running === "here") {
      // Quedó tomado de una ejecución que se cortó, por ejemplo porque se apagó la computadora.
      await api.end("cancelled");
      ({ status, fichas } = await api.takeLock(isManual));
    }
    if (!fichas) {
      isManual = false;
      if (!signal.aborted) showOthers(status);
      answered("denied");
      return "done";
    }

    let reason: StopReason | "completed" | "failed" = "completed";
    try {
      const reviewed = lectura.review(fichas, {
        signal,
        onStart: (running) => showOthers(status, running),
        onProgress: (running) => showRunning(running, signal),
        isAlreadyAsked: () => isAlreadyAsked,
      });
      // Ya se ve que está revisando.
      answered("granted");
      await reviewed;
    } catch (error) {
      reason = error instanceof RevisionStopped ? error.reason : "failed";
      if (reason === "failed") console.error("La Revisión se interrumpió:", error);
      if (isLockLost(error)) {
        showOthers(await api.getStatus());
        return "done";
      }
    }
    apiFailed = reason === "failed";
    // Un corte ajeno a los Sitios no cambia lo que se sabía de ellos. Se anota aunque falle la API: al
    // volver el Sitio hay que reintentarla igual.
    if (reason !== "completed" && reason !== "stopped" && reason !== "failed") cancelledBy = reason;
    if (reason === "verification") isAlreadyAsked = true;
    try {
      const ended = await api.end(reason === "completed" ? "completed" : "cancelled");
      if (reason === "completed") {
        cancelledBy = null;
        isAlreadyAsked = false;
        isManual = false;
      }
      show(ended);
      if (reason === "completed") onCompleted();
    } catch (error) {
      // No se sabe cómo quedó en la API.
      console.error("No se pudo terminar la Revisión:", error);
      apiFailed = true;
      if (state) setState({ ...state, running: null });
    }
    // La verificación pudo resolverse mientras se cancelaba.
    const isSolved = reason === "verification" && lectura.canRead();
    if (isSolved) {
      cancelledBy = null;
      // También pudo volver otro, y esa seguir pendiente.
      isAlreadyAsked = lectura.isAsked();
    }
    return isSolved ? "again" : "done";
  };

  /**
   * Lee lo que faltó de un Sitio que ya se puede usar. Su Revisión terminó: no hace falta el candado, ni
   * cambia cuándo toca la siguiente. Si falla no se queda esperando aquí: lo repite el temporizador.
   */
  const readMissed: Execution = async (signal) => {
    const before = state?.running ?? null;
    const hasRead = await lectura.readPendiente({
      signal,
      onProgress: (running) => showRunning(running, signal),
    });
    showRunning(before, signal);
    if (hasRead) onPendienteRead();
    return "again";
  };

  /** Por dónde va una ejecución de aquí. */
  function showRunning(running: RevisionRunning | null, signal: AbortSignal) {
    if (state && !signal.aborted) setState({ ...state, running });
  }

  /** Mira si otro Dispositivo ya terminó de revisar. */
  async function follow() {
    followedAt = Date.now();
    const status = await api.getStatus().catch(() => null);
    if (status && !current) showOthers(status);
  }

  /**
   * Repite lo que faltó, si ya acabó su espera. Si falló la API, primero se le pregunta, para no visitar un
   * Sitio en vano. Se deja para la siguiente comprobación si ya toca una Revisión, y si no hay conexión, para
   * cuando vuelva.
   */
  async function retryMissed() {
    await espera.tick();
    if (!apiFailed) checkMissed();
    else if (!offline && !isDue() && !espera.isWaiting("api")) check();
  }

  /**
   * Cambió cómo está algún Sitio. Si la última se canceló porque no se podía usar ninguno y ya se puede, se
   * reintenta en ese momento. Si se completó, se lee lo que faltó del que volvió.
   */
  function sitiosChanged() {
    espera.sitiosChanged();
    // Que otro Sitio vuelva, y falle otra vez, no quiere decir que se haya pasado.
    const isPassed = isAlreadyAsked && !lectura.isAsked();
    if (isPassed) isAlreadyAsked = false;
    if ((cancelledBy || isPassed) && lectura.canRead()) {
      cancelledBy = null;
      check();
    }
    checkMissed();
  }

  const timer = setInterval(() => {
    if (offline === null || stopped || current) return;
    if (mustAsk || (isDue() && Date.now() - checkedAt >= revisionCheckMs)) check(false);
    else if (state?.running && Date.now() - followedAt >= revisionFollowMs) follow();
    void retryMissed();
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
      if (isBack) espera.returned("api");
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

    sitiosChanged,

    /**
     * Cambió la lista de Sitios activos. La que está en curso empieza otra vez con la nueva: podría estar esperando
     * la verificación de uno que ya no se usa. Lo que ya leyó no se repite. Si no hay ninguna, se le pregunta a la API una vez si ya toca: los
     * Últimos agregados que había quizá eran de uno que se apagó.
     */
    activosChanged() {
      mustAsk = true;
      if (!current) return sitiosChanged();
      current.isOutdated = true;
      current.controller.abort();
    },

    isRunning: () => current !== null,

    /**
     * El Usuario pide una sin esperar a que toque. Si otra está en curso, aquí o en otro Dispositivo, no
     * empieza. Termina cuando la API responde si puede, que es lo que muestra el estado, y devuelve si
     * respondió.
     */
    async reviseNow(): Promise<boolean> {
      while (current) {
        if (state?.running || (await current.lock) === "granted") return true;
        await current?.ended;
      }
      if ((await check(true)) !== "failed") return true;
      // Se le dice que lo intente otra vez: no empieza sola cuando la API vuelva.
      isManual = false;
      return false;
    },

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
