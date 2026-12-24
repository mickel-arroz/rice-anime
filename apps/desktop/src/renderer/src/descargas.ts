import { useState } from "react";
import { noDescargas } from "../../shared/descargas.ts";
import { useMainState } from "./useMainState.ts";

/** Las Descargas de esta PC, al día, y la Sincronización que se pide con "Actualizar". */
export function useDescargas() {
  const state = useMainState(
    window.riceAnime.onDescargasChange,
    window.riceAnime.getDescargas,
    noDescargas,
  );
  const [isSyncing, setSyncing] = useState(false);

  async function sync() {
    setSyncing(true);
    // Si falla, ya lo dice el estado, o que no hay conexión.
    await window.riceAnime.syncDescargas().catch(() => {});
    setSyncing(false);
  }

  return { ...state, isSyncing, sync };
}

export type Descargas = ReturnType<typeof useDescargas>;
