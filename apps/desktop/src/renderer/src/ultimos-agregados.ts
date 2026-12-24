import { useEffect, useState } from "react";
import type { UltimosAgregadosState } from "../../shared/ultimos-agregados.ts";

/** Los Últimos agregados, al día. */
export function useUltimosAgregados() {
  const [state, setState] = useState<UltimosAgregadosState>({ ultimos: null, failed: false });

  useEffect(() => {
    // Primero se escucha y después se pregunta, para no perder ningún cambio.
    const unsubscribe = window.riceAnime.onUltimosAgregadosChange(setState);
    window.riceAnime.getUltimosAgregados().then(setState);
    return unsubscribe;
  }, []);

  return { ...state, onRetry: () => window.riceAnime.retryLoading() };
}
