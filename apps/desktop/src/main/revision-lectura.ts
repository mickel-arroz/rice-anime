import {
  type EmparejamientoResult,
  type FichaPorEmparejar,
  type FichaPorRevisar,
  type FichaRef,
  type FichaUpload,
  fichaKey,
  type RevisionFicha,
  type Sitio,
  type SitioId,
  sitioPrincipal,
  sitioRespaldo,
} from "@rice-anime/shared";
import type { RevisionRunning } from "../shared/revision.ts";
import { noDisponible } from "../shared/sitios.ts";
import { emparejar, type Visitar } from "./emparejar.ts";
import type { RevisionApi } from "./revision-api.ts";
import type { Espera } from "./revision-espera.ts";
import {
  askOnly,
  createVisits,
  isSitioFailure,
  RevisionStopped,
  silent,
  type Visit,
  withOptions,
} from "./revision-visitas.ts";
import type { Session } from "./session.ts";
import { type ConActivos, getActivosDeLaApp } from "./sitios/activos.ts";
import type { Horario } from "./sitios/adapter.ts";
import type { ReadOptions } from "./sitios/browser.ts";
import type { Sitios } from "./sitios/sitios.ts";

export interface LecturaOptions extends Pick<Session, "request">, ConActivos {
  /** Los cambios de su estado van a `sitiosChanged`, en la Revisión. */
  sitios: Pick<
    Sitios,
    "getState" | "restUntil" | "readInicio" | "readHorario" | "readAnime" | "readBusqueda"
  >;
  api: Pick<
    RevisionApi,
    | "getAtrasados"
    | "getNuevosPorLeer"
    | "saveFicha"
    | "saveLateFicha"
    | "saveInicio"
    | "saveLateUltimosAgregados"
  >;
  /** La de la Revisión, que también cuenta los fallos de la API. */
  espera: Espera;
  /** El Catálogo ya tiene Episodios de esa Ficha que antes no tenía. */
  onEpisodiosSaved(ficha: FichaRef): void;
  /** Hay una lista nueva de Últimos agregados, y sus Episodios están en el Catálogo. Quizá, Animes nuevos. */
  onUltimosSaved(): void;
  /** Se buscó en el Sitio de respaldo un Anime que va atrasado, y la API ya sabe cómo quedó. */
  onSearched(result: EmparejamientoResult): void;
}

/** La ejecución para la que se lee. */
interface Ejecucion {
  signal: AbortSignal;
  onProgress(running: RevisionRunning): void;
}

interface EjecucionDeRevision extends Ejecucion {
  /** Todavía no ha visitado nada: por dónde empieza. */
  onStart(running: RevisionRunning): void;
  /** El Usuario ya sabe que hace falta una verificación. */
  isAlreadyAsked(): boolean;
}

/** Cómo se leen unas Fichas, y a dónde van. */
interface Lote {
  visit: Visit;
  progress: Progress;
  save(ficha: FichaRef, leido: FichaUpload): Promise<void>;
  /** Si falla el Sitio de respaldo, lo que quede no espera a la siguiente Revisión: se repite antes. */
  keepsFailed?: boolean;
}

/** Se fue internet: nada de lo que se lea ahora dice cómo está un Sitio. */
class SinInternet extends Error {
  override name = "SinInternet";
}

/** Lo que la última no pudo leer. Se lee en cuanto se puede. */
interface Pendiente {
  /** Del Sitio principal porque no estaba disponible, y del de respaldo por su verificación. */
  fichas: FichaPorRevisar[];
  /** Los atrasados que no pudo buscar en el Sitio de respaldo por su verificación. */
  porBuscar: FichaPorEmparejar[];
  /** Los Últimos agregados son los del Sitio de respaldo: al volver el principal se cambian por los suyos. */
  ultimos: boolean;
}

const nada = (): Pendiente => ({ fichas: [], porBuscar: [], ultimos: false });

type Progress = ReturnType<typeof createProgress>;

/** Por dónde va una ejecución. La cuenta es una sola, para los dos Sitios. */
function createProgress(
  count: { read: number; total: number },
  onProgress: Ejecucion["onProgress"],
) {
  const at = (sitio: SitioId): RevisionRunning => ({ by: "here", sitio, ...count });
  const show = (sitio: SitioId) => onProgress(at(sitio));
  return {
    at,
    show,
    /** Terminó con uno de ese Sitio, lo tenga o no. */
    read(sitio: SitioId) {
      count.read++;
      show(sitio);
    },
    add(more: number) {
      count.total += more;
    },
    /** Quedan esos por leer, y ninguno más. */
    setLeft(left: number) {
      count.total = count.read + left;
    },
  };
}

/** Hace algo con cada uno, y va sacando de la cola los que ya están. */
async function drain<T>(cola: T[], one: (next: T) => Promise<void>) {
  for (let next = cola[0]; next; next = cola[0]) {
    await one(next);
    cola.shift();
  }
}

/**
 * Lo que una Revisión lee de los Sitios. Va primero el principal; del de respaldo se leen las Fichas de los
 * Animes que solo están ahí, y las de los que van atrasados en el principal, y su fallo no la cancela. Si
 * el principal no está disponible la lleva el de respaldo, con todas las Fichas que tenga. Al final van las
 * de los Animes nuevos, que todavía no sigue nadie. Recuerda lo que no pudo leer.
 */
export function createLectura(options: LecturaOptions) {
  const { request, sitios, api, espera, onEpisodiosSaved, onUltimosSaved, onSearched } = options;
  const isBlocked = (id: SitioId) => sitios.getState()[id].isBlocked;
  const isUnavailable = (id: SitioId) => noDisponible(sitios.getState()[id]) !== null;
  const { getActivos = getActivosDeLaApp } = options;
  let pendiente = nada();

  /** Lee en los Sitios los Últimos agregados y las Fichas, y los sube. Falla si hay que cancelar. */
  async function review(fichas: RevisionFicha[], ejecucion: EjecucionDeRevision) {
    const porLeer = fichas.filter(({ alreadyRevised }) => !alreadyRevised);
    const progress = createProgress(
      { read: fichas.length - porLeer.length, total: fichas.length },
      ejecucion.onProgress,
    );
    const lote = { visit: createVisits(ejecucion.signal), progress, save: api.saveFicha };
    await readSeguidas(porLeer, lote, ejecucion);
    await readNuevos(lote, ejecucion);
    for (const { id } of getActivos()) if (!isUnavailable(id)) espera.succeeded(id);
  }

  /** El Usuario ya sabe que hace falta alguna verificación: no se le pide también la del Sitio de respaldo. */
  const isAskedAny = ({ isAlreadyAsked }: Pick<EjecucionDeRevision, "isAlreadyAsked">) =>
    isAlreadyAsked() || isBlocked(sitioPrincipal.id);

  /** Lee el inicio y las Fichas que sigue algún Usuario. */
  async function readSeguidas(
    porLeer: RevisionFicha[],
    lote: Lote,
    ejecucion: EjecucionDeRevision,
  ) {
    const { signal, onStart, isAlreadyAsked } = ejecucion;
    const { progress } = lote;
    const delPrincipal = porLeer.filter(({ sitio }) => sitio === sitioPrincipal.id);
    const soloEnRespaldo: FichaPorRevisar[] = porLeer.filter(
      ({ sitio }) => sitio === sitioRespaldo.id,
    );

    if (signal.aborted) throw new RevisionStopped("stopped");
    pendiente = nada();
    onStart(progress.at((isUnavailable(sitioPrincipal.id) ? sitioRespaldo : sitioPrincipal).id));
    /**
     * Cómo se lee el Sitio de respaldo cuando el principal no está disponible. Su verificación se espera,
     * salvo que ya se haya pedido alguna: entonces solo se prueba.
     */
    const respaldoOptions = (): Partial<ReadOptions> =>
      isAskedAny(ejecucion) ? { whenAsked: "probe" } : {};

    // Lo primero: si la Revisión se cancela después, la lista ya quedó al día.
    const { lead, inicio } = await readInicio(lote, { respaldoOptions, isAlreadyAsked });
    await api.saveInicio(inicio);
    onUltimosSaved();

    const isLead = lead === sitioPrincipal.id;
    const left = isLead ? await readPrincipal(delPrincipal, lote) : delPrincipal;
    if (isLead && left.length === 0) return readRespaldo(soloEnRespaldo, lote);
    // Las del principal que quedan se leen por su otra Ficha, si la tienen, y ellas mismas cuando vuelva.
    const enRespaldo = left.flatMap(({ respaldos }) =>
      respaldos.filter(({ alreadyRevised }) => !alreadyRevised),
    );
    // La misma puede ser la única del Anime para un Usuario, y la otra para el resto.
    const todas = [
      ...new Map([...enRespaldo, ...soloEnRespaldo].map((one) => [fichaKey(one), one])).values(),
    ];
    progress.setLeft(todas.length);
    progress.show(sitioRespaldo.id);
    await readFichas(todas, { ...lote, visit: withOptions(lote.visit, respaldoOptions()) });
    pendiente.fichas = left;
    pendiente.ultimos = !isLead;
  }

  /** Lo que falta del de respaldo cuando el principal se leyó entero: lo que solo está ahí, y lo atrasado. */
  async function readRespaldo(soloEnRespaldo: FichaPorRevisar[], lote: Lote) {
    const { progress } = lote;
    if (soloEnRespaldo.length > 0) progress.show(sitioRespaldo.id);
    pendiente.fichas = await readAside(sitioRespaldo, soloEnRespaldo, lote, askOnly);
    const atrasados = await api.getAtrasados();
    const suyas = atrasados.flatMap(({ respaldos }) =>
      respaldos.filter(({ alreadyRevised }) => !alreadyRevised),
    );
    const porBuscar = atrasados.filter(({ needsSearch }) => needsSearch);
    progress.add(suyas.length + porBuscar.length);
    if (suyas.length + porBuscar.length > 0) progress.show(sitioRespaldo.id);
    pendiente.fichas.push(...(await readAside(sitioRespaldo, suyas, lote, silent)));
    pendiente.porBuscar = await searchAside(porBuscar, lote);
  }

  /** Lee las Fichas que faltan de los Animes nuevos: de cada uno hay que saber si ya tiene Episodios. */
  async function readNuevos(lote: Lote, ejecucion: EjecucionDeRevision) {
    const { progress } = lote;
    const yaPendientes = new Set(pendiente.fichas.map(fichaKey));
    const porLeer = (await api.getNuevosPorLeer()).filter(
      (one) => !one.alreadyRevised && !yaPendientes.has(fichaKey(one)),
    );
    // Las de un Sitio que no se puede usar esperan a que vuelva.
    pendiente.fichas.push(...porLeer.filter(({ sitio }) => isUnavailable(sitio)));
    const legibles = porLeer.filter(({ sitio }) => !isUnavailable(sitio));
    progress.add(legibles.length);
    for (const sitio of [sitioPrincipal, sitioRespaldo]) {
      const suyas = legibles.filter((one) => one.sitio === sitio.id);
      if (suyas.length === 0) continue;
      progress.show(sitio.id);
      const isOther = sitio === sitioRespaldo && isAskedAny(ejecucion);
      pendiente.fichas.push(...(await readAside(sitio, suyas, lote, isOther ? silent : askOnly)));
    }
  }

  /**
   * Lee el inicio del primer Sitio que se pueda usar, que es quien lleva la Revisión. Solo
   * espera al Usuario si hace falta una verificación para leer alguno.
   */
  async function readInicio(
    { visit, progress }: Lote,
    {
      respaldoOptions,
      isAlreadyAsked,
    }: { respaldoOptions(): Partial<ReadOptions>; isAlreadyAsked(): boolean },
  ) {
    const readFrom = async (sitio: SitioId, changes: Partial<ReadOptions>) => {
      const inicio = await visit((options) => sitios.readInicio(sitio, options), changes);
      return { lead: sitio, inicio };
    };
    const wasAsked = isBlocked(sitioPrincipal.id);
    try {
      return await readFrom(sitioPrincipal.id, askOnly);
    } catch (error) {
      if (!isSitioFailure(error) || !isUnavailable(sitioPrincipal.id)) throw error;
    }
    const isAsking = isBlocked(sitioPrincipal.id);
    progress.show(sitioRespaldo.id);
    try {
      return await readFrom(sitioRespaldo.id, respaldoOptions());
    } catch (error) {
      if (!isSitioFailure(error) || !isAsking) throw error;
    }
    // No queda ninguno: hace falta la del principal. Si el Usuario ya lo sabe, no se retiene el
    // candado, que otro Dispositivo puede aprovechar.
    if (isAlreadyAsked()) throw new RevisionStopped("verification");
    progress.show(sitioPrincipal.id);
    return readFrom(sitioPrincipal.id, { notifyAgain: wasAsked });
  }

  /** Lee Fichas del Sitio principal. Devuelve las que quedan, si dejó de estar disponible. */
  async function readPrincipal<T extends FichaPorRevisar>(fichas: T[], lote: Lote): Promise<T[]> {
    if (fichas.length === 0) return [];
    const cola = [...fichas];
    const visit = withOptions(lote.visit, askOnly);
    try {
      const horario = await readHorario(visit);
      await readFichas(cola, { ...lote, visit }, horario);
    } catch (error) {
      if (!isSitioFailure(error) || !isUnavailable(sitioPrincipal.id)) throw error;
    }
    return cola;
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
   * Lee unas Fichas y las sube, una por una, y las va sacando de la cola. Si falla una sola la salta: se
   * queda para la siguiente Revisión.
   */
  const readFichas = (
    cola: FichaPorRevisar[],
    { visit, save, progress }: Lote,
    horario: Horario | null = null,
  ) =>
    drain(cola, async ({ sitio, slug, listed: known }) => {
      const ficha = { sitio, slug };
      try {
        const leido = await visit((options) =>
          sitios.readAnime(ficha, { known, horario, ...options }),
        );
        // El Sitio puede haber quitado un Anime: no es un fallo, y los demás siguen.
        if (leido) {
          await save(ficha, leido.ficha);
          if (leido.ficha.episodios.length > 0) onEpisodiosSaved(ficha);
        }
      } catch (error) {
        if (!isSitioFailure(error) || !(await isOnlyThatPage(sitio, error, visit))) throw error;
        console.error(`No se pudo leer ${fichaKey(ficha)}: ${error.reason}`);
      }
      progress.read(sitio);
    });

  /** ¿Falló esa página, y no el Sitio? Lo dice su inicio. */
  async function isOnlyThatPage(sitio: SitioId, { reason }: RevisionStopped, visit: Visit) {
    if (reason === "verification") return false;
    try {
      await visit((options) => sitios.readInicio(sitio, options), { whenAsked: "probe" });
      return true;
    } catch (error) {
      if (!isSitioFailure(error)) throw error;
      return false;
    }
  }

  /**
   * Hace en un Sitio algo que no cambia cómo termina la Revisión. Si falla se deja para la
   * siguiente, y si pide la verificación no la espera: devuelve lo que hay que hacer al pasarla. Con
   * `keepsFailed` devuelve también lo que falló.
   */
  async function aside<T>(
    { name }: Sitio,
    todos: T[],
    what: string,
    { keepsFailed = false }: Lote,
    run: (cola: T[]) => Promise<void>,
  ) {
    const cola = [...todos];
    try {
      await run(cola);
    } catch (error) {
      if (!isSitioFailure(error)) throw error;
      if (error.reason === "verification") return cola;
      console.error(`No se pudo ${what} ${name}: ${error.reason}`);
      if (keepsFailed) return cola;
    }
    return [];
  }

  const readAside = (
    sitio: Sitio,
    fichas: FichaPorRevisar[],
    lote: Lote,
    options: Partial<ReadOptions>,
  ) =>
    aside(sitio, fichas, "revisar", lote, (cola) =>
      readFichas(cola, { ...lote, visit: withOptions(lote.visit, options) }),
    );

  /** Busca en el Sitio de respaldo la Ficha de los que van atrasados. */
  function searchAside(animes: FichaPorEmparejar[], lote: Lote) {
    const { id, name } = sitioRespaldo;
    const visit = withOptions(lote.visit, silent);
    const visitar: Visitar = async (read) => {
      try {
        return { value: await visit(read) };
      } catch (error) {
        if (!isSitioFailure(error)) throw error;
        if (error.reason === "changed" || (await isOnlyThatPage(id, error, visit))) return null;
        throw error;
      }
    };
    return aside(sitioRespaldo, animes, "buscar en", lote, (cola) =>
      drain(cola, async (anime) => {
        const found = await emparejar(anime, id, { request, reader: sitios, visit: visitar });
        if (found) onSearched(found.result);
        else console.error(`No se pudo leer ${name} al buscar ${fichaKey(anime)}`);
        lote.progress.read(id);
      }),
    );
  }

  /** Faltó algo de ese Sitio. */
  const hasPendiente = (id: SitioId) =>
    pendiente.fichas.some(({ sitio }) => sitio === id) ||
    (id === sitioPrincipal.id ? pendiente.ultimos : pendiente.porBuscar.length > 0);

  /** Se puede leer ya lo que faltó de ese Sitio. */
  const canReadPendienteDe = (id: SitioId) =>
    hasPendiente(id) && !isUnavailable(id) && !espera.isWaiting(id);

  /** Las visitas para leer lo que faltó. Si una falla porque se fue internet, no se hace ninguna más. */
  function createLateVisits(signal: AbortSignal): Visit {
    const visit = createVisits(signal);
    return async (read, changes) => {
      try {
        return await visit(read, changes);
      } catch (error) {
        const isUnresponsive = isSitioFailure(error) && error.reason === "unresponsive";
        if (isUnresponsive && !(await espera.checkInternet())) throw new SinInternet();
        throw error;
      }
    };
  }

  /** Lee lo que faltó de esos Sitios, y lo va quitando de lo que falta. */
  async function readLate(legibles: SitioId[], { signal, onProgress }: Ejecucion) {
    const fichasDe = (id: SitioId) =>
      legibles.includes(id) ? pendiente.fichas.filter(({ sitio }) => sitio === id) : [];
    const principal = fichasDe(sitioPrincipal.id);
    const respaldo = fichasDe(sitioRespaldo.id);
    const waiting = pendiente.fichas.filter(({ sitio }) => !legibles.includes(sitio));
    const porBuscar = legibles.includes(sitioRespaldo.id) ? pendiente.porBuscar : [];
    const total = principal.length + respaldo.length + porBuscar.length;
    const progress = createProgress({ read: 0, total }, onProgress);
    const save: Lote["save"] = async (ficha, leido) => {
      await api.saveLateFicha(ficha, leido);
      // Si después se corta, este ya no falta.
      pendiente.fichas = pendiente.fichas.filter((one) => fichaKey(one) !== fichaKey(ficha));
    };
    const lote: Lote = { visit: createLateVisits(signal), progress, save, keepsFailed: true };

    if (pendiente.ultimos && legibles.includes(sitioPrincipal.id))
      await readLateUltimos(lote.visit);
    if (principal.length > 0) progress.show(sitioPrincipal.id);
    const left: FichaPorRevisar[] = await readPrincipal(principal, lote);
    if (respaldo.length + porBuscar.length > 0) progress.show(sitioRespaldo.id);
    left.push(...(await readAside(sitioRespaldo, respaldo, lote, askOnly)));
    pendiente.fichas = [...waiting, ...left];
    if (porBuscar.length > 0) pendiente.porBuscar = await searchAside(porBuscar, lote);
  }

  /**
   * Lee lo que faltó de los Sitios que ya se pueden usar, y devuelve si ahora falta menos. Lo que falle se
   * queda para cuando acabe su espera. Falla si falla la API.
   */
  async function readPendiente(ejecucion: Ejecucion): Promise<boolean> {
    if (!(await espera.checkInternet())) return false;
    const legibles = getActivos()
      .map(({ id }) => id)
      .filter(canReadPendienteDe);
    const count = () =>
      pendiente.fichas.length + pendiente.porBuscar.length + Number(pendiente.ultimos);
    const before = count();
    try {
      await readLate(legibles, ejecucion);
    } catch (error) {
      if (ejecucion.signal.aborted) throw error;
      // Sin internet puede fallar antes la API que un Sitio.
      const isApiFailure = !(error instanceof RevisionStopped || error instanceof SinInternet);
      if (isApiFailure && (await espera.checkInternet())) throw error;
    }
    for (const id of legibles) {
      if (!hasPendiente(id)) espera.succeeded(id);
      // Su verificación no se repite: se espera a que alguien la pase.
      else if (!isBlocked(id)) await espera.failed(id);
    }
    return count() < before;
  }

  /** Cambia los Últimos agregados por los del Sitio principal, que volvió. */
  async function readLateUltimos(visit: Visit) {
    try {
      // Los Animes nuevos los trae la siguiente Revisión: sin el candado no se suben.
      const { ultimos } = await visit(
        (options) => sitios.readInicio(sitioPrincipal.id, options),
        silent,
      );
      await api.saveLateUltimosAgregados(ultimos);
      pendiente.ultimos = false;
      onUltimosSaved();
    } catch (error) {
      // Quedan para cuando vuelva otra vez.
      if (!isSitioFailure(error)) throw error;
    }
  }

  return {
    review,
    readPendiente,
    /** Se puede usar alguno. */
    canRead: () => !isUnavailable(sitioPrincipal.id) || !isUnavailable(sitioRespaldo.id),
    /** Faltó algo de un Sitio que ya se puede usar, y no hay que esperar para repetirlo. */
    canReadPendiente: () => getActivos().some(({ id }) => canReadPendienteDe(id)),
  };
}
