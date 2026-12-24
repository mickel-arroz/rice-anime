import { useEffect, useState } from "react";
import type { RevisionState } from "../../shared/revision.ts";

/** Cómo va la Revisión, al día. `null` si aún no se sabe. */
export function useRevision() {
  const [state, setState] = useState<RevisionState | null>(null);

  useEffect(() => {
    // Primero se escucha y después se pregunta, para no perder ningún cambio.
    const unsubscribe = window.riceAnime.onRevisionChange(setState);
    window.riceAnime.getRevision().then(setState);
    return unsubscribe;
  }, []);

  return state;
}
