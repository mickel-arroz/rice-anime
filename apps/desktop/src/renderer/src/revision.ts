import { useMainState } from "./useMainState.ts";

/** Cómo va la Revisión, al día. `null` si aún no se sabe. */
export const useRevision = () =>
  useMainState(window.riceAnime.onRevisionChange, window.riceAnime.getRevision, null);
