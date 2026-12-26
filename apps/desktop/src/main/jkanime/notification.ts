import type { Notification } from "electron";
import { notify } from "../notify.ts";

let last: Notification | null = null;

/** Notificación del sistema: hay que pasar la Verificación anti-bots. Quita la anterior. */
export function notifyVerification(onClick: () => void) {
  last?.close();
  last = notify(
    "Hay que pasar la verificación de jkanime",
    "Pulsa para abrirla. Después seguimos solos.",
    onClick,
  );
}
