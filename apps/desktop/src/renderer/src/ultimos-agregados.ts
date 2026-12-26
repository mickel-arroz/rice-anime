import type { UltimosAgregadosState } from "../../shared/ultimos-agregados.ts";
import { useMainState } from "./useMainState.ts";

const nothing: UltimosAgregadosState = { ultimos: null, failed: false };

/** Los Últimos agregados, al día. */
export function useUltimosAgregados() {
  const { onUltimosAgregadosChange, getUltimosAgregados, retryLoading } = window.riceAnime;
  const state = useMainState(onUltimosAgregadosChange, getUltimosAgregados, nothing);
  return { ...state, onRetry: () => retryLoading() };
}
