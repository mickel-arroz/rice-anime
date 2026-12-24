import type { DescargaEnCurso } from "../../shared/descargas.ts";
import { durationText } from "./dates.ts";
import { sizeText } from "./sizes.ts";

export interface EnCursoInfo {
  /** Lo que la tiene esperando, si el Usuario debe hacer algo. */
  warning: string | null;
  stage: string;
  text: string;
  /** Lo mismo en una línea, para el pie. */
  short: string;
  /** Lo que anuncian los lectores de pantalla: cambia con la etapa, y no con cada porcentaje. */
  announcement: string;
  /** Cuánto lleva, de 0 a 100, o `null` si no se sabe. */
  percent: number | null;
}

/** Lo que se dice de la Descarga en curso, igual en el pie y en Descargas. */
export function enCursoInfo(
  { stage }: Pick<DescargaEnCurso, "stage">,
  needsVerification: boolean,
): EnCursoInfo {
  if (stage.name === "verifying") {
    const checking = "Comprobando el archivo";
    return {
      warning: null,
      stage: checking,
      text: "Ya bajó entero. Comprobamos que esté en la carpeta y pese lo que debe.",
      short: checking,
      announcement: checking,
      percent: 100,
    };
  }
  if (stage.name === "downloading") return downloadingInfo(stage);

  if (isWaitingVerification({ stage }, needsVerification)) {
    const warning = "jkanime pide una verificación";
    const waiting = "La Descarga espera a que la pases";
    return {
      warning,
      stage: waiting,
      text: "Después sigue sola, sin que repitas nada.",
      short: "Espera la verificación de jkanime",
      announcement: `${warning}. ${waiting}`,
      percent: null,
    };
  }
  const searching = "Buscando el enlace del video";
  const { servidor } = stage;
  const which = servidor && `Servidor de video ${servidor.position} de ${servidor.total}`;
  return {
    warning: null,
    stage: searching,
    text: which
      ? `${which}. Cada uno puede tardar hasta 25 segundos.`
      : "Leyendo la página del Episodio en jkanime.",
    short: which ? `Buscando el enlace, ${which}` : "Buscando el enlace",
    announcement: searching,
    percent: null,
  };
}

/** No puede leer la página del Episodio hasta que el Usuario pase la Verificación anti-bots. */
export const isWaitingVerification = (
  { stage }: Pick<DescargaEnCurso, "stage">,
  needsVerification: boolean,
) => needsVerification && stage.name === "resolving" && stage.servidor === null;

function downloadingInfo({
  receivedBytes,
  totalBytes,
  bytesPerSecond,
}: Extract<DescargaEnCurso["stage"], { name: "downloading" }>): EnCursoInfo {
  const speed = bytesPerSecond ? `, a ${sizeText(bytesPerSecond)}/s` : "";
  const received = sizeText(receivedBytes);
  const common = { warning: null, announcement: "Bajando" };
  if (!totalBytes) {
    return {
      ...common,
      stage: `${received}${speed}`,
      text: "Este Servidor de video no dice cuánto pesa el archivo, así que no sabemos cuánto falta.",
      short: `Bajando, ${received}${speed}`,
      percent: null,
    };
  }
  const percent = Math.floor((receivedBytes / totalBytes) * 100);
  const left = bytesPerSecond && leftText((totalBytes - receivedBytes) / bytesPerSecond);
  return {
    ...common,
    stage: `${percent} %${speed}`,
    text: `${received} de ${sizeText(totalBytes)}.${left ? ` Quedan unos ${left}.` : ""}`,
    short: `Bajando, ${percent} %${speed}`,
    percent,
  };
}

/** Cuánto falta. Los segundos van de 5 en 5, para que no bailen. */
function leftText(seconds: number) {
  const rounded = Math.ceil(seconds / 5) * 5;
  return rounded < 60 ? rounded > 0 && `${rounded} s` : durationText(rounded * 1000);
}
