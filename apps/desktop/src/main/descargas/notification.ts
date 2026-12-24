import { Notification } from "electron";
import { falloTitle, noFolderTitle, noSpaceTitle } from "../../shared/avisos-descargas.ts";
import type { EpisodioDescarga, FalloReason, WaitCause } from "../../shared/descargas.ts";
import { appImage } from "../icon.ts";

/** Se guardan: si el recolector de basura se las lleva, pulsarlas no haría nada. */
const shown = new Set<Notification>();

/** Las notificaciones del sistema de las Descargas. `system` es su nombre: "Windows". */
export function createDescargasNotifier(system: string, onClick: () => void) {
  function notify(title: string, body: string) {
    const notification = new Notification({ title, body, icon: appImage });
    shown.add(notification);
    notification.on("click", () => {
      shown.delete(notification);
      onClick();
    });
    notification.on("close", () => shown.delete(notification));
    notification.show();
  }
  const nameOf = ({ title, number }: EpisodioDescarga) => `${title}, Episodio ${number}`;

  return {
    notifyDownloaded: (episodio: EpisodioDescarga) =>
      notify("Episodio descargado", nameOf(episodio)),

    notifyFailed: (episodio: EpisodioDescarga, reason: FalloReason) =>
      notify("Descarga fallida", `${nameOf(episodio)}. ${falloTitle(reason, system)}.`),

    /** La cola quedó parada. */
    notifyWaiting(cause: WaitCause) {
      if (cause.name === "no-space") {
        return notify(noSpaceTitle(cause.path), "La cola espera. Libera espacio y sigue sola.");
      }
      const { path, problem } = cause;
      const text = () => {
        if (path === null) return "Elige una en Ajustes y la cola sigue sola.";
        return problem === "missing"
          ? `${path} no está. Si es un disco externo, conéctalo.`
          : `${path} no deja escribir. La cola espera.`;
      };
      notify(noFolderTitle(problem), text());
    },
  };
}
