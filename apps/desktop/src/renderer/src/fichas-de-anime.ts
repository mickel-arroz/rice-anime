import {
  type FichaElegida,
  type FichaRef,
  type FichasDeAnime,
  hasFicha,
  type SitioId,
} from "@rice-anime/shared";
import { useEffect, useState } from "react";

interface FichasDeAnimeOptions {
  /** Ya está en el Catálogo: antes, la API no sabe nada de él. */
  isReady: boolean;
  offline: boolean;
  /** Las que tiene su Seguimiento. Si cambian, se vuelven a pedir. */
  followed: FichaRef[] | undefined;
}

/** Las que tiene el Anime, en el orden de los Sitios. */
export const refsOf = ({ sitios }: FichasDeAnime): FichaRef[] =>
  sitios.flatMap(({ sitio, ficha }) => (ficha ? [{ sitio, slug: ficha.slug }] : []));

/** Qué hay de un Anime en cada Sitio, y cómo se corrige. */
export function useFichasDeAnime(ficha: FichaRef, options: FichasDeAnimeOptions) {
  const { sitio, slug } = ficha;
  const { isReady, offline } = options;
  const followed = JSON.stringify(options.followed ?? []);
  const [last, setLast] = useState<FichasDeAnime | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: se piden otra vez al reintentar, al volver la conexión y si se emparejan.
  useEffect(() => {
    if (!isReady) return;
    let isCurrent = true;
    setFailed(false);
    window.riceAnime
      .getFichasDeAnime({ sitio, slug })
      .catch(() => null)
      .then((found) => {
        if (!isCurrent) return;
        // Si falla, se ve lo que ya se sabía.
        if (found) setLast(found);
        setFailed(!found);
      });
    return () => {
      isCurrent = false;
    };
  }, [sitio, slug, isReady, offline, followed, attempt]);

  return {
    /** `null` si todavía no se saben. */
    fichas: last && hasFicha({ fichas: refsOf(last) }, ficha) ? last : null,
    failed,
    retry: () => setAttempt((count) => count + 1),
    /** Dice cuál es la de un Sitio, o que no hay. Devuelve cómo queda, o `null` si no se pudo guardar. */
    async choose(sitioId: SitioId, elegida: FichaElegida) {
      const saved = await window.riceAnime.chooseFicha(ficha, sitioId, elegida).catch(() => null);
      if (saved) setLast(saved);
      return saved;
    },
  };
}
