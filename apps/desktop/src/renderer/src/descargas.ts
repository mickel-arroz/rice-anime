import type { SolicitudKind } from "@rice-anime/shared";
import { useEffect, useEffectEvent, useState } from "react";
import {
  type DescargaEnCurso,
  type EpisodioDescarga,
  noDescargas,
  noTerminadas,
  type Terminadas,
} from "../../shared/descargas.ts";
import { type EnCursoContext, enCursoInfo } from "./descarga-en-curso.ts";
import { useMainState } from "./useMainState.ts";
import { useNow } from "./useNow.ts";

/** Las Descargas de esta PC, al día, y lo que se les puede pedir. */
export function useDescargas() {
  const state = useMainState(
    window.riceAnime.onDescargasChange,
    window.riceAnime.getDescargas,
    noDescargas,
  );
  const [isSyncing, setSyncing] = useState(false);
  const [isAsking, setAsking] = useState(false);
  /** El Anime de lo último que se pidió, si no se pudo. */
  const [askFailed, setAskFailed] = useState<string | null>(null);

  async function sync() {
    setSyncing(true);
    // Si falla, ya lo dice el estado, o que no hay conexión.
    await window.riceAnime.syncDescargas().catch(() => {});
    setSyncing(false);
  }

  /** "Reintentar" o "Volver a descargar" un Episodio. */
  async function ask(
    { slug, number }: Pick<EpisodioDescarga, "slug" | "number">,
    kind: SolicitudKind,
  ) {
    setAsking(true);
    const isAsked = await window.riceAnime.askDescarga(slug, number, kind).catch(() => false);
    setAsking(false);
    setAskFailed(isAsked ? null : slug);
  }

  return { ...state, isSyncing, sync, isAsking, askFailed, ask };
}

export type Descargas = ReturnType<typeof useDescargas>;

/** Todo lo que terminó de un Anime en esta PC, o `null` mientras se comprueba. */
export function useAnimeDescargas(slug: string, title: string, version: number) {
  const [terminadas, setTerminadas] = useState<Terminadas | null>(null);
  const load = useEffectEvent(() =>
    window.riceAnime.getAnimeDescargas(slug, title).catch(() => noTerminadas),
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: se vuelve a leer con cada versión.
  useEffect(() => {
    let isStale = false;
    load().then((next) => {
      if (!isStale) setTerminadas(next);
    });
    return () => {
      isStale = true;
    };
  }, [version]);
  return terminadas;
}

/** Lo que se dice de la Descarga en curso, si la hay. */
export function useEnCursoInfo(
  current: DescargaEnCurso | null,
  context: Omit<EnCursoContext, "now">,
) {
  // Solo la cuenta atrás de un reintento cambia cada segundo.
  const now = useNow(current?.stage.name === "retrying" ? 1000 : undefined);
  return current && enCursoInfo(current, { ...context, now });
}
