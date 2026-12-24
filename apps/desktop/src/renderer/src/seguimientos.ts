import { useState } from "react";
import type { SeguimientosState } from "../../shared/seguimientos.ts";
import { useMainState } from "./useMainState.ts";

const nothing: SeguimientosState = { seguimientos: null, failed: false };

/** Un cambio que se está guardando, o que no se pudo guardar. */
export interface SeguimientoChange {
  title: string;
  kind: "follow" | "unfollow";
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
    nothing,
  );
  const [changes, setChanges] = useState<ReadonlyMap<string, SeguimientoChange>>(new Map());

  const find = (slug: string) => seguimientos?.find((one) => one.slug === slug);

  const setChange = (slug: string, change: SeguimientoChange | null) =>
    setChanges((current) => {
      const next = new Map(current);
      if (change) next.set(slug, change);
      else next.delete(slug);
      return next;
    });

  async function save(
    slug: string,
    change: Pick<SeguimientoChange, "title" | "kind">,
    send: () => Promise<boolean>,
  ) {
    setChange(slug, { ...change, status: "saving" });
    const saved = await send().catch(() => false);
    setChange(slug, saved ? null : { ...change, status: "failed" });
    return saved;
  }

  /** El cambio en curso o fallido de un Anime. Un fallo que al final sí se guardó no cuenta. */
  function changeOf(slug: string) {
    const change = changes.get(slug);
    const isDone = (change?.kind === "follow") === (find(slug) !== undefined);
    return change?.status === "failed" && isDone ? undefined : change;
  }

  return {
    seguimientos,
    failed,
    find,
    changeOf,
    /** Los Animes con un cambio que no se pudo guardar. */
    failures: [...changes].flatMap(([slug]) => {
      const change = changeOf(slug);
      return change?.status === "failed" ? [{ slug, ...change }] : [];
    }),
    retry: () => window.riceAnime.retryLoading(),
    follow: (slug: string, title: string, startEpisodio: number) =>
      save(slug, { title, kind: "follow" }, () =>
        window.riceAnime.followAnime(slug, startEpisodio),
      ),
    unfollow: (slug: string, title: string) =>
      save(slug, { title, kind: "unfollow" }, () => window.riceAnime.unfollowAnime(slug)),
    /** El Usuario ya vio que un cambio falló. */
    dismissFailure(slug: string) {
      if (changes.get(slug)?.status === "failed") setChange(slug, null);
    },
  };
}
