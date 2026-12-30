import {
  type AnimeAtrasado,
  type EmparejamientoResult,
  type FichaPorEmparejar,
  type FichaPorRevisar,
  type FichaRef,
  type FichaUpload,
  fichaKey,
  isActivo,
  isSameFicha,
  type ListedEpisodios,
  porSitio,
  type RevisionFicha,
  type Sitio,
  type SitioId,
  sitioOf,
} from "@rice-anime/shared";
import type { RevisionRunning } from "../shared/revision.ts";
import { noDisponible } from "../shared/sitios.ts";
import { emparejar, type LectorDeFichas, type Visitar } from "./emparejar.ts";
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
import type { ConActivos } from "./sitios/activos.ts";
import type { Horario } from "./sitios/adapter.ts";
import type { ReadOptions } from "./sitios/browser.ts";
import type { Sitios } from "./sitios/sitios.ts";

export interface LecturaOptions extends Pick<Session, "request">, ConActivos {
  /** Los cambios de su estado van a `sitiosChanged`, en la Revisión. */
  sitios: Pick<
    Sitios,
    | "getState"
    | "restUntil"
    | "readInicio"
    | "hasHorario"
    | "readHorario"
    | "readAnime"
    | "readBusqueda"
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
  /** Se buscó en otro Sitio un Anime que va atrasado, y la API ya sabe cómo quedó. */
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
  /** Si falla el Sitio, lo que quede no espera a la siguiente Revisión: se repite antes. */
  keepsFailed?: boolean;
}

/** La lectura de los Animes seguidos en una Revisión. */
interface LecturaDeSeguidos {
  lote: Lote;
  /** Lo que no se va pudiendo leer. */
  porRepetir: Pendiente;
  ejecucion: EjecucionDeRevision;
}

/** Se fue internet: nada de lo que se lea ahora dice cómo está un Sitio. */
class SinInternet extends Error {
  override name = "SinInternet";
}

/** Una Ficha por leer, y de qué Anime es: con leer una de las suyas basta. */
interface PorLeer extends FichaPorRevisar {
  anime: string;
}

/** Un Anime que se busca en un Sitio. */
interface PorBuscar {
  sitio: SitioId;
  anime: FichaPorEmparejar;
}

/** Lo que la última no pudo leer. Se lee en cuanto se puede. */
interface Pendiente {
  /** Las del Sitio que la llevaba y falló, las de los que van antes, y las de otro por su verificación. */
  fichas: PorLeer[];
  /** Los atrasados que no pudo buscar en un Sitio por su verificación. */
  porBuscar: PorBuscar[];
  /**
   * De qué Sitio son los Últimos agregados, si no son del primero: al volver uno de los que van antes se cambian
   * por los suyos.
   */
  ultimos: SitioId | null;
}

const nada = (): Pendiente => ({ fichas: [], porBuscar: [], ultimos: null });

type Progress = ReturnType<typeof createProgress>;

/** Por dónde va una ejecución. La cuenta es una sola, para todos los Sitios. */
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

/** Las mismas, sin repetir ninguna. */
const unicas = (fichas: PorLeer[]) => [
  ...new Map(fichas.map((one) => [fichaKey(one), one])).values(),
];

/** ¿Tiene una Ficha los Episodios que le faltan a un atrasado? `episodios` son los que se acaban de leer. */
function hasFaltan(
  { esperado, saltado }: NonNullable<AnimeAtrasado["faltan"]>,
  episodios: FichaUpload["episodios"],
  listed: ListedEpisodios | null,
) {
  const isRead = (number: number) => episodios.some((one) => one.number === number);
  // De la lista que ya se conocía solo se leen los que van después. Si el saltado estuviera ahí, no faltaría.
  const hasEsperado = esperado === null || isRead(esperado) || (listed?.last ?? -1) >= esperado;
  return hasEsperado && (saltado === null || isRead(saltado));
}

/**
 * Lo que una Revisión lee de los Sitios. La lleva el primero de los activos que se pueda usar: da los Últimos
 * agregados y las Fichas que tenga. Si falla, sigue el que va después. De los demás se leen las Fichas de los
 * Animes que no están en él, y las de los que van atrasados, y su fallo no la cancela. Al final van las de los
 * Animes nuevos, que todavía no sigue nadie. Recuerda lo que no pudo leer.
 */
export function createLectura(options: LecturaOptions) {
  const { request, sitios, api, espera, onEpisodiosSaved, onUltimosSaved, onSearched, getActivos } =
    options;
  const isBlocked = (id: SitioId) => sitios.getState()[id].isBlocked;
  const isUnavailable = (id: SitioId) => noDisponible(sitios.getState()[id]) !== null;
  /** Ya se sabe que no responde o que cambió. A uno que pide la verificación sí se le pregunta. */
  const isCaido = (id: SitioId) => sitios.getState()[id].caida !== null;
  let pendiente = nada();

  /** Qué lugar ocupa entre los activos. Uno apagado va después de todos. */
  const orderOf = (id: SitioId) => {
    const index = getActivos().findIndex((sitio) => sitio.id === id);
    return index < 0 ? Number.POSITIVE_INFINITY : index;
  };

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

  /** Alguno de los que van antes que ese pide la verificación. */
  const isAskedBefore = (id: SitioId) =>
    getActivos()
      .slice(0, orderOf(id))
      .some((sitio) => isBlocked(sitio.id));

  /** El Usuario ya sabe que hace falta alguna verificación: no se le pide también la de ese Sitio. */
  const isAskedAny = (
    id: SitioId,
    { isAlreadyAsked }: Pick<EjecucionDeRevision, "isAlreadyAsked">,
  ) => isAlreadyAsked() || isAskedBefore(id);

  /**
   * Cómo se lee el Sitio que lleva la Revisión. Mientras haya otro después no se espera su verificación. La del
   * último sí, salvo que ya se haya pedido alguna: entonces solo se prueba.
   */
  function leadOptions(id: SitioId, ejecucion: EjecucionDeRevision): Partial<ReadOptions> {
    const isLast = id === getActivos().at(-1)?.id;
    if (!isLast && orderOf(id) === 0) return askOnly;
    if (isAskedAny(id, ejecucion)) return { whenAsked: "probe" };
    return isLast ? {} : askOnly;
  }

  /** Lee el inicio y las Fichas que sigue algún Usuario. */
  async function readSeguidas(
    porLeer: RevisionFicha[],
    lote: Lote,
    ejecucion: EjecucionDeRevision,
  ) {
    const { progress } = lote;
    const orden = getActivos();
    if (ejecucion.signal.aborted) throw new RevisionStopped("stopped");
    pendiente = nada();
    const start = orden.find(({ id }) => !isUnavailable(id)) ?? orden.at(-1);
    if (!start) throw new RevisionStopped("unresponsive");
    ejecucion.onStart(progress.at(start.id));

    // Lo primero: si la Revisión se cancela después, la lista ya quedó al día.
    const { lead, inicio } = await readInicio(orden, lote, ejecucion);
    await api.saveInicio(inicio);
    onUltimosSaved();

    const porRepetir = nada();
    if (lead !== orden[0]?.id) porRepetir.ultimos = lead;
    const lectura = { lote, porRepetir, ejecucion };
    await readPorOrden(orden, lead, porLeer, lectura);
    // Al último no le sigue nadie donde mirar lo que le falta.
    const first = orden.findIndex(({ id }) => !isUnavailable(id));
    if (first >= 0 && first < orden.length - 1) await readAtrasados(orden.slice(first), lectura);
    pendiente = porRepetir;
  }

  /**
   * Lee cada Anime en el primer Sitio que lo tiene, desde el que lleva la Revisión. Si uno falla, los que le
   * quedaban pasan al siguiente que los tenga.
   */
  async function readPorOrden(
    orden: readonly Sitio[],
    lead: SitioId,
    porLeer: RevisionFicha[],
    { lote, porRepetir, ejecucion }: LecturaDeSeguidos,
  ) {
    const { progress } = lote;
    const animes = porLeer.map(({ respaldos, ...own }) =>
      [own, ...respaldos].map((ficha): PorLeer => ({ ...ficha, anime: fichaKey(own) })),
    );
    const colas = porSitio((): PorLeer[] => []);
    /** Los pone en la cola del primero de esos Sitios que los tenga, delante de los que ya estaban. */
    const pasar = (pasan: PorLeer[][], siguientes: readonly Sitio[]) => {
      const nuevas = porSitio((): PorLeer[] => []);
      for (const fichas of pasan) {
        const next = siguientes.find(({ id }) => fichas.some(({ sitio }) => sitio === id));
        if (!next) continue;
        const suyas = fichas.filter(({ sitio }) => sitio === next.id);
        nuevas[next.id].push(...suyas.filter(({ alreadyRevised }) => !alreadyRevised));
      }
      for (const { id } of siguientes) colas[id] = unicas([...nuevas[id], ...colas[id]]);
      progress.setLeft(siguientes.reduce((sum, { id }) => sum + colas[id].length, 0));
    };

    const leadIndex = orden.findIndex(({ id }) => id === lead);
    const anteriores = new Set(orden.slice(0, leadIndex).map(({ id }) => id));
    const isAnterior = ({ sitio }: PorLeer) => anteriores.has(sitio);
    const siguientes = orden.slice(leadIndex);
    pasar(
      animes.filter((fichas) => !fichas.some(isAnterior)),
      siguientes,
    );
    pasar(
      animes.filter((fichas) => fichas.some(isAnterior)),
      siguientes,
    );
    // Estas se leen también cuando vuelvan sus Sitios.
    porRepetir.fichas.push(
      ...unicas(animes.flat().filter((one) => isAnterior(one) && !one.alreadyRevised)),
    );

    for (const [index, sitio] of siguientes.entries()) {
      const cola = colas[sitio.id];
      if (cola.length === 0) continue;
      const isLeading = orden.slice(0, leadIndex + index).every(({ id }) => isUnavailable(id));
      // Lo que solo está en uno caído no se revisa.
      const isSkipped = !isLeading && isCaido(sitio.id);
      if (sitio !== orden[0] && !isSkipped) progress.show(sitio.id);
      const readSuyas = () =>
        isLeading
          ? readLeading(sitio, cola, lote, leadOptions(sitio.id, ejecucion))
          : readAside(sitio, cola, lote, isAskedBefore(sitio.id) ? silent : askOnly, {
              needsHorario: true,
            });
      const { left, pendientes } = isSkipped ? { left: cola, pendientes: [] } : await readSuyas();
      porRepetir.fichas.push(...pendientes);
      if (left.length === 0) continue;
      const keys = new Set(left.map(fichaKey));
      const pasan = animes.filter((fichas) => fichas.some((one) => keys.has(fichaKey(one))));
      pasar(pasan, siguientes.slice(index + 1));
    }
  }

  /**
   * Los que van atrasados se miran en los Sitios que siguen, por orden, hasta el primero que tenga lo que les
   * falta. En uno donde a alguien le falta su Ficha, se busca.
   */
  async function readAtrasados(
    siguientes: readonly Sitio[],
    { lote, porRepetir }: Pick<LecturaDeSeguidos, "lote" | "porRepetir">,
  ) {
    const { progress } = lote;
    const atrasados = (await api.getAtrasados()).map((anime) => ({ anime, isFound: false }));
    type Atrasado = (typeof atrasados)[number];
    /** Anota si ya lo tiene. Si la API no dice qué falta, es que no hay más de un Sitio donde mirar. */
    const look = (
      one: Atrasado,
      episodios: FichaUpload["episodios"],
      listed: ListedEpisodios | null,
    ) => {
      const { faltan } = one.anime;
      if (faltan && hasFaltan(faltan, episodios, listed)) one.isFound = true;
    };
    const sinLeer: PorLeer[] = [];
    const sinBuscar: PorBuscar[] = [];

    for (const sitio of siguientes) {
      const { id } = sitio;
      if (isCaido(id)) continue;
      const fichasDe = ({ anime }: Atrasado) => anime.respaldos.filter((one) => one.sitio === id);
      const isToSearch = ({ anime }: Atrasado) =>
        anime.porBuscar?.includes(id) ?? anime.needsSearch;
      const isSiguiente = ({ anime }: Atrasado) => orderOf(id) > orderOf(anime.sitio);
      const quedan = atrasados.filter((one) => !one.isFound && isSiguiente(one));
      const suyas = quedan.flatMap((one) =>
        fichasDe(one).map((ficha) => ({ ...ficha, anime: fichaKey(one.anime), de: one })),
      );
      // Las que ya leyó esta Revisión, u otra hace poco. Si además hay que buscarlo, lo dice la búsqueda.
      for (const { de, listed, alreadyRevised } of suyas)
        if (alreadyRevised && !isToSearch(de)) look(de, [], listed);
      const porLeer = suyas.filter(({ alreadyRevised }) => !alreadyRevised);
      const porBuscar = quedan.filter(isToSearch);
      if (porLeer.length + porBuscar.length === 0) continue;
      progress.add(porLeer.length + porBuscar.length);
      progress.show(id);

      const save: Lote["save"] = async (ficha, leido) => {
        await lote.save(ficha, leido);
        for (const one of porLeer)
          if (isSameFicha(one, ficha) && !isToSearch(one.de))
            look(one.de, leido.episodios, leido.listed ?? one.listed);
      };
      const read = await readAside(sitio, porLeer, { ...lote, save }, silent);
      sinLeer.push(...read.pendientes);
      const buscados = porBuscar.map(({ anime }) => anime);
      const searched = await searchAside(sitio, buscados, lote, (anime, leido) => {
        const one = porBuscar.find((other) => other.anime === anime);
        if (one) look(one, leido.episodios, leido.listed ?? null);
      });
      sinBuscar.push(...searched.pendientes.map((anime) => ({ sitio: id, anime })));
    }

    // Si después se encontró en otro, ya no hace falta.
    const found = new Set(
      atrasados.filter(({ isFound }) => isFound).map(({ anime }) => fichaKey(anime)),
    );
    porRepetir.fichas.push(...sinLeer.filter(({ anime }) => !found.has(anime)));
    porRepetir.porBuscar.push(...sinBuscar.filter(({ anime }) => !found.has(fichaKey(anime))));
  }

  /** Lee las Fichas que faltan de los Animes nuevos: de cada uno hay que saber si ya tiene Episodios. */
  async function readNuevos(lote: Lote, ejecucion: EjecucionDeRevision) {
    const { progress } = lote;
    const activos = getActivos();
    const yaPendientes = new Set(pendiente.fichas.map(fichaKey));
    const porLeer = (await api.getNuevosPorLeer())
      .filter((one) => !one.alreadyRevised && !yaPendientes.has(fichaKey(one)))
      .filter((one) => isActivo(activos, one.sitio))
      .map((one): PorLeer => ({ ...one, anime: fichaKey(one) }));
    // Las de un Sitio que no se puede usar esperan a que vuelva.
    pendiente.fichas.push(...porLeer.filter(({ sitio }) => isUnavailable(sitio)));
    const legibles = porLeer.filter(({ sitio }) => !isUnavailable(sitio));
    progress.add(legibles.length);
    for (const sitio of activos) {
      const suyas = legibles.filter((one) => one.sitio === sitio.id);
      if (suyas.length === 0) continue;
      progress.show(sitio.id);
      const isOther = sitio !== activos[0] && isAskedAny(sitio.id, ejecucion);
      const read = await readAside(sitio, suyas, lote, isOther ? silent : askOnly);
      pendiente.fichas.push(...read.pendientes);
    }
  }

  /**
   * Lee el inicio del primer Sitio que se pueda usar, que es quien lleva la Revisión: uno tras otro, nunca dos a
   * la vez. Solo espera al Usuario si hace falta una verificación para leer alguno.
   */
  async function readInicio(
    orden: readonly Sitio[],
    { visit, progress }: Lote,
    ejecucion: EjecucionDeRevision,
  ) {
    const readFrom = async (sitio: SitioId, changes: Partial<ReadOptions>) => {
      const inicio = await visit((options) => sitios.readInicio(sitio, options), changes);
      return { lead: sitio, inicio };
    };
    const wasAsked = new Set(orden.map(({ id }) => id).filter(isBlocked));
    let failure: unknown;
    let hasWaited = false;
    for (const [index, { id }] of orden.entries()) {
      if (index > 0) progress.show(id);
      const changes = leadOptions(id, ejecucion);
      hasWaited = changes.whenAsked === undefined;
      try {
        return await readFrom(id, changes);
      } catch (error) {
        const isLast = index === orden.length - 1;
        if (!isSitioFailure(error) || !(isLast || isUnavailable(id))) throw error;
        failure = error;
      }
    }
    const asking = orden.find(({ id }) => isBlocked(id));
    if (!asking || hasWaited) throw failure;
    // No queda ninguno: hace falta la del primero que la pide. Si el Usuario ya lo sabe, no se retiene el
    // candado, que otro Dispositivo puede aprovechar.
    if (ejecucion.isAlreadyAsked()) throw new RevisionStopped("verification");
    progress.show(asking.id);
    return readFrom(asking.id, { notifyAgain: wasAsked.has(asking.id) });
  }

  /**
   * Lee Fichas del Sitio que lleva la Revisión. Devuelve las que quedan, si dejó de estar disponible. Si no hay
   * otro después, falla.
   */
  async function readLeading(
    { id }: Sitio,
    fichas: PorLeer[],
    lote: Lote,
    options: Partial<ReadOptions>,
  ) {
    const cola = [...fichas];
    const visit = withOptions(lote.visit, options);
    try {
      await readFichas(cola, { ...lote, visit }, await readHorario(id, visit));
    } catch (error) {
      const isLast = id === getActivos().at(-1)?.id;
      if (!isSitioFailure(error) || isLast || !isUnavailable(id)) throw error;
    }
    return { left: cola, pendientes: cola };
  }

  /** El horario de un Sitio, o `null` si no lo da o no se pudo leer: solo sirve para la fecha prevista y la del último Episodio. */
  async function readHorario(id: SitioId, visit: Visit) {
    if (!sitios.hasHorario(id)) return null;
    try {
      return await visit((options) => sitios.readHorario(id, options));
    } catch (error) {
      if (!isSitioFailure(error) || error.reason === "verification") throw error;
      console.error(`No se pudo leer el horario de ${sitioOf(id).name}: ${error.reason}`);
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
   * Hace en un Sitio algo que no cambia cómo termina la Revisión, y devuelve lo que quedó sin hacer (`left`) y
   * lo que no espera a la siguiente (`pendientes`): si pide la verificación no la espera, y se hace al pasarla.
   * Con `keepsFailed`, también lo que falló.
   */
  async function aside<T>(
    { name }: Sitio,
    todos: T[],
    what: string,
    { keepsFailed = false }: Lote,
    run: (cola: T[]) => Promise<void>,
  ): Promise<{ left: T[]; pendientes: T[] }> {
    const cola = [...todos];
    try {
      await run(cola);
      return { left: [], pendientes: [] };
    } catch (error) {
      if (!isSitioFailure(error)) throw error;
      if (error.reason === "verification") return { left: cola, pendientes: cola };
      console.error(`No se pudo ${what} ${name}: ${error.reason}`);
      return { left: cola, pendientes: keepsFailed ? cola : [] };
    }
  }

  /** `needsHorario`: hace falta la fecha prevista de esas Fichas. */
  const readAside = (
    sitio: Sitio,
    fichas: PorLeer[],
    lote: Lote,
    options: Partial<ReadOptions>,
    { needsHorario = false } = {},
  ) =>
    aside(sitio, fichas, "revisar", lote, async (cola) => {
      if (cola.length === 0) return;
      const visit = withOptions(lote.visit, options);
      const horario = needsHorario ? await readHorario(sitio.id, visit) : null;
      await readFichas(cola, { ...lote, visit }, horario);
    });

  /** Busca en un Sitio la Ficha de los que van atrasados. `onPaired` recibe lo que se leyó de ella. */
  function searchAside(
    sitio: Sitio,
    animes: FichaPorEmparejar[],
    lote: Lote,
    onPaired: (anime: FichaPorEmparejar, leido: FichaUpload) => void = () => {},
  ) {
    const { id, name } = sitio;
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
    return aside(sitio, animes, "buscar en", lote, (cola) =>
      drain(cola, async (anime) => {
        let leido: FichaUpload | null = null;
        const reader: LectorDeFichas = {
          readBusqueda: sitios.readBusqueda,
          async readAnime(ficha, options) {
            const reading = await sitios.readAnime(ficha, options);
            if (reading.status === "read") leido = reading.value?.ficha ?? null;
            return reading;
          },
        };
        const found = await emparejar(anime, id, { request, reader, visit: visitar });
        if (found?.result === "paired" && leido) onPaired(anime, leido);
        if (found) onSearched(found.result);
        else console.error(`No se pudo leer ${name} al buscar ${fichaKey(anime)}`);
        lote.progress.read(id);
      }),
    );
  }

  /** Los Últimos agregados son de uno que va después de ese. */
  const isUltimosAfter = (id: SitioId) =>
    pendiente.ultimos !== null && orderOf(id) < orderOf(pendiente.ultimos);

  /** Faltó algo de ese Sitio. */
  const hasPendiente = (id: SitioId) =>
    pendiente.fichas.some(({ sitio }) => sitio === id) ||
    pendiente.porBuscar.some(({ sitio }) => sitio === id) ||
    isUltimosAfter(id);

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
  async function readLate(legibles: readonly Sitio[], { signal, onProgress }: Ejecucion) {
    const isLegible = ({ sitio }: { sitio: SitioId }) => isActivo(legibles, sitio);
    const total =
      pendiente.fichas.filter(isLegible).length + pendiente.porBuscar.filter(isLegible).length;
    const progress = createProgress({ read: 0, total }, onProgress);
    const save: Lote["save"] = async (ficha, leido) => {
      await api.saveLateFicha(ficha, leido);
      const leida = pendiente.fichas.find((one) => fichaKey(one) === fichaKey(ficha));
      // Si después se corta, esta ya no falta. Tampoco las del mismo Anime en los Sitios que van después.
      const isSobrante = (one: PorLeer) =>
        one.anime === leida?.anime && orderOf(one.sitio) > orderOf(ficha.sitio);
      progress.add(-pendiente.fichas.filter((one) => isLegible(one) && isSobrante(one)).length);
      pendiente.fichas = pendiente.fichas.filter((one) => one !== leida && !isSobrante(one));
    };
    const lote: Lote = { visit: createLateVisits(signal), progress, save, keepsFailed: true };

    for (const sitio of legibles) {
      const { id } = sitio;
      const isSuya = (one: { sitio: SitioId }) => one.sitio === id;
      if (isUltimosAfter(id)) await readLateUltimos(id, lote.visit);
      const fichas = pendiente.fichas.filter(isSuya);
      const porBuscar = pendiente.porBuscar.filter(isSuya);
      if (fichas.length + porBuscar.length === 0) continue;
      progress.show(id);
      const read = await readAside(sitio, fichas, lote, askOnly, { needsHorario: true });
      pendiente.fichas = [...pendiente.fichas.filter((one) => !isSuya(one)), ...read.pendientes];
      const animes = porBuscar.map(({ anime }) => anime);
      const searched = await searchAside(sitio, animes, lote);
      pendiente.porBuscar = [
        ...pendiente.porBuscar.filter((one) => !isSuya(one)),
        ...searched.pendientes.map((anime) => ({ sitio: id, anime })),
      ];
    }
  }

  /**
   * Lee lo que faltó de los Sitios que ya se pueden usar, y devuelve si ahora falta menos. Lo que falle se
   * queda para cuando acabe su espera. Falla si falla la API.
   */
  async function readPendiente(ejecucion: Ejecucion): Promise<boolean> {
    if (!(await espera.checkInternet())) return false;
    const legibles = getActivos().filter(({ id }) => canReadPendienteDe(id));
    const count = () =>
      pendiente.fichas.length +
      pendiente.porBuscar.length +
      getActivos().filter(({ id }) => isUltimosAfter(id)).length;
    const before = count();
    try {
      await readLate(legibles, ejecucion);
    } catch (error) {
      if (ejecucion.signal.aborted) throw error;
      // Sin internet puede fallar antes la API que un Sitio.
      const isApiFailure = !(error instanceof RevisionStopped || error instanceof SinInternet);
      if (isApiFailure && (await espera.checkInternet())) throw error;
    }
    for (const { id } of legibles) {
      if (!hasPendiente(id)) espera.succeeded(id);
      // Su verificación no se repite: se espera a que alguien la pase.
      else if (!isBlocked(id)) await espera.failed(id);
    }
    return count() < before;
  }

  /** Cambia los Últimos agregados por los de ese Sitio, que volvió y va antes que el de ahora. */
  async function readLateUltimos(id: SitioId, visit: Visit) {
    try {
      // Los Animes nuevos los trae la siguiente Revisión: sin el candado no se suben.
      const { ultimos } = await visit((options) => sitios.readInicio(id, options), silent);
      await api.saveLateUltimosAgregados(ultimos);
      pendiente.ultimos = orderOf(id) === 0 ? null : id;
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
    canRead: () => getActivos().some(({ id }) => !isUnavailable(id)),
    /** Alguno pide la verificación. */
    isAsked: () => getActivos().some(({ id }) => isBlocked(id)),
    /** Faltó algo de un Sitio que ya se puede usar, y no hay que esperar para repetirlo. */
    canReadPendiente: () => getActivos().some(({ id }) => canReadPendienteDe(id)),
  };
}
