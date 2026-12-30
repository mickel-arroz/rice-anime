import {
  porSitio,
  revisionInternetMs,
  revisionMaxRetryMs,
  revisionRetryMs,
  type SitioId,
} from "@rice-anime/shared";
import { noDisponible } from "../shared/sitios.ts";
import { type ConActivos, getActivosDeLaApp } from "./sitios/activos.ts";
import type { Sitios } from "./sitios/sitios.ts";

export interface EsperaOptions extends ConActivos {
  sitios: Pick<Sitios, "getState" | "restUntil">;
  hasInternet(): Promise<boolean>;
}

export type Espera = ReturnType<typeof createEspera>;

/** Lo que puede fallar: un Sitio, o la API. */
type Falible = SitioId | "api";

/**
 * Cuándo se puede volver a leer de cada Sitio lo que faltó de una Revisión, si ya falló al leerlo, y volver a
 * usar la API para lo que se cortó por ella. Sin internet, cuando vuelva. Si falla el Sitio o la API, cada vez
 * más tarde, o en cuanto se sepa que volvió.
 */
export function createEspera({
  sitios,
  hasInternet,
  getActivos = getActivosDeLaApp,
}: EsperaOptions) {
  const nueva = () => ({ failures: 0, retryAt: 0, wasUnavailable: false });
  const esperas = { ...porSitio(nueva), api: nueva() };
  let isOffline = false;
  let internetAskedAt = 0;

  const isWaiting = (id: Falible) => isOffline || Date.now() < esperas[id].retryAt;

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
  async function failed(id: Falible) {
    if (!(await checkInternet()) || isWaiting(id)) return;
    const espera = esperas[id];
    const waitMs = Math.min(revisionRetryMs * 2 ** espera.failures, revisionMaxRetryMs);
    espera.failures++;
    espera.retryAt = Date.now() + waitMs;
    if (id !== "api") bringForward(id);
  }

  /** Se sabe que volvió, y por tanto que hay internet: ya no se espera. */
  function returned(id: Falible) {
    esperas[id].retryAt = 0;
    isOffline = false;
  }

  return {
    isWaiting,
    checkInternet,
    failed,
    returned,

    /** Se leyó bien: si vuelve a fallar, se empieza por la espera más corta. */
    succeeded(id: Falible) {
      Object.assign(esperas[id], { failures: 0, retryAt: 0 });
    },

    /** Cambió cómo está algún Sitio. */
    sitiosChanged() {
      const state = sitios.getState();
      for (const { id } of getActivos()) {
        const espera = esperas[id];
        const isUnavailable = noDisponible(state[id]) !== null;
        if (espera.wasUnavailable && !isUnavailable) returned(id);
        espera.wasUnavailable = isUnavailable;
        const { caida } = state[id];
        if (espera.failures === 0 || !caida || Date.parse(caida.retryAt) <= espera.retryAt)
          continue;
        // Volvió a fallar. Antes de que acabe la espera, no cuenta como otro intento.
        if (isWaiting(id)) bringForward(id);
        else void failed(id);
      }
    },

    /** Mira cada cierto rato si volvió internet. Entonces ya no se espera más a nadie. */
    async tick() {
      if (!isOffline || Date.now() - internetAskedAt < revisionInternetMs) return;
      if (!(await checkInternet())) return;
      for (const espera of Object.values(esperas)) espera.retryAt = Date.now();
      for (const { id } of getActivos()) bringForward(id);
    },
  };
}
