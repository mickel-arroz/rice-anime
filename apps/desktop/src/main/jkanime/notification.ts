import { Notification } from "electron";
import { appImage } from "../icon.ts";

/** Se guarda la última: si el recolector de basura se la lleva, pulsarla no haría nada. */
let shown: Notification | null = null;

/** Notificación del sistema: hay que pasar la Verificación anti-bots. */
export function notifyVerification(onClick: () => void) {
  shown?.close();
  shown = new Notification({
    title: "Hay que pasar la verificación de jkanime",
    body: "Pulsa para abrirla. Después seguimos solos.",
    icon: appImage,
  });
  shown.on("click", onClick);
  shown.show();
}
