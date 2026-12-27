import { type Sitio, sitioPrincipal, sitioRespaldo } from "@rice-anime/shared";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  type AnimeEncontrado,
  type NoDisponible,
  noDisponible,
  type SitioReading,
  type SitiosState,
  type WhenAsked,
} from "../../shared/sitios.ts";

/** `null` mientras no termina. */
type SearchReading = SitioReading<AnimeEncontrado[]> | null;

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
    const started: AnimeSearch = { id, text, principal: null, respaldo: null };
    show(started);
    const { searchAnimes, getSitiosState } = window.riceAnime;
    const principal = await searchAnimes(sitioPrincipal.id, text, "ask");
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
    const started: AnimeSearch = { ...search, respaldo: { reading: null, isAutomatic } };
    show(started);
    const reading = await window.riceAnime.searchAnimes(sitioRespaldo.id, search.text, whenAsked);
    if (latest.current === started) show({ ...started, respaldo: { reading, isAutomatic } });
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
      show({ ...search, respaldo: null });
      return window.riceAnime.cancelSearch();
    },
    /** Repite la que falló. */
    retry: (search: AnimeSearch) =>
      search.respaldo && !search.respaldo.isAutomatic ? searchRespaldo(search, false) : run(search),
    close() {
      show(null);
      window.riceAnime.cancelSearch();
    },
  };
}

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
    | { name: "results"; sitio: Sitio; animes: AnimeEncontrado[] };
  /** Se ofrece buscar en jkanime, que solo se visita si el Usuario lo pide. */
  ofreceRespaldo: boolean;
}

/** Qué se muestra de una búsqueda, según cómo están los Sitios ahora. */
export function busquedaFor({ principal, respaldo }: AnimeSearch, sitios: SitiosState): Busqueda {
  if (!respaldo) {
    return {
      origen: null,
      // La verificación de AnimeAV1 no se espera: si la pide, se sigue en jkanime.
      contenido: contenidoOf(sitioPrincipal, principal, false),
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
    : contenidoOf(sitioRespaldo, reading, sitios[sitioRespaldo.id].isBlocked);
  return { origen, contenido, ofreceRespaldo: false };
}

/** `isWaiting`: lo que falta por leer espera a que el Usuario pase la verificación. */
function contenidoOf(
  sitio: Sitio,
  reading: SearchReading,
  isWaiting: boolean,
): Busqueda["contenido"] {
  // Una búsqueda cancelada ya no se muestra: si llega aquí, es que otra ocupa su lugar.
  if (!reading || reading.status === "cancelled") {
    return isWaiting
      ? { name: "problem", sitio, problem: "verification" }
      : { name: "loading", sitio };
  }
  if (reading.status !== "read") return { name: "problem", sitio, problem: reading.status };
  return { name: "results", sitio, animes: reading.value };
}
