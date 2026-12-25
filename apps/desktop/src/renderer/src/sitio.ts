import { type FichaRef, isSameFicha, sitioPrincipal, sitioRespaldo } from "@rice-anime/shared";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  type AnimeDetail,
  type AnimeEncontrado,
  noDisponible,
  type SitioReading,
  type SitiosState,
  type WhenAsked,
} from "../../shared/sitios.ts";
import { useMainState } from "./useMainState.ts";

const nothingNeeded: SitiosState = {
  animeav1: { needsVerification: false, isBlocked: false, caida: null },
  jkanime: { needsVerification: false, isBlocked: false, caida: null },
};

/** Cómo está cada Sitio, al día. */
export const useSitiosState = () =>
  useMainState(
    window.riceAnime.onSitiosStateChange,
    window.riceAnime.getSitiosState,
    nothingNeeded,
  );

/** `null` mientras no termina. */
type SearchReading = SitioReading<AnimeEncontrado[]> | null;

export interface AnimeSearch {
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
  async function start(text: string) {
    const started: AnimeSearch = { text, principal: null, respaldo: null };
    show(started);
    const { searchAnimes, getSitiosState } = window.riceAnime;
    const principal = await searchAnimes(sitioPrincipal.id, text, "ask");
    const state = principal.status === "read" ? null : (await getSitiosState())[sitioPrincipal.id];
    if (latest.current !== started) return;
    if (state && noDisponible(state)) {
      // Con la de AnimeAV1 casi nunca hace falta la otra: no se piden las dos a la vez.
      const whenAsked = state.isBlocked ? "skip" : "wait";
      await searchRespaldo({ ...started, principal }, true, whenAsked);
    }
    // La pasó justo ahora.
    else if (principal.status === "verification") await start(text);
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
    if (search.respaldo.reading?.status !== "read") start(search.text);
  });
  const isPrincipalDown = noDisponible(sitios[sitioPrincipal.id]) !== null;
  useEffect(() => {
    if (!isPrincipalDown) principalIsBack();
  }, [isPrincipalDown]);

  /** Se pasó la de jkanime, y la búsqueda no la había esperado. */
  const respaldoIsVerified = useEffectEvent(() => {
    if (!search?.respaldo?.isAutomatic) return;
    if (search.respaldo.reading?.status === "verification") start(search.text);
  });
  const { isBlocked } = sitios[sitioRespaldo.id];
  useEffect(() => {
    if (!isBlocked) respaldoIsVerified();
  }, [isBlocked]);

  return {
    search,
    /** Busca en AnimeAV1. Si no está disponible, sigue solo en jkanime. */
    start,
    /** Busca lo mismo en jkanime, sin olvidar lo que dio AnimeAV1. */
    searchRespaldo: (search: AnimeSearch) => searchRespaldo(search, false),
    /** Vuelve a lo que dio AnimeAV1, sin buscar otra vez si ya se leyó. */
    backToPrincipal(search: AnimeSearch) {
      if (search.principal?.status !== "read") return start(search.text);
      show({ ...search, respaldo: null });
      return window.riceAnime.cancelSearch();
    },
    /** Repite la que falló. */
    retry: (search: AnimeSearch) =>
      search.respaldo && !search.respaldo.isAutomatic
        ? searchRespaldo(search, false)
        : start(search.text),
    close() {
      show(null);
      window.riceAnime.cancelSearch();
    },
  };
}

/** El detalle de una Ficha mientras se muestra. `null` hasta que hay algo que mostrar. */
export function useAnimeDetail({ sitio, slug }: FichaRef) {
  const [detail, setDetail] = useState<AnimeDetail | null>(null);

  useEffect(() => {
    const ficha = { sitio, slug };
    const unsubscribe = window.riceAnime.onAnimeDetailChange((next) => {
      if (isSameFicha(next.ficha, ficha)) setDetail(next);
    });
    window.riceAnime.openAnime(ficha);
    return () => {
      unsubscribe();
      window.riceAnime.closeAnime();
    };
  }, [sitio, slug]);

  return {
    // Al cambiar de Ficha, el de la anterior ya no vale.
    detail: detail && isSameFicha(detail.ficha, { sitio, slug }) ? detail : null,
    retry() {
      setDetail(null);
      window.riceAnime.openAnime({ sitio, slug });
    },
  };
}
