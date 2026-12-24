import { Notification } from "electron";
import type { EpisodioDescarga } from "../../shared/descargas.ts";
import { appImage } from "../icon.ts";

/** Se guardan: si el recolector de basura se las lleva, pulsarlas no haría nada. */
const shown = new Set<Notification>();

/** Notificación del sistema: un Episodio se bajó bien. */
export function notifyDownloaded({ title, number }: EpisodioDescarga, onClick: () => void) {
  const notification = new Notification({
    title: "Episodio descargado",
    body: `${title}, Episodio ${number}`,
    icon: appImage,
  });
  shown.add(notification);
  notification.on("click", () => {
    shown.delete(notification);
    onClick();
  });
  notification.on("close", () => shown.delete(notification));
  notification.show();
}
