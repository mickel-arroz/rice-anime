import type { FichaRef } from "@rice-anime/shared";
import { noAnimesNuevos } from "../../shared/animes-nuevos.ts";
import type { Seguimientos } from "./seguimientos.ts";
import { useMainState } from "./useMainState.ts";

/**
 * Los Animes nuevos que se ven, al día, del más nuevo al más antiguo. El que se empieza a seguir sale en
 * el momento, y vuelve si no se pudo guardar.
 */
export function useAnimesNuevos({ find, changeOf }: Pick<Seguimientos, "find" | "changeOf">) {
  const { animes } = useMainState(
    window.riceAnime.onAnimesNuevosChange,
    window.riceAnime.getAnimesNuevos,
    noAnimesNuevos,
  );
  const isFollowing = (ficha: FichaRef) => {
    const change = changeOf(ficha);
    return change?.kind === "follow" && change.status === "saving";
  };
  // Por la Ficha que sea: el Detalle pudo abrirse en otro Sitio.
  return (animes ?? []).filter(
    ({ fichas }) => !fichas.some((ficha) => find(ficha) || isFollowing(ficha)),
  );
}
