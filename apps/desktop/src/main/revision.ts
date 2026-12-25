import {
  type EmparejamientoResult,
  type FichaPorEmparejar,
  type FichaPorRevisar,
  type FichaRef,
  type FichaUpload,
  fichaKey,
  type RevisionFicha,
  type RevisionStatus,
  revisionCheckMs,
  revisionFollowMs,
  revisionPauseMs,
  revisionStopMs,
  revisionTickMs,
  revisionVerificationMs,
  type SitioId,
  sitioPrincipal,
  sitioRespaldo,
} from "@rice-anime/shared";
import type { RevisionRunning, RevisionState } from "../shared/revision.ts";
import { type NoDisponible, noDisponible, type SitioReading } from "../shared/sitios.ts";
import { emparejar, type Visitar } from "./emparejar.ts";
import { createRevisionApi, isLockLost } from "./revision-api.ts";
import type { Session, SignedInSession } from "./session.ts";
import type { Horario } from "./sitios/adapter.ts";
import type { ReadOptions } from "./sitios/browser.ts";
import type { Sitios } from "./sitios/sitios.ts";

export interface RevisionOptions extends Pick<Session, "request"> {
  /** Los cambios de su estado van a `sitiosChanged`. */
  sitios: Pick<
    Sitios,
    "getState" | "readUltimosAgregados" | "readHorario" | "readAnime" | "readBusqueda"
  >;
  /** El Catálogo ya tiene Episodios de esa Ficha que antes no tenía. */
  onEpisodiosSaved(ficha: FichaRef): void;
  /** Hay una lista nueva de Últimos agregados, y sus Episodios están en el Catálogo. */
  onUltimosSaved(): void;
  /** Se buscó en el Sitio de respaldo un Anime que va atrasado, y la API ya sabe cómo quedó. */
  onSearched(result: EmparejamientoResult): void;
  /** Este Dispositivo completó una Revisión. */
  onCompleted(): void;
  /** Otro Dispositivo completó una Revisión (`isCompleted`), o solo subió otros Últimos agregados. */
  onRevisedElsewhere(change: { isCompleted: boolean }): void;
  /** `null` mientras no se sepa. */
  onChange(state: RevisionState | null): void;
}

export type Revision = ReturnType<typeof createRevision>;

/** Por qué terminó una ejecución antes de tiempo. */
type StopReason = "stopped" | NoDisponible;

class RevisionStopped extends Error {
  override name = "RevisionStopped";
  readonly reason: StopReason;

  constructor(reason: StopReason) {
    super(`La Revisión se canceló: ${reason}`);
    this.reason = reason;
  }
}

/** Lo que dijo la API al pedirle el candado. `failed`: no lo dijo. */
type LockAnswer = "granted" | "denied" | "failed";

/** Una ejecución. `answered` cuenta lo que dijo la API del candado. Lo que devuelve lo recibe quien la empezó. */
type Execution = (signal: AbortSignal, answered: (answer: LockAnswer) => void) => Promise<boolean>;

/** ¿Falló el Sitio, y no la API ni quien la detuvo? */
const isSitioFailure = (error: unknown): error is RevisionStopped =>
  error instanceof RevisionStopped && error.reason !== "stopped";

/** Una visita a un Sitio. Su lectura tiene que hacer caso a las opciones. `changes` cambia las de siempre. */
type Visit = <T>(
  read: (options: ReadOptions) => Promise<SitioReading<T>>,
  changes?: Partial<ReadOptions>,
) => Promise<T>;

/** La misma visita, con otras opciones. */
const withOptions =
  (visit: Visit, options: Partial<ReadOptions>): Visit =>
  (read, changes) =>
    visit(read, { ...options, ...changes });

/** Hay otra cosa que hacer mientras: si el Sitio pide la verificación, no la espera. */
const askOnly: Partial<ReadOptions> = { askOnly: true, notifyAgain: false };

/** Nadie la necesita ya: si el Sitio pide la verificación, solo se anota. */
const silent: Partial<ReadOptions> = { ...askOnly, verificationMs: 0 };

/** Cómo se leen unas Fichas. */
interface FichasReading {
  visit: Visit;
  horario?: Horario | null;
  save(ficha: FichaRef, leido: FichaUpload): Promise<void>;
  /** Terminó con una de ese Sitio, la tenga o no. */
  onRead(sitio: SitioId): void;
}

/**
 * La Revisión: con la app abierta comprueba si toca, o la pide el Usuario, y si este Dispositivo consigue
 * el candado, lee los Últimos agregados y cada Ficha seguida, y sube lo nuevo. Va primero el Sitio
 * principal; del de respaldo se leen las Fichas de los Animes que solo están ahí, y las de los que van
 * atrasados en el principal, y su fallo no la cancela.
 * Si el principal no está disponible la lleva el de respaldo, con todas las Fichas que tenga, y solo se
 * cancela si tampoco se puede usar. Nunca hay dos ejecuciones a la vez.
 */
export function createRevision(options: RevisionOptions) {
  const { request, sitios } = options;
  const isBlocked = (id: SitioId) => sitios.getState()[id].isBlocked;
  const isUnavailable = (id: SitioId) => noDisponible(sitios.getState()[id]) !== null;
  const canRead = () => !isUnavailable(sitioPrincipal.id) || !isUnavailable(sitioRespaldo.id);
  const {
    onEpisodiosSaved,
    onUltimosSaved,
    onCompleted,
    onRevisedElsewhere,
    onChange,
    onSearched,
  } = options;
  const api = createRevisionApi(request);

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
  } | null = null;
  /** La última la pidió el Usuario, y se cortó: al retomarla tampoco se espera a que toque. */
  let isManual = false;
  /** La última ejecución se cortó porque falló la API. */
  let apiFailed = false;
  /** Qué Sitio falló, si con eso se canceló la última. `null` si desde entonces alguna salió bien. */
  let cancelledBy: NoDisponible | null = null;
  /**
   * Lo que la última no pudo leer: del Sitio principal porque no estaba disponible, y del de respaldo por
   * su verificación. Se lee en cuanto se puede.
   */
  let missed: FichaPorRevisar[] = [];
  /** Los atrasados que no pudo buscar en el Sitio de respaldo por su verificación. */
  let sinBuscar: FichaPorEmparejar[] = [];
  /** Los Últimos agregados son los del Sitio de respaldo: al volver el principal se cambian por los suyos. */
  let missesUltimos = false;
  let checkedAt = 0;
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
    if (isRevised) cancelledBy = null;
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
    return start(run, (retry) => {
      checkedAt = Date.now();
      if (retry) check();
      // Pudo volver un Sitio mientras esta terminaba.
      else checkMissed();
    });
  }

  /** Lee lo que faltó, si ya se puede. */
  function checkMissed() {
    const canSearch = sinBuscar.length > 0 && !isUnavailable(sitioRespaldo.id);
    const canReadUltimos = missesUltimos && !isUnavailable(sitioPrincipal.id);
    const canReadFicha = missed.some(({ sitio }) => !isUnavailable(sitio));
    if (!canSearch && !canReadUltimos && !canReadFicha) return;
    // El otro Sitio pudo volver mientras tanto.
    start(readMissed, (finished) => finished && checkMissed());
  }

  /**
   * Empieza una ejecución, si no hay otra. `onEnd` recibe lo que devolvió, o `false` si falló. Devuelve lo
   * que diga la API del candado.
   */
  async function start(execute: Execution, onEnd: (result: boolean) => void): Promise<LockAnswer> {
    if (offline === null || stopped || current) return "failed";
    const controller = new AbortController();
    const { promise: lock, resolve: answered } = Promise.withResolvers<LockAnswer>();
    const ended = execute(controller.signal, answered)
      .catch((error: unknown) => {
        if (!(error instanceof RevisionStopped)) {
          console.error("No se pudo comprobar la Revisión:", error);
          apiFailed = true;
        }
        // No se sabe cómo quedó en la API, pero aquí ya no se está revisando.
        if (state?.running?.by === "here") setState({ ...state, running: null });
        return false;
      })
      .then((result) => {
        // Si ya lo dijo, esto no lo cambia.
        answered("failed");
        current = null;
        onEnd(result);
      });
    current = { controller, lock, ended };
    return lock;
  }

  /** Una Revisión, si se consigue el candado. Devuelve si hay que repetirla ya. */
  const run: Execution = async (signal, answered) => {
    apiFailed = false;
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
      return false;
    }

    let reason: StopReason | "completed" | "failed" = "completed";
    try {
      const reviewed = review(fichas, status, signal);
      // Ya se ve que está revisando.
      answered("granted");
      await reviewed;
    } catch (error) {
      reason = error instanceof RevisionStopped ? error.reason : "failed";
      if (reason === "failed") console.error("La Revisión se interrumpió:", error);
      if (isLockLost(error)) {
        showOthers(await api.getStatus());
        return false;
      }
    }
    apiFailed = reason === "failed";
    // Un corte ajeno a los Sitios no cambia lo que se sabía de ellos. Se anota aunque falle la API: al
    // volver el Sitio hay que reintentarla igual.
    if (reason !== "completed" && reason !== "stopped" && reason !== "failed") cancelledBy = reason;
    try {
      const ended = await api.end(reason === "completed" ? "completed" : "cancelled");
      if (reason === "completed") {
        cancelledBy = null;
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
    const isSolved = reason === "verification" && canRead();
    if (isSolved) cancelledBy = null;
    return isSolved;
  };

  /** Lee en los Sitios los Últimos agregados y las Fichas, y los sube. Falla si hay que cancelar. */
  async function review(fichas: RevisionFicha[], status: RevisionStatus, signal: AbortSignal) {
    const porLeer = fichas.filter(({ alreadyRevised }) => !alreadyRevised);
    const delPrincipal = porLeer.filter(({ sitio }) => sitio === sitioPrincipal.id);
    const soloEnRespaldo: FichaPorRevisar[] = porLeer.filter(
      ({ sitio }) => sitio === sitioRespaldo.id,
    );
    const count = { read: fichas.length - porLeer.length, total: fichas.length };
    const visit = createVisits(signal);
    const progress = (sitio: SitioId): RevisionRunning => ({ by: "here", sitio, ...count });
    const show = (sitio: SitioId) => showRunning(progress(sitio), signal);
    const reading: FichasReading = {
      visit,
      save: api.saveFicha,
      onRead: (sitio) => {
        count.read++;
        show(sitio);
      },
    };

    if (signal.aborted) throw new RevisionStopped("stopped");
    missed = [];
    sinBuscar = [];
    missesUltimos = false;
    showOthers(
      status,
      progress((isUnavailable(sitioPrincipal.id) ? sitioRespaldo : sitioPrincipal).id),
    );
    // Lo primero: si la Revisión se cancela después, la lista ya quedó al día.
    const { lead, ultimos } = await readUltimos(visit, show);
    await api.saveUltimosAgregados(ultimos);
    onUltimosSaved();

    const isWhole = lead === sitioPrincipal.id && (await readPrincipal(delPrincipal, reading));
    if (isWhole) {
      if (soloEnRespaldo.length > 0) show(sitioRespaldo.id);
      missed = await readAside(soloEnRespaldo, reading, askOnly);
      const atrasados = await api.getAtrasados();
      const suyas = atrasados.flatMap(({ respaldos }) =>
        respaldos.filter(({ alreadyRevised }) => !alreadyRevised),
      );
      const porBuscar = atrasados.filter(({ needsSearch }) => needsSearch);
      count.total += suyas.length + porBuscar.length;
      if (suyas.length + porBuscar.length > 0) show(sitioRespaldo.id);
      missed.push(...(await readAside(suyas, reading, silent)));
      sinBuscar = await searchAside(porBuscar, reading);
      return;
    }
    // Las del principal que quedan se leen por su otra Ficha, si la tienen, y ellas mismas cuando vuelva.
    const enRespaldo = delPrincipal.flatMap(({ respaldos }) =>
      respaldos.filter(({ alreadyRevised }) => !alreadyRevised),
    );
    // La misma puede ser la única del Anime para un Usuario, y la otra para el resto.
    const todas = [
      ...new Map([...enRespaldo, ...soloEnRespaldo].map((one) => [fichaKey(one), one])).values(),
    ];
    count.total = count.read + todas.length;
    show(sitioRespaldo.id);
    await readFichas(todas, { ...reading, visit: withOptions(visit, respaldoOptions()) });
    missed = delPrincipal;
    missesUltimos = lead === sitioRespaldo.id;
  }

  /**
   * Lee los Últimos agregados del primer Sitio que se pueda usar, que es quien lleva la Revisión. Solo
   * espera al Usuario si hace falta una verificación para leer alguno.
   */
  async function readUltimos(visit: Visit, show: (sitio: SitioId) => void) {
    const readFrom = async (sitio: SitioId, changes: Partial<ReadOptions>) => {
      const ultimos = await visit(
        (options) => sitios.readUltimosAgregados(sitio, options),
        changes,
      );
      return { lead: sitio, ultimos };
    };
    const wasAsked = isBlocked(sitioPrincipal.id);
    try {
      return await readFrom(sitioPrincipal.id, askOnly);
    } catch (error) {
      if (!isSitioFailure(error) || !isUnavailable(sitioPrincipal.id)) throw error;
    }
    const isAsking = isBlocked(sitioPrincipal.id);
    show(sitioRespaldo.id);
    try {
      return await readFrom(sitioRespaldo.id, respaldoOptions());
    } catch (error) {
      if (!isSitioFailure(error) || !isAsking) throw error;
    }
    // No queda ninguno: hace falta la del principal. Si el Usuario ya lo sabe, no se retiene el
    // candado, que otro Dispositivo puede aprovechar.
    if (cancelledBy === "verification") throw new RevisionStopped("verification");
    show(sitioPrincipal.id);
    return readFrom(sitioPrincipal.id, { notifyAgain: wasAsked });
  }

  /**
   * Cómo se lee el Sitio de respaldo cuando el principal no está disponible. Su verificación se espera,
   * salvo que el Usuario ya sepa que hace falta alguna: entonces solo se prueba.
   */
  const respaldoOptions = (): Partial<ReadOptions> =>
    cancelledBy === "verification" || isBlocked(sitioPrincipal.id) ? { verificationMs: 0 } : {};

  /** Lee Fichas del Sitio principal. `false` si dejó de estar disponible: quedan las que faltan. */
  async function readPrincipal(fichas: FichaPorRevisar[], reading: FichasReading) {
    if (fichas.length === 0) return true;
    const visit = withOptions(reading.visit, askOnly);
    try {
      const horario = await readHorario(visit);
      await readFichas(fichas, { ...reading, visit, horario });
      return true;
    } catch (error) {
      if (!isSitioFailure(error) || !isUnavailable(sitioPrincipal.id)) throw error;
      return false;
    }
  }

  /** El horario del Sitio principal, o `null` si no se pudo leer: solo sirve para la fecha prevista. */
  async function readHorario(visit: Visit) {
    try {
      return await visit((options) => sitios.readHorario(sitioPrincipal.id, options));
    } catch (error) {
      if (!isSitioFailure(error) || error.reason === "verification") throw error;
      console.error(`No se pudo leer el horario de ${sitioPrincipal.name}: ${error.reason}`);
      return null;
    }
  }

  /**
   * Lee unas Fichas y las sube, una por una. Va sacando de la lista las que ya leyó. Si falla una sola la
   * salta: se queda para la siguiente Revisión.
   */
  async function readFichas(
    fichas: FichaPorRevisar[],
    { visit, horario = null, save, onRead }: FichasReading,
  ) {
    for (let next = fichas[0]; next; next = fichas[0]) {
      const { sitio, slug, listed: known } = next;
      const ficha = { sitio, slug };
      try {
        const leido = await visit((options) =>
          sitios.readAnime(ficha, { known, horario, ...options }),
        );
        // El Sitio puede haber quitado un Anime: no es un fallo, y los demás siguen.
        if (leido) {
          await save(ficha, leido);
          if (leido.episodios.length > 0) onEpisodiosSaved(ficha);
        }
      } catch (error) {
        if (!isSitioFailure(error) || !(await isOnlyThatPage(sitio, error, visit))) throw error;
        console.error(`No se pudo leer ${fichaKey(ficha)}: ${error.reason}`);
      }
      fichas.shift();
      onRead(sitio);
    }
  }

  /** ¿Falló esa página, y no el Sitio? Lo dice su inicio. */
  async function isOnlyThatPage(sitio: SitioId, { reason }: RevisionStopped, visit: Visit) {
    if (reason === "verification") return false;
    try {
      await visit((options) => sitios.readUltimosAgregados(sitio, options), { verificationMs: 0 });
      return true;
    } catch (error) {
      if (!isSitioFailure(error)) throw error;
      return false;
    }
  }

  /**
   * Lee Fichas del Sitio de respaldo que no cambian cómo termina la Revisión. Si falla se dejan para la
   * siguiente, y si pide la verificación no la espera: devuelve las que hay que leer al pasarla.
   */
  async function readAside(
    fichas: FichaPorRevisar[],
    reading: FichasReading,
    options: Partial<ReadOptions>,
  ) {
    try {
      await readFichas(fichas, { ...reading, visit: withOptions(reading.visit, options) });
    } catch (error) {
      if (!isSitioFailure(error)) throw error;
      if (error.reason === "verification") return fichas;
      console.error(`No se pudo revisar ${sitioRespaldo.name}: ${error.reason}`);
    }
    return [];
  }

  /**
   * Busca en el Sitio de respaldo la Ficha de los que van atrasados. Termina igual que `readAside`: devuelve
   * los que faltan si pide la verificación.
   */
  async function searchAside(animes: FichaPorEmparejar[], { visit, onRead }: FichasReading) {
    const { id, name } = sitioRespaldo;
    const visitSilent = withOptions(visit, silent);
    const visitar: Visitar = async (read) => {
      try {
        return { value: await visitSilent(read) };
      } catch (error) {
        if (!isSitioFailure(error)) throw error;
        if (error.reason === "changed" || (await isOnlyThatPage(id, error, visitSilent)))
          return null;
        throw error;
      }
    };
    const pending = [...animes];
    try {
      for (let next = pending[0]; next; next = pending[0]) {
        const found = await emparejar(next, id, { request, reader: sitios, visit: visitar });
        if (found) onSearched(found.result);
        else console.error(`No se pudo leer ${name} al buscar ${fichaKey(next)}`);
        pending.shift();
        onRead(id);
      }
    } catch (error) {
      if (!isSitioFailure(error)) throw error;
      if (error.reason === "verification") return pending;
      console.error(`No se pudo buscar en ${name}: ${error.reason}`);
    }
    return [];
  }

  /**
   * Lee lo que faltó de un Sitio que ya se puede usar. Su Revisión terminó: no hace falta el candado, ni
   * cambia cuándo toca la siguiente.
   */
  const readMissed: Execution = async (signal) => {
    const fichas = missed.filter(({ sitio }) => !isUnavailable(sitio));
    const waiting = missed.filter((ficha) => !fichas.includes(ficha));
    const [delPrincipal, delRespaldo] = [sitioPrincipal, sitioRespaldo].map(({ id }) =>
      fichas.filter(({ sitio }) => sitio === id),
    ) as [FichaPorRevisar[], FichaPorRevisar[]];
    const porBuscar = isUnavailable(sitioRespaldo.id) ? [] : sinBuscar;
    const before = state?.running ?? null;
    const count = { read: 0, total: fichas.length + porBuscar.length };
    const show = (sitio: SitioId) => showRunning({ by: "here", sitio, ...count }, signal);
    const reading: FichasReading = {
      visit: createVisits(signal),
      save: api.saveLateFicha,
      onRead: (sitio) => {
        count.read++;
        show(sitio);
      },
    };
    // Si falla la API, lo que faltaba se queda como estaba.
    if (missesUltimos && !isUnavailable(sitioPrincipal.id)) await readLateUltimos(reading.visit);
    if (delPrincipal.length > 0) show(sitioPrincipal.id);
    const isWhole = await readPrincipal(delPrincipal, reading);
    if (delRespaldo.length + porBuscar.length > 0) show(sitioRespaldo.id);
    const left = await readAside(delRespaldo, reading, askOnly);
    missed = [...waiting, ...(isWhole ? [] : delPrincipal), ...left];
    if (porBuscar.length > 0) sinBuscar = await searchAside(porBuscar, reading);
    showRunning(before, signal);
    return true;
  };

  /** Cambia los Últimos agregados por los del Sitio principal, que volvió. */
  async function readLateUltimos(visit: Visit) {
    try {
      const ultimos = await visit(
        (options) => sitios.readUltimosAgregados(sitioPrincipal.id, options),
        silent,
      );
      await api.saveLateUltimosAgregados(ultimos);
      missesUltimos = false;
      onUltimosSaved();
    } catch (error) {
      // Quedan para cuando vuelva otra vez.
      if (!isSitioFailure(error)) throw error;
    }
  }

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

  const timer = setInterval(() => {
    if (offline === null || stopped || current) return;
    if (isDue() && Date.now() - checkedAt >= revisionCheckMs) check(false);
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
     * Cambió cómo está algún Sitio. Si la última se canceló porque no se podía usar ninguno y ya se puede, se
     * reintenta en ese momento. Si se completó, se lee lo que faltó del que volvió.
     */
    sitiosChanged() {
      if (cancelledBy && canRead()) {
        cancelledBy = null;
        check();
      }
      checkMissed();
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

/**
 * Visita los Sitios, una página tras otra, con pausas. Falla si una no se pudo leer. Si hace falta la
 * verificación notifica al Usuario, aunque ya hiciera falta, y lo espera hasta el límite.
 */
function createVisits(signal: AbortSignal): Visit {
  let isFirst = true;
  return async (read, changes) => {
    if (!isFirst) await sleep(revisionPauseMs, signal);
    isFirst = false;
    if (signal.aborted) throw new RevisionStopped("stopped");

    const reading = await read({
      signal,
      verificationMs: revisionVerificationMs,
      notifyAgain: true,
      ...changes,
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
