import { noUltimosAgregados } from "../../shared/ultimos-agregados.ts";
import { useMainState } from "./useMainState.ts";

/** Los Últimos agregados, al día. */
export function useUltimosAgregados() {
  const { onUltimosAgregadosChange, getUltimosAgregados, retryLoading } = window.riceAnime;
  const state = useMainState(onUltimosAgregadosChange, getUltimosAgregados, noUltimosAgregados);
  return { ...state, onRetry: () => retryLoading() };
}
