import { enlaceTimeoutMs, type Sitio } from "@rice-anime/shared";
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
import { anterioresText, sinApagados } from "./sitios-mirados.ts";

/** Lo que el Usuario puede hacer con la Descarga en curso. */
export type EnCursoAction = "cancel" | "recheck" | "change-folder";

export interface EnCursoInfo {
  /** Lo que la tiene esperando. */
  warning: string | null;
  /** Algo salió mal. */
  isProblem: boolean;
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
  /** El nombre del sistema: "Windows". */
  system: string;
  /** Los Sitios que se usan, por prioridad. */
  activos: readonly Sitio[];
  now: Date;
}

/** Las Descargas con ese avance, si es de la que está en curso. */
export function withProgress(state: DescargasState, progress: DescargaEnCurso): DescargasState {
  const isCurrent = state.current !== null && isSameEpisodio(state.current, progress);
  return isCurrent ? { ...state, current: progress } : state;
}

const common = { warning: null, isProblem: false, action: "cancel", isColaStopped: false } as const;

/** Lo que se dice de la Descarga en curso, igual en el pie y en Descargas. */
export function enCursoInfo(
  { stage }: Pick<DescargaEnCurso, "stage">,
  context: EnCursoContext,
): EnCursoInfo {
  switch (stage.name) {
    case "resolving":
      return resolvingInfo(stage, context);
    case "downloading":
      return downloadingInfo(stage, context);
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

/** Por qué se busca ya en otro Sitio que el primero. */
const afterPrincipal = {
  nothing: ({ name }: Sitio) => `${name} no lo dio. `,
  lower: ({ name }: Sitio) => `Buscamos uno mejor que el de ${name}. `,
};

function resolvingInfo({ probando }: Stage<"resolving">, { activos }: EnCursoContext): EnCursoInfo {
  const searching = "Buscando el enlace del video";
  const [first] = activos;
  // Si se acaba de apagar, no se nombra.
  const donde = activos.find(({ id }) => id === probando?.sitio);
  const en = donde ? ` en ${donde.name}` : "";
  const text = () => {
    if (!probando) return "Leyendo la página del Episodio.";
    const { servidores, principal } = probando;
    const which = new Intl.ListFormat("es").format(servidores);
    const why = principal && first ? afterPrincipal[principal](first) : "";
    const limit = `Cada Servidor de video puede tardar hasta ${enlaceTimeoutMs / 1000} segundos.`;
    return `${why}Probamos ${which}${en}. ${limit}`;
  };
  return {
    ...common,
    stage: searching,
    text: text(),
    short: `Buscando el enlace${en}`,
    announcement: searching,
    percent: null,
  };
}

function downloadingInfo(stage: Stage<"downloading">, { activos }: EnCursoContext): EnCursoInfo {
  const { receivedBytes, totalBytes, bytesPerSecond, resumed, origen } = stage;
  // Si se acaba de apagar, la que ya bajaba termina, pero no se nombra.
  const name = activos.find(({ id }) => id === origen.sitio)?.name;
  const server = origen.videoServer;
  const from = name ? `De ${name}${server ? `, con ${server}` : ""}.` : server && `Con ${server}.`;
  const speed = bytesPerSecond ? `, a ${sizeText(bytesPerSecond)}/s` : "";
  const received = sizeText(receivedBytes);
  if (!totalBytes) {
    return {
      ...common,
      announcement: "Bajando",
      stage: `${received}${speed}`,
      text: `Este Servidor de video no dice cuánto pesa el archivo, así que no sabemos cuánto falta.${from ? ` ${from}` : ""}`,
      short: `Bajando, ${received}${speed}`,
      percent: null,
    };
  }
  const percent = percentOf(receivedBytes, totalBytes);
  const left = bytesPerSecond && leftText((totalBytes - receivedBytes) / bytesPerSecond);
  const start = resumed && percentOf(resumed.fromBytes, totalBytes);
  const texts = [
    `${received} de ${sizeText(totalBytes)}.`,
    left && `Quedan unos ${left}.`,
    resumed &&
      `Siguió desde el ${start} %${resumed.sinceClose ? ", donde se quedó al cerrar la app" : ""}.`,
    from,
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
  { retry, retries, at, ...more }: Stage<"retrying">,
  { now, system, activos }: EnCursoContext,
): EnCursoInfo {
  const fallo = sinApagados(more.fallo, activos);
  const warning = falloTitle(fallo, system);
  const which = `Reintento ${retry} de ${retries}`;
  const seconds = Math.max(1, Math.ceil((Date.parse(at) - now.getTime()) / 1000));
  const stage = `${which} en ${seconds < 60 ? `${seconds} s` : durationText(seconds * 1000)}`;
  const percent = savedPercent(fallo.saved);
  return {
    ...common,
    warning,
    isProblem: true,
    stage,
    text: `${anterioresText(fallo.sitios, activos)}${percent === null ? "" : `Seguirá desde el ${percent} %. `}No tienes que hacer nada.`,
    short: `${warning}. ${stage}`,
    announcement: `${warning}. ${which}`,
    percent: percent ?? 0,
  };
}

/** Lo que tiene parada a la cola. */
function waitingInfo(cause: WaitCause): Omit<EnCursoInfo, "percent"> {
  const problem = { isProblem: true, isColaStopped: true } as const;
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
