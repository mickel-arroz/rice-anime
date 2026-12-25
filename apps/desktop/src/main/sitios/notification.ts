import type { Sitio } from "@rice-anime/shared";
import type { Notification } from "electron";
import { notify } from "../notify.ts";

/** La notificación del sistema de que hay que pasar la Verificación anti-bots de un Sitio. Quita la anterior. */
export function createVerificationNotifier({ name }: Sitio) {
  let last: Notification | null = null;
  return (onClick: () => void) => {
    last?.close();
    last = notify(
      `Hay que pasar la verificación de ${name}`,
      "Pulsa para abrirla. Después seguimos solos.",
      onClick,
    );
  };
}
