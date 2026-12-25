import {
  sessionCheckMs,
  sessionFocusGapMs,
  sessionRetryMs,
  sessionTickMs,
} from "@rice-anime/shared";
import type { Session } from "./session.ts";

/** Comprueba la sesión mientras la app está abierta, también sin su ventana. */
export function watchSession({ refresh, needsRetry }: Pick<Session, "refresh" | "needsRetry">) {
  let checkedAt = Date.now();

  /** Comprueba si pasó ese tiempo desde la última vez. */
  const checkAfter = (ms: number) => {
    if (Date.now() - checkedAt < ms) return;
    checkedAt = Date.now();
    refresh().catch(() => {});
  };

  const timer = setInterval(
    () => checkAfter(needsRetry() ? sessionRetryMs : sessionCheckMs),
    sessionTickMs,
  );

  return {
    /** El Usuario volvió a la ventana. */
    windowFocused: () => checkAfter(sessionFocusGapMs),
    stop: () => clearInterval(timer),
  };
}
