import { type FichaRef, hasFicha, type Visto } from "@rice-anime/shared";
import { noVistos } from "../../shared/vistos.ts";
import { type Cambio, useCambios } from "./cambios.ts";
import { useMainState } from "./useMainState.ts";

/** Un Visto que se está guardando, o que no se pudo guardar. */
export interface VistoChange extends Cambio<Visto> {
  /** La que eligió. */
  calificacion: number;
}

export type Vistos = ReturnType<typeof useVistos>;

/**
 * Los Vistos del Usuario, al día, y sus cambios. Va en la pantalla y no en el panel: si un cambio falla con el
 * panel ya cerrado, todavía hay dónde decirlo.
 */
export function useVistos() {
  const { vistos, failed } = useMainState(
    window.riceAnime.onVistosChange,
    window.riceAnime.getVistos,
    noVistos,
  );
  /** El del Anime de esa Ficha, sea la que sea. */
  const find = (ficha: FichaRef) => vistos?.find((one) => hasFicha(one, ficha));
  const { save, ...changes } = useCambios<Visto, VistoChange>(find);

  return {
    vistos,
    failed,
    find,
    ...changes,
    /** Lo marca como Visto. Devuelve si se pudo guardar. */
    mark: (ficha: FichaRef, title: string, calificacion: number) =>
      save({ ficha, title, calificacion, isDone: (one) => one !== undefined }, () =>
        window.riceAnime.markVisto(ficha, calificacion),
      ),
  };
}
