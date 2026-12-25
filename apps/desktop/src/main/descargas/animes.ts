import { type FichaRef, fichaKey } from "@rice-anime/shared";
import { type EpisodioRef, keyOf } from "../../shared/descargas.ts";

/** Lo que dice la API de un Anime: sus Fichas, en el orden de los Sitios, y su título. */
export interface AnimeConocido {
  fichas: FichaRef[];
  title: string;
}

export type Animes = ReturnType<typeof createAnimes>;

/**
 * Qué Fichas son el mismo Anime, según lo último que dijo la API. El mismo número es el mismo Episodio en
 * todas las suyas. De una que no se conoce, solo se sabe ella.
 */
export function createAnimes() {
  const known = new Map<string, AnimeConocido>();
  const fichasOf = (ficha: FichaRef): FichaRef[] => known.get(fichaKey(ficha))?.fichas ?? [ficha];

  return {
    /** Se queda con lo nuevo, que manda sobre lo anterior. Devuelve si cambió algo. */
    learn(animes: AnimeConocido[]): boolean {
      let hasChanged = false;
      for (const { fichas, title } of animes) {
        const next = JSON.stringify({ fichas, title });
        for (const ficha of fichas) {
          const previous = known.get(fichaKey(ficha));
          if (previous && JSON.stringify(previous) === next) continue;
          // Las que ya no van con esta vuelven a estar solas, hasta que se diga otra cosa.
          for (const one of previous?.fichas ?? []) known.delete(fichaKey(one));
          hasChanged = true;
        }
        for (const ficha of fichas) known.set(fichaKey(ficha), { fichas, title });
      }
      return hasChanged;
    },

    fichasOf,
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
