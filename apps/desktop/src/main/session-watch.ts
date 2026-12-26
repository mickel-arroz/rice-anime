import type { Session } from "./session.ts";

const minute = 60_000;

/**
 * Cada cuánto se comprueba la sesión. El plan gratuito de Workers da 100.000 peticiones al día para
 * todos los Dispositivos. Cada comprobación es además una Sincronización, y son cuatro: la sesión, los
 * Seguimientos, los Dispositivos y lo que le toca a este, que puede ser algo pedido a mano. A este ritmo, uno que nunca se
 * apaga gasta unas 400, y unas pocas más por la Revisión y por cada Descarga.
 */
const connectedMs = 15 * minute;
/** Si la API no respondió, se prueba más seguido, para recuperarse pronto. */
const retryMs = minute;
/** Volver a la ventana muchas veces seguidas no repite la comprobación. */
const focusGapMs = minute;
/** Cada cuánto se mira si ya toca. No gasta peticiones. */
const tickMs = 10_000;

/** Comprueba la sesión mientras la app está abierta, también sin su ventana. */
export function watchSession({ refresh, needsRetry }: Pick<Session, "refresh" | "needsRetry">) {
  let checkedAt = Date.now();

  /** Comprueba si pasó ese tiempo desde la última vez. */
  const checkAfter = (ms: number) => {
    if (Date.now() - checkedAt < ms) return;
    checkedAt = Date.now();
    refresh().catch(() => {});
  };

  const timer = setInterval(() => checkAfter(needsRetry() ? retryMs : connectedMs), tickMs);

  return {
    /** El Usuario volvió a la ventana. */
    windowFocused: () => checkAfter(focusGapMs),
    stop: () => clearInterval(timer),
  };
}
