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
import type { EpisodioDescarga, FalloReason } from "../../shared/descargas.ts";
import { notify as show } from "../notify.ts";
import type { NoticedCause } from "./gestor.ts";

/** Las notificaciones del sistema de las Descargas. `system` es su nombre: "Windows". */
export function createDescargasNotifier(system: string, onClick: () => void) {
  const notify = (title: string, body: string) => show(title, body, onClick);

  return {
    notifyDownloaded: (episodio: EpisodioDescarga) =>
      notify("Episodio descargado", episodioName(episodio)),

    notifyFailed(episodio: EpisodioDescarga, reason: FalloReason) {
      const title = falloTitle(reason, { system, sitio: sitioOf(episodio.sitio).name });
      notify("Descarga fallida", `${episodioName(episodio)}. ${title}.`);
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
