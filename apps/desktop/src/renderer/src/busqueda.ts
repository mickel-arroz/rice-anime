import { fichaKey, type Sitio, sitioPrincipal, sitioRespaldo } from "@rice-anime/shared";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  type AnimeEncontrado,
  type NoDisponible,
  noDisponible,
  type PaginaDeBusqueda,
  type SitioReading,
  type SitiosState,
  type WhenAsked,
} from "../../shared/sitios.ts";

/** Las páginas cargadas, juntas. `null` mientras no termina la primera. */
type SearchReading = SitioReading<PaginaDeBusqueda> | null;

export interface AnimeSearch {
  /** La misma mientras el Usuario no busque otra vez, aunque se repita o pase a jkanime. */
  id: string;
  text: string;
  /** Lo que dio AnimeAV1. */
  principal: SearchReading;
  /** Lo que da jkanime, si se buscó también ahí: es lo que se muestra. */
  respaldo: {
    reading: SearchReading;
    /** No lo pidió el Usuario: se buscó porque AnimeAV1 no está disponible. */
    isAutomatic: boolean;
  } | null;
  /**
   * Cómo va la página que se pidió de más, o por qué falló. `null` si no se pidió ninguna. Va aparte de lo que ya
   * se cargó: si falla, no se pierde.
   */
  siguiente: "loading" | NoDisponible | null;
}

/** La búsqueda que se muestra, o `null` si no hay ninguna. */
export function useAnimeSearch(sitios: SitiosState) {
  const [search, setSearch] = useState<AnimeSearch | null>(null);
  /** La que se muestra. Si mientras tanto se buscó otra cosa o se cerró, un resultado ya no interesa. */
  const latest = useRef<AnimeSearch | null>(null);
  const show = (next: AnimeSearch | null) => {
    latest.current = next;
    setSearch(next);
  };

  useEffect(
    () => () => {
      latest.current = null;
      window.riceAnime.cancelSearch();
    },
    [],
  );

  /** Busca en AnimeAV1 y, si no está disponible, en jkanime. */
  async function run({ id, text }: Pick<AnimeSearch, "id" | "text">) {
    const started: AnimeSearch = { id, text, principal: null, respaldo: null, siguiente: null };
    show(started);
    const { searchAnimes, getSitiosState } = window.riceAnime;
    const principal = await searchAnimes(sitioPrincipal.id, text, { whenAsked: "ask" });
    const state = principal.status === "read" ? null : (await getSitiosState())[sitioPrincipal.id];
    if (latest.current !== started) return;
    if (state && noDisponible(state)) {
      // Con la de AnimeAV1 casi nunca hace falta la otra: no se piden las dos a la vez.
      const whenAsked = state.isBlocked ? "probe" : "wait";
      await searchRespaldo({ ...started, principal }, true, whenAsked);
    }
    // La pasó justo ahora.
    else if (principal.status === "verification") await run(started);
    else show({ ...started, principal });
  }

  async function searchRespaldo(
    search: AnimeSearch,
    isAutomatic: boolean,
    whenAsked: WhenAsked = "wait",
  ) {
    const respaldo = { reading: null, isAutomatic };
    const started: AnimeSearch = { ...search, respaldo, siguiente: null };
    show(started);
    const { searchAnimes } = window.riceAnime;
    const reading = await searchAnimes(sitioRespaldo.id, search.text, { whenAsked });
    if (latest.current === started) show({ ...started, respaldo: { reading, isAutomatic } });
  }

  /** Lee la página siguiente de lo que se muestra. Pulsar otra vez mientras carga no pide otra. */
  async function loadMore(search: AnimeSearch) {
    const reading = shownOf(search);
    const page = reading?.status === "read" && reading.value.nextPage;
    if (!page || search.siguiente === "loading" || search !== latest.current) return;
    const started: AnimeSearch = { ...search, siguiente: "loading" };
    show(started);
    const { id } = search.respaldo ? sitioRespaldo : sitioPrincipal;
    // Si falla se dice, y no se sigue en jkanime: serían resultados de los dos.
    const options = { whenAsked: "ask", page } as const;
    const next = await window.riceAnime.searchAnimes(id, search.text, options);
    if (latest.current === started) show(withPage(started, next));
  }

  /** Volvió AnimeAV1: lo que jkanime todavía no pudo dar se busca ahí. */
  const principalIsBack = useEffectEvent(() => {
    if (!search?.respaldo?.isAutomatic) return;
    if (search.respaldo.reading?.status !== "read") run(search);
  });
  const isPrincipalDown = noDisponible(sitios[sitioPrincipal.id]) !== null;
  useEffect(() => {
    if (!isPrincipalDown) principalIsBack();
  }, [isPrincipalDown]);

  /** Se pasó la de jkanime, y la búsqueda no la había esperado. */
  const respaldoIsVerified = useEffectEvent(() => {
    if (!search?.respaldo?.isAutomatic) return;
    if (search.respaldo.reading?.status === "verification") run(search);
  });
  const { isBlocked } = sitios[sitioRespaldo.id];
  useEffect(() => {
    if (!isBlocked) respaldoIsVerified();
  }, [isBlocked]);

  return {
    search,
    /** Busca en AnimeAV1. Si no está disponible, sigue solo en jkanime. */
    start: (text: string) => run({ id: crypto.randomUUID(), text }),
    /** Busca lo mismo en jkanime, sin olvidar lo que dio AnimeAV1. */
    searchRespaldo: (search: AnimeSearch) => searchRespaldo(search, false),
    /** Vuelve a lo que dio AnimeAV1, sin buscar otra vez si ya se leyó. */
    backToPrincipal(search: AnimeSearch) {
      if (search.principal?.status !== "read") return run(search);
      show({ ...search, respaldo: null, siguiente: null });
      return window.riceAnime.cancelSearch();
    },
    loadMore,
    /** Repite la que falló. */
    retry: (search: AnimeSearch) =>
      search.respaldo && !search.respaldo.isAutomatic ? searchRespaldo(search, false) : run(search),
    close() {
      show(null);
      window.riceAnime.cancelSearch();
    },
  };
}

/** Lo que se muestra: si se buscó en jkanime, lo suyo. */
const shownOf = ({ principal, respaldo }: AnimeSearch) => (respaldo ? respaldo.reading : principal);

/** La búsqueda, con otra página al final de lo que ya se veía. Si no se pudo leer, eso sigue igual. */
export function withPage(search: AnimeSearch, next: SitioReading<PaginaDeBusqueda>): AnimeSearch {
  const shown = shownOf(search);
  if (next.status === "cancelled" || shown?.status !== "read")
    return { ...search, siguiente: null };
  if (next.status !== "read") return { ...search, siguiente: next.status };
  // Entre una página y otra, el Sitio puede haber movido alguno.
  const byKey = new Map(shown.value.animes.map((anime) => [fichaKey(anime), anime]));
  for (const anime of next.value.animes) {
    if (!byKey.has(fichaKey(anime))) byKey.set(fichaKey(anime), anime);
  }
  const reading = { ...next, value: { ...next.value, animes: [...byKey.values()] } };
  const { respaldo } = search;
  return {
    ...search,
    ...(respaldo ? { respaldo: { ...respaldo, reading } } : { principal: reading }),
    siguiente: null,
  };
}

/**
 * Si se puede cargar otra página: `none` si ya están todas, y `unknown` si el Sitio no lo dice. Las demás son
 * que se puede pedir, que se está cargando o por qué falló, y entonces se puede pedir otra vez.
 */
export type Siguiente = "unknown" | "none" | "ready" | "loading" | NoDisponible;

/** Lo que se muestra de una búsqueda. Es siempre de un solo Sitio. */
export interface Busqueda {
  /**
   * Hay que decir que es de jkanime. `because` es por qué no puede ser de AnimeAV1, o `null` si se puede volver
   * a lo suyo. `null` si es de AnimeAV1, o si no hay nada de lo que decir de dónde es.
   */
  origen: { because: NoDisponible | null } | null;
  contenido:
    | { name: "loading"; sitio: Sitio }
    | { name: "problem"; sitio: Sitio; problem: NoDisponible }
    | { name: "results"; sitio: Sitio; animes: AnimeEncontrado[]; siguiente: Siguiente };
  /** Se ofrece buscar en jkanime, que solo se visita si el Usuario lo pide. */
  ofreceRespaldo: boolean;
}

/** Qué se muestra de una búsqueda, según cómo están los Sitios ahora. */
export function busquedaFor(search: AnimeSearch, sitios: SitiosState): Busqueda {
  const { principal, respaldo, siguiente } = search;
  if (!respaldo) {
    return {
      origen: null,
      // La verificación de AnimeAV1 no se espera: si la pide, se sigue en jkanime.
      contenido: contenidoOf(sitioPrincipal, principal, siguiente, false),
      ofreceRespaldo: principal !== null && principal.status !== "cancelled",
    };
  }
  const { reading, isAutomatic } = respaldo;
  const because = isAutomatic ? noDisponible(sitios[sitioPrincipal.id]) : null;
  // Sin que el Usuario lo pidiera, un fallo de jkanime no necesita decir de dónde es.
  const hasFailed = reading !== null && reading.status !== "read";
  const origen = isAutomatic && hasFailed ? null : { because };
  // Si la piden los dos, primero la de AnimeAV1: al pasarla se busca ahí.
  const isWaitingPrincipal = because === "verification" && reading?.status === "verification";
  const contenido = isWaitingPrincipal
    ? ({ name: "problem", sitio: sitioPrincipal, problem: "verification" } as const)
    : contenidoOf(sitioRespaldo, reading, siguiente, sitios[sitioRespaldo.id].isBlocked);
  return { origen, contenido, ofreceRespaldo: false };
}

/** `isWaiting`: lo que falta por leer espera a que el Usuario pase la verificación. */
function contenidoOf(
  sitio: Sitio,
  reading: SearchReading,
  siguiente: AnimeSearch["siguiente"],
  isWaiting: boolean,
): Busqueda["contenido"] {
  // Una búsqueda cancelada ya no se muestra: si llega aquí, es que otra ocupa su lugar.
  if (!reading || reading.status === "cancelled") {
    return isWaiting
      ? { name: "problem", sitio, problem: "verification" }
      : { name: "loading", sitio };
  }
  if (reading.status !== "read") return { name: "problem", sitio, problem: reading.status };
  const { animes, nextPage } = reading.value;
  if (nextPage === undefined) return { name: "results", sitio, animes, siguiente: "unknown" };
  if (nextPage === null) return { name: "results", sitio, animes, siguiente: "none" };
  return { name: "results", sitio, animes, siguiente: siguiente ?? "ready" };
}
