import { type AnimeNuevo, type FichaRef, secondMs } from "@rice-anime/shared";
import { useEffect, useReducer, useState } from "react";
import { noAnimesNuevos } from "../../shared/animes-nuevos.ts";
import { failedDescartes, noDescartes, reduceDescartes, shownNuevos } from "./descartes.ts";
import type { Seguimientos } from "./seguimientos.ts";
import { useMainState } from "./useMainState.ts";

/** Lo que se ofrece "Deshacer", desde el último que se quitó. */
const offerMs = 10 * secondMs;

/**
 * Los Animes nuevos que se ven, al día, del más nuevo al más antiguo. El que se empieza a seguir o se descarta
 * sale en el momento, y vuelve si no se pudo guardar. Va en la pantalla, y no en la sección: si algo falla con
 * ella ya cerrada, todavía hay dónde decirlo. `isShown`: la sección está a la vista.
 */
export function useAnimesNuevos(
  { find, changeOf }: Pick<Seguimientos, "find" | "changeOf">,
  { isShown }: { isShown: boolean },
) {
  const { animes } = useMainState(
    window.riceAnime.onAnimesNuevosChange,
    window.riceAnime.getAnimesNuevos,
    noAnimesNuevos,
  );
  const [descartes, dispatch] = useReducer(reduceDescartes, noDescartes);
  /** El Usuario tiene el ratón o el foco del teclado en la fila: nada se mueve bajo su mano. */
  const [isHeld, setIsHeld] = useState(false);

  const { offerCount } = descartes;
  const isOffering = descartes.list.some(({ isOffered }) => isOffered);
  // biome-ignore lint/correctness/useExhaustiveDependencies(offerCount): otro que se quita da a todos un plazo nuevo.
  useEffect(() => {
    if (!isOffering || (isShown && isHeld)) return;
    const timer = setTimeout(() => dispatch({ type: "endOffer" }), isShown ? offerMs : 0);
    return () => clearTimeout(timer);
  }, [isOffering, offerCount, isShown, isHeld]);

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
    setIsHeld,
  };
}
