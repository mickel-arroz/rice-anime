import { type FichaRef, fichaKey, hasFicha, type Seguimiento } from "@rice-anime/shared";
import { useState } from "react";
import { noSeguimientos } from "../../shared/seguimientos.ts";
import { useMainState } from "./useMainState.ts";

/** Un cambio que se está guardando, o que no se pudo guardar. */
export interface SeguimientoChange {
  ficha: FichaRef;
  title: string;
  /** `start`: el Episodio de inicio de uno que ya sigue. */
  kind: "follow" | "start" | "unfollow";
  /** Con el Seguimiento así, o sin él, el cambio está hecho. */
  isDone: (seguimiento: Seguimiento | undefined) => boolean;
  status: "saving" | "failed";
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
  /** Por Ficha. */
  const [changes, setChanges] = useState<ReadonlyMap<string, SeguimientoChange>>(new Map());

  /** El del Anime de esa Ficha, lo siga por la que lo siga. */
  const find = (ficha: FichaRef) => seguimientos?.find((one) => hasFicha(one, ficha));

  const setChange = (ficha: FichaRef, change: SeguimientoChange | null) =>
    setChanges((current) => {
      const next = new Map(current);
      if (change) next.set(fichaKey(ficha), change);
      else next.delete(fichaKey(ficha));
      return next;
    });

  async function save(change: Omit<SeguimientoChange, "status">, send: () => Promise<boolean>) {
    setChange(change.ficha, { ...change, status: "saving" });
    const saved = await send().catch(() => false);
    setChange(change.ficha, saved ? null : { ...change, status: "failed" });
    return saved;
  }

  /** El cambio en curso o fallido de una Ficha. Un fallo que al final sí se guardó no cuenta. */
  function changeOf(ficha: FichaRef) {
    const change = changes.get(fichaKey(ficha));
    return change?.status === "failed" && change.isDone(find(ficha)) ? undefined : change;
  }

  return {
    seguimientos,
    failed,
    find,
    changeOf,
    /** Los cambios que no se pudieron guardar. */
    failures: [...changes.values()].filter(({ ficha }) => changeOf(ficha)?.status === "failed"),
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
    /** El Usuario ya vio que un cambio falló. */
    dismissFailure(ficha: FichaRef) {
      if (changes.get(fichaKey(ficha))?.status === "failed") setChange(ficha, null);
    },
  };
}
