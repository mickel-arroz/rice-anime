import {
  otroSitio,
  revisionDoneMs,
  type SitioId,
  sitioOf,
  sitioPrincipal,
  sitioRespaldo,
  sitiosConocidos,
} from "@rice-anime/shared";
import type { ActualizacionStatus, VersionNueva } from "../../shared/actualizaciones.ts";
import { esperanVerificacionText } from "../../shared/avisos-descargas.ts";
import type { DescargasState } from "../../shared/descargas.ts";
import type { PasoState } from "../../shared/emparejador.ts";
import type { RevisionRunning, RevisionState } from "../../shared/revision.ts";
import type { Caida, SitiosState } from "../../shared/sitios.ts";
import { actualizacionNews } from "./actualizaciones.ts";
import type { StripNotice } from "./components/StatusStrip.tsx";
import {
  ningunSitio,
  principalCaido,
  stripNotices,
  verificationDetails,
  verificationNotice,
} from "./messages.ts";
import { pasoRunning } from "./paso.ts";

interface StripInput {
  /** La API dejó de responder. */
  offline: boolean;
  sitios: SitiosState;
  descargas: Pick<DescargasState, "current" | "cola" | "pausados" | "apartados">;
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
 * AnimeAV1, la de jkanime, "Revisar ahora" que no empezó, Revisión en curso, Sitios que no se pueden leer,
 * paso de Animes, versión nueva, y la última Revisión o la próxima.
 */
export function stripFor(input: StripInput): Strip {
  const { offline, revision, paso, startFailed, actualizacion, now } = input;
  const notices = noticesFor(revision, now);
  const news = actualizacion && actualizacionNews(actualizacion);
  if (news?.name === "restarting") return only({ tone: "busy", ...news.notice });
  if (offline) return only(notices.offline);
  const toVerify = sitiosConocidos.find(({ id }) => input.sitios[id].needsVerification);
  if (toVerify) {
    const detail = verificationDetail(toVerify.id, input);
    return {
      notice: verificationNotice(toVerify.name, detail),
      action: { name: "verify", sitio: toVerify.id },
    };
  }
  if (startFailed) return only(notices.startFailed);
  if (revision?.running?.by === "elsewhere") return only(notices.revisingElsewhere);
  if (revision?.running) return only(revisingNotice(revision.running));
  const { caida } = input.sitios[sitioPrincipal.id];
  // Con una versión nueva se ofrece esa: puede ser lo que lo arregle.
  if (caida && !(caida.cause === "changed" && news)) {
    return only(caidaNotice(caida, input.sitios[sitioRespaldo.id].caida, now));
  }
  if (paso?.status === "running") return only(pasoRunning(paso));
  if (news) return { notice: { tone: "update", ...news.notice }, action: { name: news.name } };
  return only(revision && restingNotice(revision, now));
}

/** Lo que falta para la próxima Revisión. Si ya toca, 0 o menos. */
const leftFor = (revision: RevisionState | null, now: Date) =>
  revision?.nextAt ? Date.parse(revision.nextAt) - now.getTime() : 0;

const noticesFor = (revision: RevisionState | null, now: Date) =>
  stripNotices(leftFor(revision, now));

/** Para qué hace falta la verificación de ese Sitio. */
function verificationDetail(sitio: SitioId, { sitios, descargas }: StripInput) {
  const isPrincipal = sitio === sitioPrincipal.id;
  const otro = otroSitio(sitio);
  const { needsVerification, caida } = sitios[otro.id];
  if (needsVerification) return verificationDetails.both;
  if (caida) return verificationDetails.only(otro.name, caida.cause);
  const esperan = esperanVerificacionText(descargas, sitio);
  return esperan ?? verificationDetails[isPrincipal ? "principal" : "respaldo"];
}

/** El Sitio principal no se puede leer, y puede que el de respaldo tampoco. */
function caidaNotice(delPrincipal: Caida, delRespaldo: Caida | null, now: Date) {
  const left = ({ retryAt }: Caida) => Date.parse(retryAt) - now.getTime();
  if (!delRespaldo) return principalCaido(delPrincipal.cause, left(delPrincipal));
  const next = Math.min(left(delPrincipal), left(delRespaldo));
  return ningunSitio(delPrincipal.cause, delRespaldo.cause, next);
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
