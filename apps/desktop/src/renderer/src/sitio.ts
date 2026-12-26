import { type FichaRef, isSameFicha, porSitio } from "@rice-anime/shared";
import { useEffect, useState } from "react";
import type { AnimeDetail, SitiosState } from "../../shared/sitios.ts";
import { useMainState } from "./useMainState.ts";

const nothingNeeded: SitiosState = porSitio(() => ({
  ...{ needsVerification: false, isBlocked: false, caida: null },
}));

/** Cómo está cada Sitio, al día. */
export const useSitiosState = () =>
  useMainState(
    window.riceAnime.onSitiosStateChange,
    window.riceAnime.getSitiosState,
    nothingNeeded,
  );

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
