import { Notification } from "electron";
import { appImage } from "./icon.ts";

/** Se guardan: si el recolector de basura se las lleva, pulsarlas no haría nada. */
const shown = new Set<Notification>();

/** Muestra una notificación del sistema, y la devuelve para poder quitarla. */
export function notify(title: string, body: string, onClick: () => void) {
  const notification = new Notification({ title, body, icon: appImage });
  shown.add(notification);
  notification.on("click", () => {
    shown.delete(notification);
    onClick();
  });
  notification.on("close", () => shown.delete(notification));
  notification.show();
  return notification;
}
