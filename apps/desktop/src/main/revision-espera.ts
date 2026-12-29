import {
  porSitio,
  revisionInternetMs,
  revisionMaxRetryMs,
  revisionRetryMs,
  type SitioId,
  sitios as todos,
} from "@rice-anime/shared";
import { noDisponible } from "../shared/sitios.ts";
import type { Sitios } from "./sitios/sitios.ts";

export interface EsperaOptions {
  sitios: Pick<Sitios, "getState" | "restUntil">;
  hasInternet(): Promise<boolean>;
}

export type Espera = ReturnType<typeof createEspera>;

/**
 * Cuándo se puede volver a leer de cada Sitio lo que faltó de una Revisión, si ya falló al leerlo. Sin
 * internet, cuando vuelva. Si falla el Sitio, cada vez más tarde, o en cuanto se sepa que volvió.
 */
export function createEspera({ sitios, hasInternet }: EsperaOptions) {
  const esperas = porSitio(() => ({ failures: 0, retryAt: 0, wasUnavailable: false }));
  let isOffline = false;
  let internetAskedAt = 0;

  const isWaiting = (id: SitioId) => isOffline || Date.now() < esperas[id].retryAt;

  /** Pregunta si hay internet. Si no, no se lee nada hasta que vuelva. */
  async function checkInternet() {
    internetAskedAt = Date.now();
    isOffline = !(await hasInternet());
    return !isOffline;
  }

  /** Si el Sitio está caído, se prueba cuando acaba esta espera, y no cuando le tocaría. */
  function bringForward(id: SitioId) {
    const { failures, retryAt } = esperas[id];
    const { caida } = sitios.getState()[id];
    if (failures > 0 && caida && Date.parse(caida.retryAt) > retryAt) sitios.restUntil(id, retryAt);
  }

  /** Falló otra vez, aunque lo cuenten dos a la vez. */
  async function failed(id: SitioId) {
    if (!(await checkInternet()) || isWaiting(id)) return;
    const espera = esperas[id];
    const waitMs = Math.min(revisionRetryMs * 2 ** espera.failures, revisionMaxRetryMs);
    espera.failures++;
    espera.retryAt = Date.now() + waitMs;
    bringForward(id);
  }

  return {
    isWaiting,
    checkInternet,
    failed,

    /** Se leyó bien: si vuelve a fallar, se empieza por la espera más corta. */
    succeeded(id: SitioId) {
      Object.assign(esperas[id], { failures: 0, retryAt: 0 });
    },

    /** Cambió cómo está algún Sitio. */
    sitiosChanged() {
      const state = sitios.getState();
      for (const { id } of todos) {
        const espera = esperas[id];
        const isUnavailable = noDisponible(state[id]) !== null;
        if (espera.wasUnavailable && !isUnavailable) {
          espera.retryAt = 0;
          isOffline = false;
        }
        espera.wasUnavailable = isUnavailable;
        const { caida } = state[id];
        if (espera.failures === 0 || !caida || Date.parse(caida.retryAt) <= espera.retryAt)
          continue;
        // Volvió a fallar. Antes de que acabe la espera, no cuenta como otro intento.
        if (isWaiting(id)) bringForward(id);
        else void failed(id);
      }
    },

    /** Mira cada cierto rato si volvió internet. Entonces ya no se espera más a ningún Sitio. */
    async tick() {
      if (!isOffline || Date.now() - internetAskedAt < revisionInternetMs) return;
      if (!(await checkInternet())) return;
      for (const { id } of todos) {
        esperas[id].retryAt = Date.now();
        bringForward(id);
      }
    },
  };
}
