import { revisionPauseMs, revisionVerificationMs } from "@rice-anime/shared";
import type { NoDisponible, SitioReading } from "../shared/sitios.ts";
import type { ReadOptions } from "./sitios/browser.ts";
import { sleep } from "./sleep.ts";

/** Por qué terminó una ejecución antes de tiempo. */
export type StopReason = "stopped" | NoDisponible;

export class RevisionStopped extends Error {
  override name = "RevisionStopped";
  readonly reason: StopReason;

  constructor(reason: StopReason) {
    super(`La Revisión se canceló: ${reason}`);
    this.reason = reason;
  }
}

/** ¿Falló el Sitio, y no la API ni quien la detuvo? */
export const isSitioFailure = (error: unknown): error is RevisionStopped =>
  error instanceof RevisionStopped && error.reason !== "stopped";

/** Una visita a un Sitio. Su lectura tiene que hacer caso a las opciones. `changes` cambia las de siempre. */
export type Visit = <T>(
  read: (options: ReadOptions) => Promise<SitioReading<T>>,
  changes?: Partial<ReadOptions>,
) => Promise<T>;

/** La misma visita, con otras opciones. */
export const withOptions =
  (visit: Visit, options: Partial<ReadOptions>): Visit =>
  (read, changes) =>
    visit(read, { ...options, ...changes });

/** Hay otra cosa que hacer mientras: si el Sitio pide la verificación, no la espera. */
export const askOnly: Partial<ReadOptions> = { whenAsked: "ask", notifyAgain: false };

/** Nadie la necesita ya: si el Sitio pide la verificación, solo se anota. */
export const silent: Partial<ReadOptions> = { whenAsked: "skip", notifyAgain: false };

/**
 * Visita los Sitios, una página tras otra, con pausas. Falla si una no se pudo leer. Si hace falta la
 * verificación notifica al Usuario, aunque ya hiciera falta, y lo espera hasta el límite.
 */
export function createVisits(signal: AbortSignal): Visit {
  let isFirst = true;
  return async (read, changes) => {
    if (!isFirst) await sleep(revisionPauseMs, signal);
    isFirst = false;
    if (signal.aborted) throw new RevisionStopped("stopped");

    const reading = await read({
      signal,
      verificationMs: revisionVerificationMs,
      notifyAgain: true,
      ...changes,
    });
    if (reading.status === "read") return reading.value;
    throw new RevisionStopped(reading.status === "cancelled" ? "stopped" : reading.status);
  };
}
