import { type FichaRef, isSameFicha, sitioPrincipal, sitioRespaldo } from "@rice-anime/shared";
import { useEffect, useState } from "react";
import type {
  AnimeDetail,
  AnimeEncontrado,
  SitioReading,
  SitiosState,
} from "../../shared/sitios.ts";
import { useMainState } from "./useMainState.ts";

const nothingNeeded: SitiosState = {
  animeav1: { needsVerification: false },
  jkanime: { needsVerification: false },
};

/** Cómo va la lectura de cada Sitio, al día. */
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
  /** Lo que da jkanime, si el Usuario pidió buscar también ahí: es lo que se muestra. */
  respaldo: { reading: SearchReading } | null;
}

/** La búsqueda que se muestra, o `null` si no hay ninguna. */
export function useAnimeSearch() {
  const [search, setSearch] = useState<AnimeSearch | null>(null);

  useEffect(() => () => void window.riceAnime.cancelSearch(), []);

  /** Busca en el Sitio que se va a mostrar. */
  async function run(started: AnimeSearch) {
    setSearch(started);
    const { id } = started.respaldo ? sitioRespaldo : sitioPrincipal;
    const reading = await window.riceAnime.searchAnimes(id, started.text);
    // Si mientras tanto se buscó otra cosa o se cerró, este resultado ya no interesa.
    setSearch((current) => {
      if (current !== started) return current;
      return started.respaldo
        ? { ...started, respaldo: { reading } }
        : { ...started, principal: reading };
    });
  }
  const start = (text: string) => run({ text, principal: null, respaldo: null });
  const searchRespaldo = (search: AnimeSearch) => run({ ...search, respaldo: { reading: null } });

  return {
    search,
    /** Busca en AnimeAV1. */
    start,
    /** Busca lo mismo en jkanime, sin olvidar lo que dio AnimeAV1. */
    searchRespaldo,
    /** Vuelve a lo que dio AnimeAV1, sin buscar otra vez. */
    backToPrincipal(search: AnimeSearch) {
      setSearch({ ...search, respaldo: null });
      window.riceAnime.cancelSearch();
    },
    /** Repite la que falló. */
    retry: (search: AnimeSearch) => (search.respaldo ? searchRespaldo(search) : start(search.text)),
    close() {
      setSearch(null);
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
