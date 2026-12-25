import { type Sitio, verificationNoticeMs } from "@rice-anime/shared";
import type { Notification } from "electron";
import { notify } from "../notify.ts";

interface VerificationNotifierOptions {
  sitio: Sitio;
  /** Si todavía hace falta. */
  isNeeded(): boolean;
  /** Quiénes la esperan, o `null` si no es ninguna Descarga. */
  getEsperan(): string | null;
}

/**
 * La notificación del sistema de que hay que pasar la Verificación anti-bots de un Sitio. Quita la
 * anterior. Espera un momento, para contar a todos los Episodios que la necesitan.
 */
export function createVerificationNotifier(options: VerificationNotifierOptions) {
  const { sitio, isNeeded, getEsperan } = options;
  let last: Notification | null = null;
  let timer: NodeJS.Timeout | undefined;
  return (onClick: () => void) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!isNeeded()) return;
      last?.close();
      last = notify(
        `Hay que pasar la verificación de ${sitio.name}`,
        getEsperan() ?? "Pulsa para abrirla. Después seguimos solos.",
        onClick,
      );
    }, verificationNoticeMs);
  };
}
