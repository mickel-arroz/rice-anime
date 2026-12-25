import { sitioRetryMs, sitioTickMs } from "@rice-anime/shared";
import type { Caida, SitioReading } from "../../shared/sitios.ts";

interface DisponibilidadOptions {
  /** Falta pasar su Verificación anti-bots. */
  needsVerification(): boolean;
  hasInternet(): Promise<boolean>;
  /**
   * Lee su inicio, para saber si volvió, y cuenta con `report` cómo fue. `null` si nadie lo prueba solo:
   * se usa siempre que haga falta y, pasado el rato, su fallo se olvida.
   */
  probe: (() => Promise<void>) | null;
  onChange(): void;
}

export type Disponibilidad = ReturnType<typeof createDisponibilidad>;

/**
 * Si un Sitio entero se puede usar. Lo dice cómo van sus lecturas, sean de quien sean. Mientras no se
 * pueda, lo vuelve a probar cada cierto rato.
 */
export function createDisponibilidad(options: DisponibilidadOptions) {
  const { needsVerification, hasInternet, probe, onChange } = options;
  let caida: Caida | null = null;
  let retryAt = 0;
  let timer: NodeJS.Timeout | undefined;

  const isResting = () => Date.now() < retryAt;
  const postpone = () => {
    retryAt = Date.now() + sitioRetryMs;
  };

  /** Vuelve a probarlo a su hora, mientras no se pueda usar. */
  function watch() {
    if (!caida && !needsVerification()) {
      clearInterval(timer);
      timer = undefined;
    } else if (!timer) {
      postpone();
      timer = setInterval(tick, sitioTickMs);
    }
  }

  function setCaida(cause: Caida["cause"] | null) {
    const isSame = !cause && !caida;
    if (cause) postpone();
    caida = cause && { cause, retryAt: new Date(retryAt).toISOString() };
    watch();
    if (!isSame) onChange();
  }

  function tick() {
    if (isResting()) return;
    if (!probe) return setCaida(null);
    // Antes de saber cómo fue: una página puede tardar más que lo que falta para mirar otra vez.
    postpone();
    void probe();
  }

  return {
    getCaida: () => caida,

    /** Por qué no hay que visitarlo todavía, o `null` si se puede. */
    whySkip: () => (probe && caida && isResting() ? caida.cause : null),

    /**
     * Cómo fue una lectura. `isGeneral` si es de una página que no es de un solo Anime, como el inicio o la
     * búsqueda: solo que fallen esas quiere decir que falla el Sitio.
     */
    async report(status: SitioReading<unknown>["status"], { isGeneral }: { isGeneral: boolean }) {
      switch (status) {
        case "cancelled":
          return;
        case "verification":
          return setCaida(null);
        case "read":
          // Una Ficha que se entiende no dice nada de una búsqueda que no.
          if (isGeneral || caida?.cause === "unresponsive") setCaida(null);
          return;
        case "changed":
          if (isGeneral) setCaida(status);
          return;
        case "unresponsive":
          // Si ya estaba caído, estar además sin internet no quiere decir que haya vuelto.
          if (isGeneral && (caida || (await hasInternet()))) setCaida(status);
      }
    },

    /** Empezó a hacer falta su verificación, o dejó de hacer falta. */
    verificationChanged: watch,
  };
}
