import { type FichaRef, hasFicha, type Seguimiento } from "@rice-anime/shared";
import { noSeguimientos } from "../../shared/seguimientos.ts";
import { type Cambio, useCambios } from "./cambios.ts";
import { useMainState } from "./useMainState.ts";

/** Un cambio que se está guardando, o que no se pudo guardar. */
export interface SeguimientoChange extends Cambio<Seguimiento> {
  /** `start`: el Episodio de inicio de uno que ya sigue. */
  kind: "follow" | "start" | "unfollow";
}

export type Seguimientos = ReturnType<typeof useSeguimientos>;

/**
 * Los Seguimientos del Usuario, al día, y sus cambios. Va en la pantalla y no en el panel: si un
 * cambio falla con el panel ya cerrado, todavía hay dónde decirlo.
 */
export function useSeguimientos() {
  const { seguimientos, failed } = useMainState(
    window.riceAnime.onSeguimientosChange,
    window.riceAnime.getSeguimientos,
    noSeguimientos,
  );
  /** El del Anime de esa Ficha, lo siga por la que lo siga. */
  const find = (ficha: FichaRef) => seguimientos?.find((one) => hasFicha(one, ficha));

  const { save, ...changes } = useCambios<Seguimiento, SeguimientoChange>(find);

  return {
    seguimientos,
    failed,
    find,
    ...changes,
    retry: () => window.riceAnime.retryLoading(),
    follow: (ficha: FichaRef, title: string, startEpisodio: number) =>
      save({ ficha, title, kind: "follow", isDone: (one) => one !== undefined }, () =>
        window.riceAnime.followAnime(ficha, startEpisodio),
      ),
    /** Cambia el Episodio de inicio de uno que ya sigue. Si otro Dispositivo lo dejó de ver, ya da igual. */
    changeStart: (ficha: FichaRef, title: string, startEpisodio: number) =>
      save(
        {
          ...{ ficha, title, kind: "start" },
          isDone: (one) => one === undefined || one.startEpisodio === startEpisodio,
        },
        () => window.riceAnime.followAnime(ficha, startEpisodio),
      ),
    unfollow: (ficha: FichaRef, title: string) =>
      save({ ficha, title, kind: "unfollow", isDone: (one) => one === undefined }, () =>
        window.riceAnime.unfollowAnime(ficha),
      ),
  };
}
