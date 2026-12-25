import {
  revisionDoneMs,
  type SitioId,
  sitioOf,
  sitioPrincipal,
  sitioRespaldo,
  sitios,
} from "@rice-anime/shared";
import type { ActualizacionStatus, VersionNueva } from "../../shared/actualizaciones.ts";
import { esperanVerificacionText } from "../../shared/avisos-descargas.ts";
import type { DescargasState } from "../../shared/descargas.ts";
import type { PasoState } from "../../shared/emparejador.ts";
import type { RevisionRunning, RevisionState } from "../../shared/revision.ts";
import type { SitiosState } from "../../shared/sitios.ts";
import { actualizacionNews } from "./actualizaciones.ts";
import type { StripNotice } from "./components/StatusStrip.tsx";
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
  /** "Revisar ahora" no llegó a la API. */
  startFailed: boolean;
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
 * AnimeAV1, la de jkanime, "Revisar ahora" que no empezó, Revisión en curso, fallo del Sitio principal,
 * paso de Animes, versión nueva, y la última Revisión o la próxima.
 */
export function stripFor(input: StripInput): Strip {
  const { offline, revision, paso, startFailed, actualizacion, now } = input;
  const notices = noticesFor(revision, now);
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
  if (startFailed) return only(notices.startFailed);
  if (revision?.running?.by === "elsewhere") return only(notices.revisingElsewhere);
  if (revision?.running) return only(revisingNotice(revision.running));
  // Una búsqueda o un detalle que falla lo dice en su sitio: aquí, solo lo que canceló la Revisión.
  const cancelledBy = revision?.cancelledBy ?? "verification";
  if (cancelledBy !== "verification") return only(notices[cancelledBy]);
  if (paso?.status === "running") return only(pasoRunning(paso));
  if (news) return { notice: { tone: "update", ...news.notice }, action: { name: news.name } };
  return only(revision && restingNotice(revision, now));
}

/** Lo que falta para la próxima Revisión. Si ya toca, 0 o menos. */
const leftFor = (revision: RevisionState | null, now: Date) =>
  revision?.nextAt ? Date.parse(revision.nextAt) - now.getTime() : 0;

const noticesFor = (revision: RevisionState | null, now: Date) =>
  stripNotices(sitioPrincipal.name, leftFor(revision, now));

/** Lo que se dice de la verificación de ese Sitio. */
function verificationFor(sitio: SitioId, { sitios, descargas, revision, now }: StripInput) {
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
  if (isMissed) return noticesFor(revision, now).missedVerification;
  return verification(verificationNeeds[sitio]);
}

/** Sin ninguna en curso, y sin nada que haya fallado. */
function restingNotice(revision: RevisionState, now: Date) {
  const notices = noticesFor(revision, now);
  if (!revision.lastCompletedAt) return notices.firstRevision;
  if (leftFor(revision, now) <= 0) return notices.revisionDue;
  const isDone = now.getTime() - Date.parse(revision.lastCompletedAt) < revisionDoneMs;
  return isDone ? notices.revisionDone : notices.nextRevision;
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
