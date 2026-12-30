import { sitioRetryMs, sitioTickMs } from "@rice-anime/shared";
import type { Caida, Pedido, SitioReading } from "../../shared/sitios.ts";

interface DisponibilidadOptions {
  /** Falta pasar su Verificación anti-bots, y la piden todas sus páginas. */
  isBlocked(): boolean;
  hasInternet(): Promise<boolean>;
  /**
   * Se prueba solo, y mientras esté caído no se visita. Si no, se usa siempre que haga falta y, pasado el rato,
   * su fallo se olvida, hasta que otra lectura diga cómo está. Puede cambiar.
   */
  isProbed(): boolean;
  /** Lee su inicio, para saber si volvió, y cuenta con `report` cómo fue. */
  probe(): Promise<void>;
  onChange(): void;
}

export type Disponibilidad = ReturnType<typeof createDisponibilidad>;

/**
 * Si un Sitio entero se puede usar. Lo dice cómo van sus lecturas, sean de quien sean. Mientras no se
 * pueda, lo vuelve a probar cada cierto rato.
 */
export function createDisponibilidad(options: DisponibilidadOptions) {
  const { isBlocked, hasInternet, isProbed, probe, onChange } = options;
  let caida: Caida | null = null;
  /** La que se olvidó, mientras ninguna lectura diga si volvió. */
  let olvidada: Caida["cause"] | null = null;
  let retryAt = 0;
  let timer: NodeJS.Timeout | undefined;
  /** Las lecturas en curso que dirán si falla el Sitio. */
  let generalReads = 0;

  const isResting = () => Date.now() < retryAt;
  const postpone = () => {
    retryAt = Date.now() + sitioRetryMs;
  };

  /** Vuelve a probarlo a su hora, mientras no se pueda usar. */
  function watch() {
    if (!caida && !isBlocked()) {
      clearInterval(timer);
      timer = undefined;
    } else if (!timer) {
      postpone();
      timer = setInterval(tick, sitioTickMs);
    }
  }

  /** `porComprobar`: la que se olvida, sin saber si volvió. */
  function setCaida(cause: Caida["cause"] | null, porComprobar: Caida["cause"] | null = null) {
    const isSame = !cause && !caida && !olvidada;
    olvidada = porComprobar;
    if (cause) postpone();
    caida = cause && { cause, retryAt: new Date(retryAt).toISOString() };
    watch();
    if (!isSame) onChange();
  }

  function tick() {
    if (isResting()) return;
    if (!isProbed()) return setCaida(null, caida?.cause ?? null);
    // Alguien ya lee su inicio: con eso se sabrá si volvió, y una visita más no diría nada nuevo.
    if (caida && generalReads > 0) return;
    // Antes de saber cómo fue: una página puede tardar más que lo que falta para mirar otra vez.
    postpone();
    void probe();
  }

  /**
   * Cómo fue una lectura. `isGeneral` si es de una página que no es de un solo Anime, como el inicio: solo
   * que fallen esas quiere decir que falla el Sitio.
   */
  async function report(
    status: SitioReading<unknown>["status"],
    { isGeneral }: { isGeneral: boolean },
  ) {
    switch (status) {
      case "cancelled":
        return;
      case "verification":
        return setCaida(null);
      case "read":
        // Una Ficha que se entiende no dice nada de un inicio que no.
        if (isGeneral || olvidada || caida?.cause === "unresponsive") setCaida(null);
        return;
      case "changed":
        if (isGeneral || olvidada === status) setCaida(status);
        return;
      case "unresponsive":
        // Si ya estaba caído, estar además sin internet no quiere decir que haya vuelto.
        if ((isGeneral || olvidada) && (caida || (await hasInternet()))) setCaida(status);
    }
  }

  return {
    getCaida: () => caida,
    /** Por qué falló la última vez, si se olvidó y ninguna lectura ha dicho todavía si volvió. */
    getPorComprobar: () => olvidada,

    /** Lee del Sitio, si no está descansando o si el Usuario reintenta, y toma nota de cómo fue. */
    async read<T>(kind: { isGeneral: boolean } & Pedido, run: () => Promise<SitioReading<T>>) {
      if (isProbed() && caida && isResting() && !kind.isRetry) return { status: caida.cause };
      if (kind.isGeneral) generalReads++;
      try {
        const reading = await run();
        await report(reading.status, kind);
        return reading;
      } finally {
        if (kind.isGeneral) generalReads--;
      }
    },
    report,

    /** Si está caído, cambia hasta cuándo descansa: entonces se prueba otra vez. */
    restUntil(time: number) {
      if (!caida) return;
      retryAt = time;
      caida = { ...caida, retryAt: new Date(time).toISOString() };
      onChange();
    },

    /** Empezó a hacer falta su verificación, o dejó de hacer falta. */
    verificationChanged: watch,
  };
}
