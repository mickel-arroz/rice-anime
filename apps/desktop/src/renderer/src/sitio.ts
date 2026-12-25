import { useEffect, useState } from "react";
import type {
  AnimeDetail,
  AnimeEncontrado,
  SitioReading,
  SitioState,
} from "../../shared/sitios.ts";
import { useMainState } from "./useMainState.ts";

const nothingNeeded: SitioState = { needsVerification: false };

/** Estado de la lectura del Sitio, al día. */
export const useSitioState = () =>
  useMainState(window.riceAnime.onSitioStateChange, window.riceAnime.getSitioState, nothingNeeded);

export interface AnimeSearch {
  text: string;
  /** `null` mientras no termina. */
  reading: SitioReading<AnimeEncontrado[]> | null;
}

/** La búsqueda que se muestra, o `null` si no hay ninguna. */
export function useAnimeSearch() {
  const [search, setSearch] = useState<AnimeSearch | null>(null);

  useEffect(() => () => void window.riceAnime.cancelSearch(), []);

  return {
    search,
    async start(text: string) {
      const started: AnimeSearch = { text, reading: null };
      setSearch(started);
      const reading = await window.riceAnime.searchAnimes(text);
      // Si mientras tanto se buscó otra cosa o se cerró, este resultado ya no interesa.
      setSearch((current) => (current === started ? { text, reading } : current));
    },
    close() {
      setSearch(null);
      window.riceAnime.cancelSearch();
    },
  };
}

/** El detalle de un Anime mientras se muestra. `null` hasta que hay algo que mostrar. */
export function useAnimeDetail(slug: string) {
  const [detail, setDetail] = useState<AnimeDetail | null>(null);

  useEffect(() => {
    const unsubscribe = window.riceAnime.onAnimeDetailChange((next) => {
      if (next.slug === slug) setDetail(next);
    });
    window.riceAnime.openAnime(slug);
    return () => {
      unsubscribe();
      window.riceAnime.closeAnime();
    };
  }, [slug]);

  return {
    detail,
    retry() {
      setDetail(null);
      window.riceAnime.openAnime(slug);
    },
  };
}
