import type { SolicitudKind } from "@rice-anime/shared";
import { type Dispatch, type SetStateAction, useState } from "react";
import {
  type DescargaEnCurso,
  type DescargasState,
  type EpisodioRef,
  noDescargas,
} from "../../shared/descargas.ts";
import { type EnCursoContext, enCursoInfo, withProgress } from "./descarga-en-curso.ts";
import { useMainState } from "./useMainState.ts";
import { useNow } from "./useNow.ts";

/** Los cambios de las Descargas y, aparte, el avance de la que está en curso. */
function subscribeDescargas(setState: Dispatch<SetStateAction<DescargasState>>) {
  const { onDescargasChange, onDescargaProgress } = window.riceAnime;
  const stops = [
    onDescargasChange(setState),
    onDescargaProgress((progress) => setState((state) => withProgress(state, progress))),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}

/** Las Descargas de esta PC, al día, y lo que se les puede pedir. */
export function useDescargas() {
  const state = useMainState(subscribeDescargas, window.riceAnime.getDescargas, noDescargas);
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
  async function ask({ slug, number }: EpisodioRef, kind: SolicitudKind) {
    setAsking(true);
    const isAsked = await window.riceAnime.askDescarga(slug, number, kind).catch(() => false);
    setAsking(false);
    setAskFailed(isAsked ? null : slug);
  }

  return { ...state, isSyncing, sync, isAsking, askFailed, ask };
}

export type Descargas = ReturnType<typeof useDescargas>;

/** Lo que se dice de la Descarga en curso, si la hay. */
export function useEnCursoInfo(
  current: DescargaEnCurso | null,
  context: Omit<EnCursoContext, "now">,
) {
  // Solo la cuenta atrás de un reintento cambia cada segundo.
  const now = useNow(current?.stage.name === "retrying" ? 1000 : undefined);
  return current && enCursoInfo(current, { ...context, now });
}
