import { updateEveryMs } from "@rice-anime/shared";
import {
  type ActualizacionesState,
  type ActualizacionStatus,
  type ManualInstall,
  type VersionNueva,
  versionNueva,
} from "../../shared/actualizaciones.ts";
import { episodioName } from "../../shared/avisos-descargas.ts";
import type { EpisodioDescarga } from "../../shared/descargas.ts";
import { sizeText } from "../../shared/sizes.ts";
import { hoursText, momentInline } from "./dates.ts";
import { useMainState } from "./useMainState.ts";

/** La versión de la app y si hay otra, o `null` mientras se pregunta. */
export const useActualizaciones = () =>
  useMainState(window.riceAnime.onActualizacionesChange, window.riceAnime.getActualizaciones, null);

const searchesAlone = `La app busca sola al abrirse y cada ${hoursText(updateEveryMs)}.`;
const neverSearched = "Todavía no se ha buscado";
const retriesAlone = `Revisa tu conexión a internet. La app lo intenta otra vez al abrirse, o en ${hoursText(updateEveryMs)}.`;

const manualInstalls: Record<ManualInstall, string> = {
  macos: "En macOS se instala a mano: bájala de la página de descarga y reemplaza la app.",
  deb: "El paquete .deb se instala a mano: bájalo de la página de descarga y ábrelo.",
  appimage:
    "La app no puede reemplazar su archivo en esa carpeta: baja la nueva de la página de descarga y ponla en su lugar.",
  failed: "No pudimos instalarla al reiniciar: bájala de la página de descarga e instálala a mano.",
};

type News = VersionNueva | Extract<ActualizacionStatus, { name: "restarting" }>;

/** Lo único que se dice también fuera de Ajustes. */
function newsText(news: News) {
  switch (news.name) {
    case "ready":
      return {
        title: `La versión ${news.version} está lista`,
        text: "Reinicia la app para usarla.",
      };
    case "available":
      return {
        title: `Hay una versión nueva: ${news.version}`,
        text: manualInstalls[news.install],
      };
    case "restarting":
      return {
        title: "Reiniciando para actualizar",
        text: `La app se cierra y vuelve a abrirse sola en la versión ${news.version}.`,
      };
  }
}

/** Lo que va a la franja, si hay algo. */
export function actualizacionNews(status: ActualizacionStatus) {
  const news = status.name === "restarting" ? status : versionNueva(status);
  if (!news) return null;
  const { title, text } = newsText(news);
  return { name: news.name, notice: { title, detail: text } };
}

interface CardText {
  title: string;
  text: string;
  /** Lo que dice es un fallo. */
  isFailure?: true;
  /** Lo que además falló. */
  warning?: string;
}

/** Lo que se dice de las actualizaciones en Ajustes. */
export function actualizacionText(state: ActualizacionesState, now: Date): CardText {
  const { status, checkedAt } = state;
  const checked = checkedAt && checkedText(new Date(checkedAt), now);
  switch (status.name) {
    case "ready":
    case "available":
    case "restarting":
      return newsText(status);
    case "unsupported":
      return {
        title: "Esta copia no se actualiza",
        text: "Corre desde el código fuente. Solo la app instalada busca actualizaciones.",
      };
    case "never":
      return { title: neverSearched, text: searchesAlone };
    // Que se busca lo dice el botón. Aquí, lo que ya se sabía.
    case "checking":
      if (status.known) return newsText(status.known);
      return { title: checked ? `Se buscó ${checked}` : neverSearched, text: searchesAlone };
    case "up-to-date":
      return {
        title: "Al día",
        text: checked ? `Se buscó ${checked}. ${searchesAlone}` : searchesAlone,
      };
    case "downloading": {
      const { version, percent, totalBytes } = status;
      const progress = totalBytes ? `${percent}\u00a0% de ${sizeText(totalBytes)}. ` : "";
      return {
        title: `Descargando la versión ${version}`,
        text: `${progress}Puedes seguir usando la app.`,
      };
    }
    case "check-failed":
      return status.known
        ? {
            ...newsText(status.known),
            warning: "No pudimos buscar actualizaciones. Revisa tu conexión a internet.",
          }
        : { title: "No pudimos buscar actualizaciones", text: retriesAlone, isFailure: true };
    case "download-failed":
      return {
        title: `No pudimos descargar la versión ${status.version}`,
        text: retriesAlone,
        isFailure: true,
      };
  }
}

/** "hoy, 20:39", "ahora mismo" o "el 3 dic 2026, 20:39". */
function checkedText(date: Date, now: Date) {
  const moment = momentInline(date, now);
  if (moment === "ahora") return "ahora mismo";
  return /^\d/.test(moment) ? `el ${moment}` : moment;
}

/**
 * Qué pasa con la Descarga en curso si se reinicia. `percent` es cuánto lleva, si se sabe. No se promete
 * que siga donde iba: una lista HLS empieza de cero.
 */
export function restartText(
  current: Pick<EpisodioDescarga, "title" | "number"> | null,
  percent: number | null,
) {
  if (!current) return "No hay ninguna Descarga en curso.";
  const progress = percent === null ? "" : `, y va por el ${percent}\u00a0%`;
  return `Está bajando ${episodioName(current)}${progress}. Se detiene al cerrar la app y se retoma cuando vuelva a abrirse, aunque puede que empiece de cero.`;
}
