import { type SitioId, sitioOf, sitioPrincipal, sitioRespaldo, sitios } from "@rice-anime/shared";
import type { ActualizacionStatus, VersionNueva } from "../../shared/actualizaciones.ts";
import { esperanVerificacionText } from "../../shared/avisos-descargas.ts";
import type { DescargasState } from "../../shared/descargas.ts";
import type { PasoState } from "../../shared/emparejador.ts";
import type { RevisionRunning, RevisionState } from "../../shared/revision.ts";
import type { SitiosState } from "../../shared/sitios.ts";
import { actualizacionNews } from "./actualizaciones.ts";
import type { StripNotice } from "./components/StatusStrip.tsx";
import { durationText } from "./dates.ts";
import { stripNotices, verificationNeeds, verificationNotice } from "./messages.ts";
import { pasoRunning } from "./paso.ts";

interface StripInput {
  /** La API dejó de responder. */
  offline: boolean;
  /** Lo que le falta a cada uno. */
  sitios: SitiosState;
  descargas: Pick<DescargasState, "current" | "cola" | "apartados">;
  revision: RevisionState | null;
  /** El de los Animes al Sitio principal. */
  paso: PasoState;
  /** `null` mientras no se sabe. */
  actualizacion: ActualizacionStatus | null;
  now: Date;
}

interface Strip {
  notice: StripNotice | null;
  /** Lo que se ofrece: pasar la verificación de un Sitio, o lo que se pueda con la versión nueva. */
  action: { name: "verify"; sitio: SitioId } | Pick<VersionNueva, "name"> | null;
}

const only = (notice: StripNotice | null): Strip => ({ notice, action: null });

/**
 * Lo que dice la franja: un aviso a la vez, el más urgente. Reiniciando, sin API, la verificación de
 * AnimeAV1, la de jkanime, fallo del Sitio principal, Revisión en curso, paso de Animes, versión nueva y
 * próxima Revisión.
 */
export function stripFor(input: StripInput): Strip {
  const { offline, revision, paso, actualizacion, now } = input;
  const notices = stripNotices(sitioPrincipal.name);
  const news = actualizacion && actualizacionNews(actualizacion);
  if (news?.name === "restarting") return only({ tone: "busy", ...news.notice });
  if (offline) return only(notices.offline);
  const toVerify = sitios.find(({ id }) => input.sitios[id].needsVerification);
  if (toVerify) {
    return {
      notice: verificationFor(toVerify.id, input),
      action: { name: "verify", sitio: toVerify.id },
    };
  }
  // Una búsqueda o un detalle que falla lo dice en su sitio: aquí, solo lo que canceló la Revisión.
  const cancelledBy = revision?.cancelledBy ?? "verification";
  if (cancelledBy !== "verification") return only(notices[cancelledBy]);
  if (revision?.running) return only(revisionNotice(revision, now));
  if (paso?.status === "running") return only(pasoRunning(paso));
  if (news) {
    return { notice: { tone: "update", ...news.notice }, action: { name: news.name } };
  }
  return only(revision && revisionNotice(revision, now));
}

/** Lo que se dice de la verificación de ese Sitio. */
function verificationFor(sitio: SitioId, { sitios, descargas, revision }: StripInput) {
  const verification = (detail: string) => verificationNotice(sitioOf(sitio).name, detail);
  if (sitio === sitioPrincipal.id && sitios[sitioRespaldo.id].needsVerification) {
    return verification(`${sitioRespaldo.name} también. Pasa primero esta.`);
  }
  const esperan = esperanVerificacionText(descargas, sitio);
  if (esperan) return verification(esperan);
  // Con otro Dispositivo revisando, la que se canceló aquí ya no importa.
  const isMissed =
    sitio === sitioPrincipal.id &&
    revision?.cancelledBy === "verification" &&
    revision.running?.by !== "elsewhere";
  if (isMissed) return stripNotices(sitioPrincipal.name).missedVerification;
  return verification(verificationNeeds[sitio]);
}

function revisionNotice({ running, lastCompletedAt, nextAt }: RevisionState, now: Date) {
  const notices = stripNotices(sitioPrincipal.name);
  if (running?.by === "elsewhere") return notices.revisingElsewhere;
  if (running) return revisingNotice(running);
  if (!lastCompletedAt) return notices.firstRevision;
  const left = nextAt ? Date.parse(nextAt) - now.getTime() : 0;
  if (left <= 0) return notices.revisionDue;
  return { tone: "quiet", title: `Próxima Revisión en ${durationText(left)}` } as const;
}

function revisingNotice({
  sitio,
  read,
  total,
}: Extract<RevisionRunning, { by: "here" }>): StripNotice {
  const notice = { tone: "busy", title: `Revisando ${sitioOf(sitio).name}` } as const;
  if (total === 0) return notice;
  return { ...notice, detail: `${read} de ${total} ${total === 1 ? "Anime" : "Animes"}` };
}
