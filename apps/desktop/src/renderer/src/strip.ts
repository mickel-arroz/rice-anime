import type { ActualizacionStatus } from "../../shared/actualizaciones.ts";
import type { JkanimeState } from "../../shared/jkanime.ts";
import type { RevisionState } from "../../shared/revision.ts";
import { actualizacionNews } from "./actualizaciones.ts";
import type { StripNotice } from "./components/StatusStrip.tsx";
import { durationText } from "./dates.ts";
import { stripNotices } from "./messages.ts";

interface StripInput {
  /** La API dejó de responder. */
  offline: boolean;
  jkanime: JkanimeState;
  revision: RevisionState | null;
  /** `null` mientras no se sabe. */
  actualizacion: ActualizacionStatus | null;
  now: Date;
}

interface Strip {
  notice: StripNotice | null;
  /** Lo que se ofrece: pasar la verificación, reiniciar para actualizar o la página de descarga. */
  action: "verify" | "restart" | "release-page" | null;
}

const only = (notice: StripNotice | null): Strip => ({ notice, action: null });

/**
 * Lo que dice la franja: un aviso a la vez, el más urgente. Reiniciando, sin API, verificación, fallo
 * de jkanime, Revisión en curso, versión nueva y próxima Revisión.
 */
export function stripFor({ offline, jkanime, revision, actualizacion, now }: StripInput): Strip {
  const news = actualizacion && actualizacionNews(actualizacion);
  if (news?.name === "restarting") return only({ tone: "busy", ...news.notice });
  if (offline) return only(stripNotices.offline);
  if (jkanime.needsVerification) {
    // Con otro Dispositivo revisando, la que se canceló aquí ya no importa.
    const isMissed =
      revision?.cancelledBy === "verification" && revision.running?.by !== "elsewhere";
    const kind = isMissed ? "missedVerification" : "verification";
    return { notice: stripNotices[kind], action: "verify" };
  }
  // Una búsqueda o un detalle que falla lo dice en su sitio: aquí, solo lo que canceló la Revisión.
  const cancelledBy = revision?.cancelledBy ?? "verification";
  if (cancelledBy !== "verification") return only(stripNotices[cancelledBy]);
  if (news && !revision?.running) {
    return {
      notice: { tone: "update", ...news.notice },
      action: news.name === "ready" ? "restart" : "release-page",
    };
  }
  return only(revision && revisionNotice(revision, now));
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
