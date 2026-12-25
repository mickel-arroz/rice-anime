import type { ActualizacionStatus, VersionNueva } from "../../shared/actualizaciones.ts";
import { esperanVerificacionText } from "../../shared/avisos-descargas.ts";
import type { DescargasState } from "../../shared/descargas.ts";
import type { RevisionState } from "../../shared/revision.ts";
import type { SitioState } from "../../shared/sitios.ts";
import { actualizacionNews } from "./actualizaciones.ts";
import type { StripNotice } from "./components/StatusStrip.tsx";
import { durationText } from "./dates.ts";
import { stripNotices } from "./messages.ts";

interface StripInput {
  /** La API dejó de responder. */
  offline: boolean;
  /** El que se lee, por su nombre, y lo que le falta. */
  sitio: SitioState & { name: string };
  descargas: Pick<DescargasState, "current" | "cola" | "apartados">;
  revision: RevisionState | null;
  /** `null` mientras no se sabe. */
  actualizacion: ActualizacionStatus | null;
  now: Date;
}

interface Strip {
  notice: StripNotice | null;
  /** Lo que se ofrece: pasar la verificación, o lo que se pueda hacer con la versión nueva. */
  action: "verify" | VersionNueva["name"] | null;
}

const only = (notice: StripNotice | null): Strip => ({ notice, action: null });

/**
 * Lo que dice la franja: un aviso a la vez, el más urgente. Reiniciando, sin API, verificación, fallo
 * del Sitio, Revisión en curso, versión nueva y próxima Revisión.
 */
export function stripFor(input: StripInput): Strip {
  const { offline, sitio, descargas, revision, actualizacion, now } = input;
  const notices = stripNotices(sitio.name);
  const news = actualizacion && actualizacionNews(actualizacion);
  if (news?.name === "restarting") return only({ tone: "busy", ...news.notice });
  if (offline) return only(notices.offline);
  if (sitio.needsVerification) {
    const esperan = esperanVerificacionText(descargas);
    if (esperan) return { notice: { ...notices.verification, detail: esperan }, action: "verify" };
    // Con otro Dispositivo revisando, la que se canceló aquí ya no importa.
    const isMissed =
      revision?.cancelledBy === "verification" && revision.running?.by !== "elsewhere";
    const kind = isMissed ? "missedVerification" : "verification";
    return { notice: notices[kind], action: "verify" };
  }
  // Una búsqueda o un detalle que falla lo dice en su sitio: aquí, solo lo que canceló la Revisión.
  const cancelledBy = revision?.cancelledBy ?? "verification";
  if (cancelledBy !== "verification") return only(notices[cancelledBy]);
  if (news && !revision?.running) {
    return { notice: { tone: "update", ...news.notice }, action: news.name };
  }
  return only(revision && revisionNotice(revision, sitio.name, now));
}

function revisionNotice(
  { running, lastCompletedAt, nextAt }: RevisionState,
  sitio: string,
  now: Date,
) {
  const notices = stripNotices(sitio);
  if (running?.by === "elsewhere") return notices.revisingElsewhere;
  if (running) return revisingNotice(running, sitio);
  if (!lastCompletedAt) return notices.firstRevision;
  const left = nextAt ? Date.parse(nextAt) - now.getTime() : 0;
  if (left <= 0) return notices.revisionDue;
  return { tone: "quiet", title: `Próxima Revisión en ${durationText(left)}` } as const;
}

function revisingNotice(
  { read, total }: { read: number; total: number },
  sitio: string,
): StripNotice {
  const notice = { tone: "busy", title: `Revisando ${sitio}` } as const;
  if (total === 0) return notice;
  return { ...notice, detail: `${read} de ${total} ${total === 1 ? "Anime" : "Animes"}` };
}
