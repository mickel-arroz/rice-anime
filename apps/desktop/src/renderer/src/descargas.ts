import { useState } from "react";
import {
  type DescargaEnCurso,
  type EpisodioDescarga,
  noDescargas,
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
  const [isRetrying, setRetrying] = useState(false);
  const [retryFailed, setRetryFailed] = useState(false);

  async function sync() {
    setSyncing(true);
    // Si falla, ya lo dice el estado, o que no hay conexión.
    await window.riceAnime.syncDescargas().catch(() => {});
    setSyncing(false);
  }

  /** "Reintentar" una fallida o una cancelada. */
  async function retry({ slug, number }: Pick<EpisodioDescarga, "slug" | "number">) {
    setRetrying(true);
    const isAsked = await window.riceAnime.retryDescarga(slug, number).catch(() => false);
    setRetrying(false);
    setRetryFailed(!isAsked);
  }

  return { ...state, isSyncing, sync, isRetrying, retryFailed, retry };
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
