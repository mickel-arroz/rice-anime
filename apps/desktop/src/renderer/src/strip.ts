import { revisionDoneMs, type Sitio, type SitioId, sitioOf } from "@rice-anime/shared";
import type { ActualizacionStatus, VersionNueva } from "../../shared/actualizaciones.ts";
import { esperanVerificacionText } from "../../shared/avisos-descargas.ts";
import type { DescargasState } from "../../shared/descargas.ts";
import type { PasoState } from "../../shared/emparejador.ts";
import type { RevisionRunning, RevisionState } from "../../shared/revision.ts";
import type { SitiosState } from "../../shared/sitios.ts";
import { actualizacionNews } from "./actualizaciones.ts";
import type { StripNotice } from "./components/StatusStrip.tsx";
import {
  ningunSitio,
  type SitioCaido,
  stripNotices,
  usamosOtro,
  verificationDetails,
  verificationNotice,
} from "./messages.ts";
import { pasoRunning } from "./paso.ts";

interface StripInput {
  /** La API dejó de responder. */
  offline: boolean;
  sitios: SitiosState;
  /** Los que se usan, por prioridad. */
  activos: readonly Sitio[];
  descargas: Pick<DescargasState, "current" | "cola" | "pausados" | "apartados">;
  revision: RevisionState | null;
  /** El de los Animes al primer Sitio. */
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
 * Lo que dice la franja: un aviso a la vez, el más urgente. Reiniciando, sin API, la verificación del
 * primer Sitio que la pide, "Revisar ahora" que no empezó, Revisión en curso, Sitios que no se pueden leer,
 * paso de Animes, versión nueva, y la última Revisión o la próxima.
 */
export function stripFor(input: StripInput): Strip {
  const { offline, activos, revision, paso, startFailed, actualizacion, now } = input;
  const notices = noticesFor(revision, now);
  const news = actualizacion && actualizacionNews(actualizacion);
  if (news?.name === "restarting") return only({ tone: "busy", ...news.notice });
  if (offline) return only(notices.offline);
  const toVerify = activos.find(({ id }) => input.sitios[id].needsVerification);
  if (toVerify) {
    const detail = verificationDetail(toVerify, input);
    return {
      notice: verificationNotice(toVerify.name, detail),
      action: { name: "verify", sitio: toVerify.id },
    };
  }
  if (startFailed) return only(notices.startFailed);
  if (revision?.running?.by === "elsewhere") return only(notices.revisingElsewhere);
  if (revision?.running) return only(revisingNotice(revision.running));
  const [principal] = activos;
  const caida = principal && input.sitios[principal.id].caida;
  // Con una versión nueva se ofrece esa: puede ser lo que lo arregle.
  if (caida && !(caida.cause === "changed" && news)) return only(caidaNotice(input));
  if (paso?.status === "running" && principal) return only(pasoRunning(paso, principal));
  if (news) return { notice: { tone: "update", ...news.notice }, action: { name: news.name } };
  return only(revision && restingNotice(revision, now));
}

/** Lo que falta para la próxima Revisión. Si ya toca, 0 o menos. */
const leftFor = (revision: RevisionState | null, now: Date) =>
  revision?.nextAt ? Date.parse(revision.nextAt) - now.getTime() : 0;

const noticesFor = (revision: RevisionState | null, now: Date) =>
  stripNotices(leftFor(revision, now));

/** Los de esa lista que no se pueden leer, y cuándo se prueban otra vez. */
const caidosIn = (list: readonly Sitio[], sitios: SitiosState) =>
  list.flatMap((sitio) => {
    const { caida } = sitios[sitio.id];
    return caida ? [{ sitio, found: caida.cause, retryAt: Date.parse(caida.retryAt) }] : [];
  }) satisfies SitioCaido[];

/** Para qué hace falta la verificación de ese Sitio. */
function verificationDetail(sitio: Sitio, { sitios, activos, descargas }: StripInput) {
  const otros = activos.filter(({ id }) => id !== sitio.id);
  const usado = otros.find(({ id }) => !sitios[id].needsVerification && !sitios[id].caida);
  if (!usado) {
    const toVerify = otros.filter(({ id }) => sitios[id].needsVerification);
    return toVerify.length > 0
      ? verificationDetails.others(toVerify)
      : verificationDetails.only(caidosIn(otros, sitios));
  }
  const esperan = esperanVerificacionText(descargas, sitio.id);
  if (esperan) return esperan;
  return activos.indexOf(usado) < activos.indexOf(sitio)
    ? verificationDetails.extra(sitio.name, usado.name)
    : verificationDetails.meanwhile(usado.name);
}

/** El primer Sitio no se puede leer, y puede que los siguientes tampoco. */
function caidaNotice({ sitios, activos, now }: StripInput) {
  const usado = activos.find(({ id }) => !sitios[id].caida);
  const caidos = caidosIn(usado ? activos.slice(0, activos.indexOf(usado)) : activos, sitios);
  const left = (some: typeof caidos) =>
    Math.min(...some.map(({ retryAt }) => retryAt)) - now.getTime();
  if (!usado) return ningunSitio(caidos, left(caidos));
  // El que cambió su página no vuelve hasta que haya otra versión de la app.
  const vuelven = caidos.filter(({ found }) => found === "unresponsive");
  return usamosOtro(caidos, usado.name, vuelven.length > 0 ? left(vuelven) : null);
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
