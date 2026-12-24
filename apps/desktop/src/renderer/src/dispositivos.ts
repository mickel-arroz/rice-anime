import { noDispositivos } from "../../shared/dispositivos.ts";
import { useMainState } from "./useMainState.ts";

/** Los Dispositivos del Usuario, al día. */
export const useDispositivos = () =>
  useMainState(
    window.riceAnime.onDispositivosChange,
    window.riceAnime.getDispositivos,
    noDispositivos,
  );
