import { enlaceTimeoutMs } from "@rice-anime/shared";
import {
  externalDiskHint,
  falloTitle,
  folderProblemText,
  missingSpaceText,
  noFolderTitle,
  noSpaceTitle,
} from "../../shared/avisos-descargas.ts";
import {
  type DescargaEnCurso,
  type DescargaStage,
  type DescargasState,
  isSameEpisodio,
  type SavedVideo,
  type WaitCause,
} from "../../shared/descargas.ts";
import { sizeText } from "../../shared/sizes.ts";
import { durationText } from "./dates.ts";

/** Lo que el Usuario puede hacer con la Descarga en curso. */
export type EnCursoAction = "cancel" | "verify" | "recheck" | "change-folder";

export interface EnCursoInfo {
  /** Lo que la tiene esperando. */
  warning: string | null;
  /** `action`: el Usuario tiene que hacer algo en jkanime. `problem`: algo salió mal. */
  tone: "action" | "problem" | null;
  stage: string;
  text: string;
  /** Lo mismo en una línea, para el pie. */
  short: string;
  /** Lo que anuncian los lectores de pantalla: cambia con la etapa, y no con cada porcentaje. */
  announcement: string;
  /** Cuánto lleva, de 0 a 100, o `null` si no se sabe. */
  percent: number | null;
  action: EnCursoAction | null;
  /** No es cosa de este Episodio: con los demás pasaría lo mismo. */
  isColaStopped: boolean;
}

export interface EnCursoContext {
  /** jkanime pide la Verificación anti-bots. */
  needsVerification: boolean;
  now: Date;
  /** El nombre del sistema: "Windows". */
  system: string;
}

/** Las Descargas con ese avance, si es de la que está en curso. */
export function withProgress(state: DescargasState, progress: DescargaEnCurso): DescargasState {
  const isCurrent = state.current !== null && isSameEpisodio(state.current, progress);
  return isCurrent ? { ...state, current: progress } : state;
}

const common = { warning: null, tone: null, action: "cancel", isColaStopped: false } as const;

/** Lo que se dice de la Descarga en curso, igual en el pie y en Descargas. */
export function enCursoInfo(
  { stage }: Pick<DescargaEnCurso, "stage">,
  context: EnCursoContext,
): EnCursoInfo {
  switch (stage.name) {
    case "resolving":
      return resolvingInfo(stage, context.needsVerification);
    case "downloading":
      return downloadingInfo(stage);
    case "retrying":
      return retryingInfo(stage, context);
    case "waiting": {
      // Sin la Carpeta raíz no se puede mirar cuánto llevaba, y una lista HLS en pausa no lo dice.
      const unknown = stage.cause.name === "no-space" ? 0 : null;
      return { ...waitingInfo(stage.cause), percent: savedPercent(stage.saved) ?? unknown };
    }
    case "verifying": {
      const checking = "Comprobando el archivo";
      return {
        ...common,
        stage: checking,
        text: "Ya bajó entero. Comprobamos que esté en la carpeta y pese lo que debe.",
        short: checking,
        announcement: checking,
        percent: 100,
        action: null,
      };
    }
  }
}

type Stage<Name extends DescargaStage["name"]> = Extract<DescargaStage, { name: Name }>;

function resolvingInfo({ servidor }: Stage<"resolving">, needsVerification: boolean): EnCursoInfo {
  // Sin Servidor todavía, lee la página del Episodio: ahí es donde jkanime la pide.
  if (needsVerification && servidor === null) {
    const warning = "jkanime pide una verificación";
    const waiting = "La Descarga espera a que la pases";
    return {
      warning,
      tone: "action",
      stage: waiting,
      text: "Después sigue sola, sin que repitas nada.",
      short: "Espera la verificación de jkanime",
      announcement: `${warning}. ${waiting}`,
      percent: null,
      action: "verify",
      isColaStopped: true,
    };
  }
  const searching = "Buscando el enlace del video";
  const which = servidor && `Servidor de video ${servidor.position} de ${servidor.total}`;
  return {
    ...common,
    stage: searching,
    text: which
      ? `${which}. Cada uno puede tardar hasta ${enlaceTimeoutMs / 1000} segundos.`
      : "Leyendo la página del Episodio en jkanime.",
    short: which ? `Buscando el enlace, ${which}` : "Buscando el enlace",
    announcement: searching,
    percent: null,
  };
}

function downloadingInfo(stage: Stage<"downloading">): EnCursoInfo {
  const { receivedBytes, totalBytes, bytesPerSecond, resumed } = stage;
  const speed = bytesPerSecond ? `, a ${sizeText(bytesPerSecond)}/s` : "";
  const received = sizeText(receivedBytes);
  if (!totalBytes) {
    return {
      ...common,
      announcement: "Bajando",
      stage: `${received}${speed}`,
      text: "Este Servidor de video no dice cuánto pesa el archivo, así que no sabemos cuánto falta.",
      short: `Bajando, ${received}${speed}`,
      percent: null,
    };
  }
  const percent = percentOf(receivedBytes, totalBytes);
  const left = bytesPerSecond && leftText((totalBytes - receivedBytes) / bytesPerSecond);
  const from = resumed && percentOf(resumed.fromBytes, totalBytes);
  const texts = [
    `${received} de ${sizeText(totalBytes)}.`,
    left && `Quedan unos ${left}.`,
    resumed &&
      `Siguió desde el ${from} %${resumed.sinceClose ? ", donde se quedó al cerrar la app" : ""}.`,
  ];
  return {
    ...common,
    announcement: "Bajando",
    stage: `${percent} %${speed}`,
    text: texts.filter(Boolean).join(" "),
    short: `Bajando, ${percent} %${speed}`,
    percent,
  };
}

function retryingInfo(
  { fallo, retry, retries, at }: Stage<"retrying">,
  { now, system }: EnCursoContext,
): EnCursoInfo {
  const warning = falloTitle(fallo.reason, system);
  const which = `Reintento ${retry} de ${retries}`;
  const seconds = Math.max(1, Math.ceil((Date.parse(at) - now.getTime()) / 1000));
  const stage = `${which} en ${seconds < 60 ? `${seconds} s` : durationText(seconds * 1000)}`;
  const percent = savedPercent(fallo.saved);
  return {
    ...common,
    warning,
    tone: "problem",
    stage,
    text: `${percent === null ? "" : `Seguirá desde el ${percent} %. `}No tienes que hacer nada.`,
    short: `${warning}. ${stage}`,
    announcement: `${warning}. ${which}`,
    percent: percent ?? 0,
  };
}

/** Lo que tiene parada a la cola. */
function waitingInfo(cause: WaitCause): Omit<EnCursoInfo, "percent"> {
  const problem = { tone: "problem", isColaStopped: true } as const;
  if (cause.name === "no-internet") {
    const warning = "No hay conexión a internet";
    return {
      ...problem,
      warning,
      stage: "La cola sigue sola cuando vuelva",
      text: "No tienes que hacer nada.",
      short: warning,
      announcement: warning,
      action: "recheck",
    };
  }
  if (cause.name === "no-space") {
    const warning = noSpaceTitle(cause);
    return {
      ...problem,
      warning,
      stage: missingSpaceText(cause),
      text:
        cause.rule === "minimum"
          ? "Con menos no empezamos otra Descarga, para no llenarte el disco. Libera espacio y la cola sigue sola."
          : "Libera espacio y la cola sigue sola. La app nunca borra archivos.",
      short: warning,
      announcement: warning,
      action: "recheck",
    };
  }
  const { path, problem: folderProblem } = cause;
  const warning = noFolderTitle(folderProblem);
  return {
    ...problem,
    warning,
    stage: folderProblemText(path, folderProblem),
    text:
      path === null
        ? "Elige una y la cola sigue sola."
        : folderProblem === "missing"
          ? `${externalDiskHint} y la cola sigue sola.`
          : "Revisa sus permisos, o elige otra, y la cola sigue sola.",
    short: warning,
    announcement: warning,
    action: "change-folder",
  };
}

const percentOf = (received: number, total: number) => Math.floor((received / total) * 100);

/** Desde qué porcentaje seguiría, o `null` si empezaría de cero. */
export const savedPercent = (saved: SavedVideo | null) =>
  saved && percentOf(saved.receivedBytes, saved.totalBytes);

/** Cuánto falta. Los segundos van de 5 en 5, para que no bailen. */
function leftText(seconds: number) {
  const rounded = Math.ceil(seconds / 5) * 5;
  return rounded < 60 ? rounded > 0 && `${rounded} s` : durationText(rounded * 1000);
}
