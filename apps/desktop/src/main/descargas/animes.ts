import { type FichaAnterior, type FichaRef, fichaKey, isSameFicha } from "@rice-anime/shared";
import { type EpisodioRef, keyOf } from "../../shared/descargas.ts";

/** Lo que dice la API de un Anime: sus Fichas, en el orden de los Sitios, y su título. */
export interface AnimeConocido {
  fichas: FichaRef[];
  /** Las suyas de Sitios apagados: lo que bajó de ellas es de este Anime. */
  apagadas?: FichaRef[] | undefined;
  title: string;
  /** Las que el Usuario quitó de él, si quitó alguna. */
  anteriores?: FichaAnterior[] | undefined;
}

export type Animes = ReturnType<typeof createAnimes>;

/**
 * Qué Fichas son el mismo Anime, según lo último que dijo la API. El mismo número es el mismo Episodio en
 * todas las suyas. De una que no se conoce, solo se sabe ella. Las de Sitios apagados van las últimas: sirven
 * para reconocer lo que ya hay en esta PC.
 */
export function createAnimes() {
  const known = new Map<string, AnimeConocido>();
  const fichasOf = (ficha: FichaRef): FichaRef[] => known.get(fichaKey(ficha))?.fichas ?? [ficha];

  return {
    /** Se queda con lo nuevo, que manda sobre lo anterior. Devuelve si cambió algo. */
    learn(animes: AnimeConocido[]): boolean {
      let hasChanged = false;
      for (const { fichas: vistas, apagadas = [], title, anteriores } of animes) {
        const fichas = [...vistas, ...apagadas];
        const anime = { fichas, title, anteriores };
        const next = JSON.stringify(anime);
        for (const ficha of fichas) {
          const previous = known.get(fichaKey(ficha));
          if (previous && JSON.stringify(previous) === next) continue;
          // Las que ya no van con esta vuelven a estar solas, hasta que se diga otra cosa.
          for (const one of previous?.fichas ?? []) known.delete(fichaKey(one));
          hasChanged = true;
        }
        for (const ficha of fichas) known.set(fichaKey(ficha), anime);
      }
      return hasChanged;
    },

    fichasOf,

    /**
     * La Ficha para cuyo Anime cuenta una Descarga: la suya o, si el Usuario la quitó de su Anime después de
     * que empezara, la primera de las que siguen.
     */
    cuentaPara({ startedAt, ...one }: FichaRef & { startedAt: string }): FichaRef {
      const own = { sitio: one.sitio, slug: one.slug };
      const at = Date.parse(startedAt);
      const [found] = [...new Set(known.values())]
        .flatMap(({ fichas, anteriores = [] }) =>
          anteriores
            .filter((other) => isSameFicha(other, own))
            .map(({ removedAt }) => ({ removedAt: Date.parse(removedAt), ficha: fichas[0] })),
        )
        .filter(({ removedAt }) => removedAt >= at)
        .sort((a, b) => a.removedAt - b.removedAt);
      return found?.ficha ?? own;
    },

    /** Las que se quitaron de cada Anime, con las que siguen en él. */
    getQuitadas: () =>
      [...new Set(known.values())].flatMap(({ fichas, anteriores = [] }) =>
        anteriores.map((quitada) => ({ quitada, siguen: fichas })),
      ),

    titleOf: (ficha: FichaRef) => known.get(fichaKey(ficha))?.title ?? null,

    /** Un Episodio en un solo texto, el mismo desde cualquiera de las Fichas de su Anime. */
    keyOf: ({ number, ...ficha }: EpisodioRef) =>
      keyOf({ ...(fichasOf(ficha)[0] ?? ficha), number }),

    /** Los que tienen más de una Ficha. */
    getEmparejados: (): FichaRef[][] => [
      ...new Set([...known.values()].flatMap(({ fichas }) => (fichas.length > 1 ? [fichas] : []))),
    ],
  };
}
