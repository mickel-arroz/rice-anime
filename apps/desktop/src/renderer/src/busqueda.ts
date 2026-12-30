import { fichaKey, type Sitio, type SitioId, sitioOf } from "@rice-anime/shared";
import type { DesktopRequests } from "../../shared/ipc.ts";
import {
  type AnimeEncontrado,
  isComoCaido,
  type NoDisponible,
  noDisponible,
  type PaginaDeBusqueda,
  type Pedido,
  type SitioReading,
  type SitiosState,
} from "../../shared/sitios.ts";

/** Las páginas cargadas de un Sitio, juntas, o por qué no se pudo leer. */
type Lectura = Exclude<SitioReading<PaginaDeBusqueda>, { status: "cancelled" }>;

export interface AnimeSearch {
  /** La misma mientras el Usuario no busque otra vez, aunque se repita o pase a otro Sitio. */
  id: string;
  text: string;
  /** Lo que dio cada Sitio. Los que faltan no se han mirado. */
  lecturas: Partial<Record<SitioId, Lectura>>;
  /** Los que no se leyeron porque estaban caídos: cuando vuelvan, se pueden mirar. */
  caidos: SitioId[];
  /** Donde se está buscando ahora, o `null` si ya terminó. */
  buscando: SitioId | null;
  /** El que se ve cuando no se está buscando. */
  viendo: SitioId;
  /** Lo que se ve no lo pidió el Usuario: es del primer Sitio que no está caído. */
  isAutomatic: boolean;
  /**
   * Cómo va la página que se pidió de más, o por qué falló. `null` si no se pidió ninguna. Va aparte de lo que ya
   * se cargó: si falla, no se pierde.
   */
  siguiente: "loading" | NoDisponible | null;
}

/** De qué Sitios se dispone: los activos, por prioridad, y cómo está cada uno ahora. */
export interface Donde {
  activos: readonly Sitio[];
  sitios: SitiosState;
}

/** Ese Sitio, tal como lo dice la lista de activos. Si se acaba de apagar, como lo conoce la app. */
const sitioEn = (activos: readonly Sitio[], id: SitioId) =>
  activos.find((sitio) => sitio.id === id) ?? sitioOf(id);

/** El Usuario pulsó "Reintentar". */
const reintento: Pedido = { isRetry: true };

type Api = Pick<DesktopRequests, "searchAnimes" | "getSitiosState" | "cancelSearch">;

const hasResults = ({ lecturas }: AnimeSearch, id: SitioId) => {
  const lectura = lecturas[id];
  return lectura?.status === "read" && lectura.value.animes.length > 0;
};

/** Falta que el Usuario pase su verificación. A uno libre no se le espera: está como caído. */
const isWaiting = ({ id, isLibre }: Sitio, sitios: SitiosState) => !isLibre && sitios[id].isBlocked;

/** Ya se sabe qué da. No lo está si no se pudo leer y ahora sí se podría. */
function isMirado({ lecturas, caidos }: AnimeSearch, sitio: Sitio, sitios: SitiosState) {
  const lectura = lecturas[sitio.id];
  if (!lectura) return false;
  if (caidos.includes(sitio.id)) return isComoCaido(sitio, noDisponible(sitios[sitio.id]));
  return lectura.status !== "verification" || isWaiting(sitio, sitios);
}

/** Los que faltan por mirar, por prioridad. El que espera la verificación se puede dejar atrás. */
const porMirar = (search: AnimeSearch, { activos, sitios }: Donde) =>
  activos.filter(
    (sitio) =>
      !isMirado(search, sitio, sitios) &&
      !(search.buscando === sitio.id && isWaiting(sitio, sitios)),
  );

/** Deja donde se estaba buscando. Si esperaba la verificación, queda dicho que la pide. */
function leave(search: AnimeSearch, { activos, sitios }: Donde): AnimeSearch {
  const { buscando, lecturas } = search;
  const left = { ...search, buscando: null, siguiente: null, isAutomatic: false };
  if (!buscando || !isWaiting(sitioEn(activos, buscando), sitios)) return left;
  return { ...left, lecturas: { ...lecturas, [buscando]: { status: "verification" } } };
}

/**
 * Hace las búsquedas, un Sitio cada vez. `onChange` recibe la que hay que mostrar, o `null` al cerrarla: si
 * mientras tanto cambió, un resultado que llegue tarde ya no interesa.
 */
export function createBuscador(api: Api, onChange: (search: AnimeSearch | null) => void) {
  let latest: AnimeSearch | null = null;
  const show = (next: AnimeSearch | null) => {
    latest = next;
    onChange(next);
  };

  /** Busca en ese Sitio. `null` si el resultado ya no interesa. */
  async function lookIn(
    search: AnimeSearch,
    sitio: Sitio,
    pedido: Pedido,
  ): Promise<AnimeSearch | null> {
    const { id, isLibre } = sitio;
    const started: AnimeSearch = { ...search, buscando: id, siguiente: null };
    show(started);
    // A uno libre no se le pasa la verificación: se prueba por si ya no la pide.
    const whenAsked = isLibre ? "probe" : "wait";
    const lectura = await api.searchAnimes(id, search.text, { whenAsked, ...pedido });
    const why =
      lectura.status === "read" || lectura.status === "verification"
        ? null
        : noDisponible((await api.getSitiosState())[id]);
    if (latest !== started || lectura.status === "cancelled") return null;
    const isCaido = isComoCaido(sitio, lectura.status === "verification" ? "verification" : why);
    const otros = search.caidos.filter((caido) => caido !== id);
    return {
      ...started,
      buscando: null,
      lecturas: { ...search.lecturas, [id]: lectura },
      caidos: isCaido ? [...otros, id] : otros,
    };
  }

  /** Busca en el primero y, mientras estén caídos, en los siguientes. */
  async function run(
    { id, text }: Pick<AnimeSearch, "id" | "text">,
    activos: readonly Sitio[],
    pedido: Pedido = {},
  ) {
    const [primero] = activos;
    if (!primero) return;
    let search: AnimeSearch = {
      ...{ id, text, lecturas: {}, caidos: [], buscando: null, viendo: primero.id },
      ...{ isAutomatic: true, siguiente: null },
    };
    for (const sitio of activos) {
      const next = await lookIn(search, sitio, pedido);
      if (!next) return;
      search = { ...next, viendo: sitio.id };
      if (!next.caidos.includes(sitio.id)) break;
    }
    show(search);
  }

  /** Busca en esos, y para en el primero con resultados. Si ninguno los tiene, siguen los que se veían. */
  async function lookInEach(from: AnimeSearch, porBuscar: readonly Sitio[], pedido: Pedido = {}) {
    let search = from;
    for (const sitio of porBuscar) {
      const next = await lookIn(search, sitio, pedido);
      if (!next) return;
      const isFound = hasResults(next, sitio.id);
      search = isFound || !hasResults(next, next.viendo) ? { ...next, viendo: sitio.id } : next;
      if (isFound) break;
    }
    show(search);
  }

  return {
    /** Empieza una búsqueda. */
    start: (text: string, { activos }: Donde) => run({ id: crypto.randomUUID(), text }, activos),

    /** Busca lo mismo en los que faltan por mirar. */
    searchOtros: (search: AnimeSearch, donde: Donde) =>
      lookInEach(leave(search, donde), porMirar(search, donde)),

    /** Vuelve a lo que dio ese Sitio, sin buscar otra vez. Si pide la verificación, la espera y sigue. */
    async view(search: AnimeSearch, sitio: Sitio, donde: Donde) {
      if ((search.buscando ?? search.viendo) === sitio.id) return;
      const left = leave(search, donde);
      if (left.lecturas[sitio.id]?.status === "verification") {
        const otros = porMirar(left, donde).filter(({ id }) => id !== sitio.id);
        return lookInEach(left, [sitio, ...otros]);
      }
      show({ ...left, viendo: sitio.id });
      await api.cancelSearch();
    },

    /** Lee la página siguiente de lo que se ve. Pulsar otra vez mientras carga no pide otra. */
    async loadMore(search: AnimeSearch, { activos }: Donde) {
      const lectura = search.lecturas[search.viendo];
      const page = lectura?.status === "read" && lectura.value.nextPage;
      if (!page || search.buscando || search.siguiente === "loading" || search !== latest) return;
      const started: AnimeSearch = { ...search, siguiente: "loading" };
      show(started);
      // Si falla se dice, y no se sigue en otro Sitio: serían resultados de los dos.
      const whenAsked = sitioEn(activos, search.viendo).isLibre ? "probe" : "ask";
      const options = { whenAsked, page, ...(search.siguiente && reintento) } as const;
      const next = await api.searchAnimes(search.viendo, search.text, options);
      if (latest === started) show(withPage(started, next));
    },

    /** Repite la que falló. */
    retry: (search: AnimeSearch, { activos }: Donde) =>
      search.isAutomatic
        ? run(search, activos, reintento)
        : lookInEach(search, [sitioEn(activos, search.viendo)], reintento),

    /**
     * Cambió qué Sitios hay, o cómo están. Si volvió uno de más prioridad y todavía no hay nada que ver, o si se
     * apagó el que se ve, empieza otra vez.
     */
    async sitiosChanged(search: AnimeSearch, { activos, sitios }: Donde) {
      const shown = search.buscando ?? search.viendo;
      const place = activos.findIndex(({ id }) => id === shown);
      const isBack = activos
        .slice(0, Math.max(place, 0))
        .some((one) => search.caidos.includes(one.id) && !isMirado(search, one, sitios));
      const isRead = !search.buscando && search.lecturas[shown]?.status === "read";
      if (place < 0 || (search.isAutomatic && !isRead && isBack)) await run(search, activos);
    },

    close() {
      show(null);
      return api.cancelSearch();
    },
  };
}

/** La búsqueda, con otra página al final de lo que ya se veía. Si no se pudo leer, eso sigue igual. */
export function withPage(search: AnimeSearch, next: SitioReading<PaginaDeBusqueda>): AnimeSearch {
  const { viendo, lecturas } = search;
  const shown = lecturas[viendo];
  if (next.status === "cancelled" || shown?.status !== "read")
    return { ...search, siguiente: null };
  if (next.status !== "read") return { ...search, siguiente: next.status };
  // Entre una página y otra, el Sitio puede haber movido alguno.
  const byKey = new Map(shown.value.animes.map((anime) => [fichaKey(anime), anime]));
  for (const anime of next.value.animes) {
    if (!byKey.has(fichaKey(anime))) byKey.set(fichaKey(anime), anime);
  }
  const lectura = { ...next, value: { ...next.value, animes: [...byKey.values()] } };
  return { ...search, lecturas: { ...lecturas, [viendo]: lectura }, siguiente: null };
}

/**
 * Si se puede cargar otra página: `none` si ya están todas, y `unknown` si el Sitio no lo dice. Las demás son
 * que se puede pedir, que se está cargando o por qué falló, y entonces se puede pedir otra vez.
 */
export type Siguiente = "unknown" | "none" | "ready" | "loading" | NoDisponible;

/** Un Sitio en el recorrido, y cómo va. */
export interface Paso {
  sitio: Sitio;
  va:
    | { name: "sin-mirar" | "buscando" | "verification" | "no-responde" }
    /** `hasMore`: son los que cargaron, y quedan más. */
    | { name: "read"; count: number; hasMore: boolean };
  /** Es el que se ve. Mientras se busca no se ve ninguno. */
  isCurrent: boolean;
  /** Se puede volver a él. */
  canView: boolean;
}

/** Lo que se muestra de una búsqueda. Los resultados son siempre de un solo Sitio. */
export interface Busqueda {
  /** Los Sitios activos, por prioridad. */
  pasos: Paso[];
  contenido:
    | { name: "loading"; sitio: Sitio }
    | { name: "problem"; sitio: Sitio; problem: NoDisponible }
    | { name: "results"; sitio: Sitio; animes: AnimeEncontrado[]; siguiente: Siguiente };
  /** Quedan Sitios por mirar, contando el que se está mirando. */
  quedanOtros: boolean;
  /** Se miraron todos, y ninguno tiene nada. */
  isEnNinguno: boolean;
}

/** Qué se muestra de una búsqueda, según qué Sitios hay y cómo están ahora. */
export function busquedaFor(search: AnimeSearch, donde: Donde): Busqueda {
  const { activos, sitios } = donde;
  const contenido = contenidoOf(search, donde);
  const pasos = activos.map((sitio): Paso => {
    const va = vaOf(search, sitio, sitios);
    return {
      ...{ sitio, va },
      isCurrent: contenido.name !== "loading" && contenido.sitio.id === sitio.id,
      canView: va.name === "verification" || (va.name === "read" && va.count > 0),
    };
  });
  return {
    ...{ pasos, contenido },
    quedanOtros: activos.length > 1 && porMirar(search, donde).length > 0,
    isEnNinguno: pasos.every(({ va }) => va.name === "read" && va.count === 0),
  };
}

function vaOf(search: AnimeSearch, sitio: Sitio, sitios: SitiosState): Paso["va"] {
  if (search.buscando === sitio.id)
    return { name: isWaiting(sitio, sitios) ? "verification" : "buscando" };
  const lectura = search.lecturas[sitio.id];
  if (!lectura || !isMirado(search, sitio, sitios)) return { name: "sin-mirar" };
  if (lectura.status === "read") {
    const { animes, nextPage } = lectura.value;
    return { name: "read", count: animes.length, hasMore: typeof nextPage === "number" };
  }
  return {
    name: problemOf(sitio, lectura.status) === "verification" ? "verification" : "no-responde",
  };
}

/** A uno libre no se le pasa la verificación: para el Usuario, no responde. */
const problemOf = ({ isLibre }: Sitio, problem: NoDisponible): NoDisponible =>
  problem === "verification" && isLibre ? "unresponsive" : problem;

function contenidoOf(search: AnimeSearch, { activos, sitios }: Donde): Busqueda["contenido"] {
  const { buscando, viendo, lecturas, siguiente } = search;
  const sitio = sitioEn(activos, buscando ?? viendo);
  const lectura = lecturas[sitio.id];
  if (buscando || !lectura) {
    return isWaiting(sitio, sitios)
      ? { name: "problem", sitio, problem: "verification" }
      : { name: "loading", sitio };
  }
  if (lectura.status !== "read")
    return { name: "problem", sitio, problem: problemOf(sitio, lectura.status) };
  const { animes, nextPage } = lectura.value;
  if (nextPage === undefined) return { name: "results", sitio, animes, siguiente: "unknown" };
  if (nextPage === null) return { name: "results", sitio, animes, siguiente: "none" };
  const pedida = siguiente && siguiente !== "loading" ? problemOf(sitio, siguiente) : siguiente;
  return { name: "results", sitio, animes, siguiente: pedida ?? "ready" };
}
