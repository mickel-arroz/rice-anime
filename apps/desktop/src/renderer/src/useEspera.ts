import { timeText } from "./dates.ts";
import { useWakeAt } from "./useNow.ts";

/** Si todavía no llegó ese momento. */
export const isWaiting = (readyAt: string | null | undefined) =>
  Boolean(readyAt && Date.parse(readyAt) > Date.now());

/** A qué hora empieza un Episodio que acaba de publicarse, o `null` si ya puede. */
export function useEspera(readyAt: string | null | undefined) {
  useWakeAt(readyAt ?? null);
  return readyAt && isWaiting(readyAt) ? timeText(new Date(readyAt)) : null;
}
