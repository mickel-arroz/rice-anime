import { sitioOf } from "@rice-anime/shared";
import {
  episodioName,
  externalDiskHint,
  falloTitle,
  folderProblemText,
  missingSpaceText,
  noFolderTitle,
  noSpaceTitle,
} from "../../shared/avisos-descargas.ts";
import type { EpisodioApartado, EpisodioDescarga, Fallo } from "../../shared/descargas.ts";
import { notify as show } from "../notify.ts";
import type { NoticedCause } from "./gestor.ts";

interface DescargasNotifierOptions {
  /** El nombre del sistema: "Windows". */
  system: string;
  onClick(): void;
  /** Se pulsó la de elegir la Ficha de un Anime. */
  onChoose(episodio: EpisodioApartado): void;
}

/** Las notificaciones del sistema de las Descargas. */
export function createDescargasNotifier({ system, onClick, onChoose }: DescargasNotifierOptions) {
  const notify = (title: string, body: string) => show(title, body, onClick);

  return {
    notifyDownloaded: (episodio: EpisodioDescarga) =>
      notify("Episodio descargado", episodioName(episodio)),

    notifyFailed(episodio: EpisodioDescarga, fallo: Fallo) {
      const title = falloTitle(fallo, { system, ficha: episodio });
      notify("Descarga fallida", `${episodioName(episodio)}. ${title}.`);
    },

    /** Hay que decir cuál es un Anime en un Sitio. */
    notifyChoose(episodio: EpisodioApartado) {
      const { title, number, cause } = episodio;
      show(
        `Elige cuál es ${title}`,
        `En ${sitioOf(cause.sitio).name} hay varios parecidos, y su Episodio ${number} espera.`,
        () => onChoose(episodio),
      );
    },

    /** La cola quedó parada. */
    notifyWaiting(cause: NoticedCause) {
      if (cause.name === "no-space") {
        return notify(
          noSpaceTitle(cause),
          cause.rule === "minimum"
            ? `${missingSpaceText(cause)}. La cola sigue sola cuando los haya.`
            : "La cola espera. Libera espacio y sigue sola.",
        );
      }
      const { path, problem } = cause;
      const next = problem === "missing" ? externalDiskHint : "La cola espera";
      notify(
        noFolderTitle(problem),
        path === null
          ? "Elige una en Ajustes y la cola sigue sola."
          : `${folderProblemText(path, problem)}. ${next}.`,
      );
    },
  };
}
