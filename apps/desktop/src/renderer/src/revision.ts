import { useState } from "react";
import type { RevisionState } from "../../shared/revision.ts";
import { useMainState } from "./useMainState.ts";

/** Cómo va la Revisión, al día. `null` si aún no se sabe. */
export const useRevision = () =>
  useMainState(window.riceAnime.onRevisionChange, window.riceAnime.getRevision, null);

/** Lo que pasó al pulsar "Revisar ahora". `seen` es lo que se sabía de la Revisión en ese momento. */
type Request = { step: "starting" } | { step: "failed"; seen: RevisionState | null };

/** "Revisar ahora", y cómo va lo que se pidió. */
export function useReviseNow(revision: RevisionState | null) {
  const [request, setRequest] = useState<Request | null>(null);

  return {
    isStarting: request?.step === "starting",
    /** No llegó a la API. Deja de contar en cuanto se sabe algo más de la Revisión. */
    startFailed: request?.step === "failed" && request.seen === revision,
    async reviseNow() {
      setRequest({ step: "starting" });
      const isAnswered = await window.riceAnime.reviseNow();
      setRequest(isAnswered ? null : { step: "failed", seen: revision });
    },
  };
}
