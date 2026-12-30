import {
  type FichaElegida,
  type FichaRef,
  type FichasDeAnime,
  hasFicha,
  isSameFicha,
  refsOf,
  type Sitio,
  type SitioId,
} from "@rice-anime/shared";
import { useEffect, useEffectEvent, useState } from "react";
import type { AnimeConTitulo, AnimeDetail } from "../../shared/sitios.ts";

interface FichasDeAnimeOptions {
  /**
   * Lo que se conoce de la Ficha a la vista; `null` si todavía nada, y la API tampoco. Si cambia, se vuelven a
   * pedir.
   */
  known: string | null;
  offline: boolean;
  /** Las que tiene su Seguimiento. Si cambian, se vuelven a pedir. */
  followed: FichaRef[] | undefined;
}

/** Qué hay de un Anime en cada Sitio, y cómo se corrige. */
function useFichasDeAnime(ficha: FichaRef, options: FichasDeAnimeOptions) {
  const { sitio, slug } = ficha;
  const { known, offline } = options;
  const followed = JSON.stringify(options.followed ?? []);
  const [last, setLast] = useState<FichasDeAnime | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: se piden otra vez al reintentar, al volver la conexión, al leer más y si se emparejan.
  useEffect(() => {
    if (known === null) return;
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
  }, [sitio, slug, known, offline, followed, attempt]);

  return {
    /** `null` si todavía no se saben. */
    fichas:
      last && hasFicha({ fichas: refsOf(last), apagadas: last.apagadas }, ficha) ? last : null,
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

interface ElegirFichaOptions extends Pick<FichasDeAnimeOptions, "offline" | "followed"> {
  /** Lo que se conoce de él. */
  anime: AnimeDetail["anime"];
  /** Los Sitios que se usan. Si cambian, se vuelven a pedir: solo se dan las suyas. */
  activos: readonly Sitio[];
  /** Se abre eligiendo su Ficha en ese Sitio. */
  elegirEn: SitioId | null;
  /** La principal pasó a ser otra: es la que se ve desde entonces. */
  onFichaChange: (ficha: AnimeConTitulo) => void;
}

/** Las Fichas del Anime que está a la vista, y la elección de la de un Sitio. */
export function useElegirFicha(ficha: FichaRef, options: ElegirFichaOptions) {
  const { anime, activos, offline, followed, onFichaChange } = options;
  const known =
    anime && `${anime.complete} ${anime.episodios.length} ${activos.map(({ id }) => id).join()}`;
  const deAnime = useFichasDeAnime(ficha, { known, offline, followed });
  const { fichas, failed, retry } = deAnime;
  /** El Sitio en el que se está eligiendo. */
  const [elegirEn, setElegirEn] = useState(options.elegirEn);
  /** A dónde vuelve el foco después. */
  const [focusOn, setFocusOn] = useState<SitioId | "title" | null>(null);

  /** El Anime se ve siempre por su Ficha principal. Devuelve si tiene alguna. */
  const showPrincipal = ({ sitios }: FichasDeAnime) => {
    const principal = sitios.find((one) => one.ficha);
    if (!principal?.ficha) return false;
    const next = { sitio: principal.sitio, slug: principal.ficha.slug };
    if (!isSameFicha(next, ficha)) onFichaChange({ ...next, title: principal.ficha.title });
    return true;
  };
  // Se pudo abrir por otra: por ejemplo, desde un resultado de otro Sitio de un Anime que no sigue.
  const fichasFound = useEffectEvent(showPrincipal);
  useEffect(() => {
    if (fichas) fichasFound(fichas);
  }, [fichas]);

  return {
    fichas,
    failed,
    retry,
    elegirEn,
    focusOn,
    open: (sitio: SitioId) => setElegirEn(sitio),
    /** Vuelve al Anime, con el foco en ese Sitio o en el título de las Fichas. */
    close(next: SitioId | "title") {
      setFocusOn(next);
      setElegirEn(null);
    },
    /** Guarda cuál es la Ficha en un Sitio. Devuelve si se pudo. */
    async choose(sitio: SitioId, elegida: FichaElegida) {
      const saved = await deAnime.choose(sitio, elegida);
      return saved !== null && showPrincipal(saved);
    },
  };
}
