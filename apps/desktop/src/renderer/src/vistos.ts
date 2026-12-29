import type { FichaRef, VistoEnIndice } from "@rice-anime/shared";
import { findVisto, noVistos } from "../../shared/vistos.ts";
import { type Cambio, useCambios } from "./cambios.ts";
import { useMainState } from "./useMainState.ts";

/** Un Visto que se está guardando, o que no se pudo guardar. */
export interface VistoChange extends Cambio<VistoEnIndice> {
  /** `rate`: solo la Calificación. `finish`: "Ya lo terminé", de uno que ya es Visto y se seguía otra vez. */
  kind: "mark" | "rate" | "finish" | "remove";
  /** La que eligió, o la que ya tenía. */
  calificacion: number;
}

export type Vistos = ReturnType<typeof useVistos>;

/**
 * Los Vistos del Usuario, al día, y sus cambios. Va en la pantalla y no en el panel: si un cambio falla con el
 * panel ya cerrado, todavía hay dónde decirlo.
 */
export function useVistos() {
  const { vistos, version, failed } = useMainState(
    window.riceAnime.onVistosChange,
    window.riceAnime.getVistos,
    noVistos,
  );
  /** El del Anime de esa Ficha, sea la que sea. */
  const find = (ficha: FichaRef) => findVisto(vistos, [ficha]);
  const { save, ...changes } = useCambios<VistoEnIndice, VistoChange>(find);

  return {
    vistos,
    version,
    failed,
    find,
    ...changes,
    /** Lo marca como Visto. Devuelve si se pudo guardar. */
    mark: (ficha: FichaRef, title: string, calificacion: number) =>
      save({ ficha, title, calificacion, kind: "mark", isDone: (one) => one !== undefined }, () =>
        window.riceAnime.markVisto(ficha, calificacion),
      ),
    /** Cambia solo la Calificación. */
    rate: (ficha: FichaRef, title: string, calificacion: number) =>
      save(
        {
          ...{ ficha, title, calificacion, kind: "rate" },
          isDone: (one) => one?.calificacion === calificacion,
        },
        () => window.riceAnime.rateVisto(ficha, calificacion),
      ),
    /** Terminó de verlo otra vez: sale de "Estoy viendo" con la Calificación que tenía. */
    finish: (ficha: FichaRef, title: string, { calificacion, markedAt }: VistoEnIndice) =>
      save(
        {
          ...{ ficha, title, calificacion, kind: "finish" },
          isDone: (one) => one !== undefined && one.markedAt !== markedAt,
        },
        () => window.riceAnime.markVisto(ficha, calificacion),
      ),
    /** Le quita la marca y la Calificación. */
    remove: (ficha: FichaRef, title: string, { calificacion }: VistoEnIndice) =>
      save({ ficha, title, calificacion, kind: "remove", isDone: (one) => one === undefined }, () =>
        window.riceAnime.removeVisto(ficha),
      ),
  };
}
