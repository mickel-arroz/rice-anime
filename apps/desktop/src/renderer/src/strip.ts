import type { JkanimeState } from "../../shared/jkanime.ts";
import type { RevisionState } from "../../shared/revision.ts";
import type { StripNotice } from "./components/StatusStrip.tsx";
import { durationText } from "./dates.ts";
import { stripNotices } from "./messages.ts";

interface StripInput {
  /** La API dejó de responder. */
  offline: boolean;
  jkanime: JkanimeState;
  revision: RevisionState | null;
  now: Date;
}

/**
 * Lo que dice la franja: un aviso a la vez, el más urgente. Sin API, verificación, fallo de jkanime,
 * Revisión en curso y próxima Revisión.
 */
export function stripFor({ offline, jkanime, revision, now }: StripInput): {
  notice: StripNotice | null;
  /** Se ofrece "Pasar verificación". */
  canVerify: boolean;
} {
  if (offline) return { notice: stripNotices.offline, canVerify: false };
  if (jkanime.needsVerification) {
    // Con otro Dispositivo revisando, la que se canceló aquí ya no importa.
    const isMissed =
      revision?.cancelledBy === "verification" && revision.running?.by !== "elsewhere";
    const kind = isMissed ? "missedVerification" : "verification";
    return { notice: stripNotices[kind], canVerify: true };
  }
  // Una búsqueda o un detalle que falla lo dice en su sitio: aquí, solo lo que canceló la Revisión.
  const cancelledBy = revision?.cancelledBy ?? "verification";
  if (cancelledBy !== "verification") {
    return { notice: stripNotices[cancelledBy], canVerify: false };
  }
  return { notice: revision && revisionNotice(revision, now), canVerify: false };
}

function revisionNotice({ running, lastCompletedAt, nextAt }: RevisionState, now: Date) {
  if (running?.by === "elsewhere") return stripNotices.revisingElsewhere;
  if (running) return revisingNotice(running);
  if (!lastCompletedAt) return stripNotices.firstRevision;
  const left = nextAt ? Date.parse(nextAt) - now.getTime() : 0;
  if (left <= 0) return stripNotices.revisionDue;
  return { tone: "quiet", title: `Próxima Revisión en ${durationText(left)}` } as const;
}

function revisingNotice({ read, total }: { read: number; total: number }): StripNotice {
  const notice = { tone: "busy", title: "Revisando jkanime" } as const;
  if (total === 0) return notice;
  return { ...notice, detail: `${read} de ${total} ${total === 1 ? "Anime" : "Animes"}` };
}
