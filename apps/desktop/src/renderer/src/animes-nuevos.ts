import type { AnimeNuevo, FichaRef } from "@rice-anime/shared";
import { useCallback, useReducer } from "react";
import { noAnimesNuevos } from "../../shared/animes-nuevos.ts";
import { failedDescartes, noDescartes, reduceDescartes, shownNuevos } from "./descartes.ts";
import type { Seguimientos } from "./seguimientos.ts";
import { useMainState } from "./useMainState.ts";

/**
 * Los Animes nuevos que se ven, al día, del más nuevo al más antiguo. El que se empieza a seguir o se descarta
 * sale en el momento, y vuelve si no se pudo guardar. Va en la pantalla, y no en la sección: si algo falla con
 * ella ya cerrada, todavía hay dónde decirlo.
 */
export function useAnimesNuevos({ find, changeOf }: Pick<Seguimientos, "find" | "changeOf">) {
  const { animes } = useMainState(
    window.riceAnime.onAnimesNuevosChange,
    window.riceAnime.getAnimesNuevos,
    noAnimesNuevos,
  );
  const [descartes, dispatch] = useReducer(reduceDescartes, noDescartes);

  async function setDescartado(anime: AnimeNuevo, isDiscarded: boolean) {
    dispatch({ type: "press", anime, isDiscarded });
    const isSaved = await window.riceAnime.setDescartado(anime, isDiscarded).catch(() => false);
    dispatch({ type: "settle", anime, isDiscarded, isSaved });
  }

  const isFollowing = (ficha: FichaRef) => {
    const change = changeOf(ficha);
    return change?.kind === "follow" && change.status === "saving";
  };
  // Por la Ficha que sea: el Detalle pudo abrirse en otro Sitio.
  const isFollowed = ({ anime }: { anime: AnimeNuevo }) =>
    anime.fichas.some((ficha) => find(ficha) || isFollowing(ficha));

  return {
    nuevos: shownNuevos(animes ?? [], descartes).filter((one) => !isFollowed(one)),
    /** Los descartes, o su "Deshacer", que no se pudieron guardar. */
    failures: failedDescartes(animes ?? [], descartes).filter((one) => !isFollowed(one)),
    discard: (anime: AnimeNuevo) => setDescartado(anime, true),
    restore: (anime: AnimeNuevo) => setDescartado(anime, false),
    /** El Usuario ya vio que uno falló. */
    dismissFailure: (anime: AnimeNuevo) => dispatch({ type: "dismiss", anime }),
    /** Hay alguno difuminado, con "Deshacer". */
    isOffering: descartes.list.some(({ isOffered }) => isOffered),
    offerCount: descartes.offerCount,
    endOffer: useCallback(() => dispatch({ type: "endOffer" }), []),
  };
}
