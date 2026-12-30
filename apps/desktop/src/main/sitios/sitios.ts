import {
  type FichaRef,
  isActivo,
  porSitio,
  type Sitio,
  type SitioId,
  sitioConfirmMs,
  sitioId,
  sitiosConocidos,
} from "@rice-anime/shared";
import type { EpisodioRef } from "../../shared/descargas.ts";
import type {
  PaginaDeBusqueda,
  Pedido,
  SearchOptions,
  SitioReading,
  SitioState,
  SitiosState,
} from "../../shared/sitios.ts";
import { type ConActivos, isLibreEn } from "./activos.ts";
import type { ServidoresLeidos } from "./adapter.ts";
import type { ReadOptions, SitioBrowser } from "./browser.ts";
import { createDisponibilidad, type Disponibilidad } from "./disponibilidad.ts";
import type { SitioReader } from "./sitio-reader.ts";

interface Abierto {
  reader: SitioReader;
  browser: Pick<SitioBrowser, "getState" | "openVerification" | "cancelVerification">;
}

interface SitiosOptions extends ConActivos {
  hasInternet(): Promise<boolean>;
  /** Cambió cómo está alguno. */
  onChange(): void;
}

export type Sitios = ReturnType<typeof createSitios>;

/**
 * Todos los Sitios abiertos. Cada uno tiene su sesión y su propia Verificación anti-bots. Aquí se sabe
 * cuáles se pueden usar: si el primero de los activos falla no se visita en un rato, y lo que se le pida
 * termina enseguida con el mismo fallo.
 */
export function createSitios(
  abiertos: Record<SitioId, Abierto>,
  { hasInternet, onChange, getActivos }: SitiosOptions,
) {
  /** Solo el primero se prueba solo. Los demás no se visitan sin necesidad. */
  const isPrimero = (id: SitioId) => getActivos()[0]?.id === id;
  const watchOf = (id: SitioId): Disponibilidad =>
    createDisponibilidad({
      isBlocked: () => abiertos[id].browser.getState().isBlocked,
      hasInternet,
      isProbed: () => isPrimero(id),
      probe: () => probe(id),
      onChange,
    });
  const disponibilidad = porSitio(watchOf);

  /** Llega por IPC: el tipo no garantiza el valor. */
  const parse = (id: SitioId) => sitioId.parse(id);
  /** La búsqueda de Inicio. */
  let searching = new AbortController();
  const cancelSearch = () => searching.abort();
  const stateOf = (id: SitioId): SitioState => {
    const porComprobar = disponibilidad[id].getPorComprobar();
    return {
      ...abiertos[id].browser.getState(),
      caida: disponibilidad[id].getCaida(),
      ...(porComprobar && { porComprobar }),
    };
  };
  /** Su inicio respondió después de la última página suya que no. */
  const isConfirmado = porSitio(() => false);

  /**
   * Lee del Sitio, si no está descansando o si el Usuario reintenta, y toma nota de cómo fue. Toda lectura pasa
   * por aquí: uno apagado no se visita, lo pida quien lo pida.
   */
  const read = async <T>(
    id: SitioId,
    kind: { isGeneral: boolean } & Pedido,
    run: (reader: Abierto["reader"]) => Promise<SitioReading<T>>,
  ): Promise<SitioReading<T>> =>
    isActivo(getActivos(), parse(id))
      ? disponibilidad[id].read(kind, async () => {
          const reading = await run(abiertos[id].reader);
          if (reading.status === "unresponsive") isConfirmado[id] = false;
          return reading;
        })
      : { status: "unresponsive" };
  const general = { isGeneral: true };
  const deUnaPagina = { isGeneral: false };

  /**
   * Prueba con su inicio si se puede usar. Nadie lo pidió ahora: no le pide la verificación al Usuario. Con
   * `limitMs`, si no contesta a tiempo es que no responde.
   */
  async function probe(id: SitioId, limitMs?: number) {
    const controller = new AbortController();
    const timer = limitMs && setTimeout(() => controller.abort(), limitMs);
    const { signal } = controller;
    const { status } = await abiertos[id].reader.readInicio({
      signal,
      whenAsked: "probe",
    });
    clearTimeout(timer || undefined);
    await disponibilidad[id].report(status === "cancelled" ? "unresponsive" : status, general);
    isConfirmado[id] = status === "read";
  }

  /** Falló una página que no es el inicio, y no se sabía nada: comprueba si es todo el Sitio. */
  async function confirm(id: SitioId, limitMs?: number) {
    if (isPrimero(id) && !disponibilidad[id].getCaida()) await probe(id, limitMs);
  }

  /** Busca en un Sitio. Que falle un título no quiere decir que falle el primer Sitio: lo dice su inicio. */
  async function readSearch<T>(
    id: SitioId,
    run: (reader: Abierto["reader"]) => Promise<SitioReading<T>>,
    { isRetry, limitMs }: Pedido & { limitMs?: number } = {},
  ) {
    const reading = await read(id, { isGeneral: !isPrimero(id), isRetry }, run);
    const isFailed = reading.status === "unresponsive" || reading.status === "changed";
    if (isFailed) await confirm(id, limitMs);
    return reading;
  }

  return {
    getState: (): SitiosState => porSitio(stateOf),

    /**
     * Busca Animes en uno, y lee una página. Hay una sola búsqueda a la vez, sea del Sitio que sea: la nueva
     * cancela la anterior, y otra página también.
     */
    search(
      id: SitioId,
      text: string,
      { whenAsked, page = 1, isRetry }: SearchOptions = {},
    ): Promise<SitioReading<PaginaDeBusqueda>> {
      parse(id);
      cancelSearch();
      // También llega por IPC.
      if (typeof text !== "string") throw new TypeError("La búsqueda no es un texto");
      if (!Number.isSafeInteger(page) || page < 1) throw new TypeError("Esa página no existe");
      searching = new AbortController();
      const options = { ...(whenAsked && { whenAsked }), signal: searching.signal };
      return readSearch(id, (reader) => reader.readPaginaDeBusqueda(text, page, options), {
        isRetry,
        limitMs: sitioConfirmMs,
      });
    },
    cancelSearch,
    /** Busca aparte de la búsqueda de Inicio: ninguna cancela a la otra. */
    readBusqueda: (id: SitioId, text: string, { isRetry, ...options }: ReadOptions & Pedido) =>
      readSearch(id, (reader) => reader.readBusqueda(text, options), { isRetry }),
    /**
     * Busca algo que solo completa lo que ya se ve. Si falla no pasa nada: no le pide la verificación al Usuario
     * ni comprueba si falla todo el Sitio.
     */
    readComplemento: (id: SitioId, text: string, signal: AbortSignal) =>
      read(id, deUnaPagina, (reader) => reader.readBusqueda(text, { signal, whenAsked: "skip" })),
    readInicio: (id: SitioId, options: ReadOptions) =>
      read(id, general, (reader) => reader.readInicio(options)),
    /** Si ese Sitio publica su horario. */
    hasHorario: (id: SitioId) => abiertos[id].reader.hasHorario(),
    readHorario: (id: SitioId, options: ReadOptions) =>
      read(id, deUnaPagina, (reader) => reader.readHorario(options)),
    /** Lee una Ficha en su Sitio. */
    readAnime: (
      ficha: FichaRef,
      { isRetry, ...options }: Parameters<SitioReader["readAnime"]>[1] & Pedido,
    ) =>
      read(ficha.sitio, { ...deUnaPagina, isRetry }, (reader) => reader.readAnime(ficha, options)),

    /** Lee los Servidores de video de un Episodio. Si su página no responde, comprueba si es todo el Sitio. */
    async readServidores(
      episodio: EpisodioRef,
      signal: AbortSignal,
    ): Promise<SitioReading<ServidoresLeidos>> {
      const { sitio } = episodio;
      // Puede haber muchos esperando. Con que lo pruebe uno cada vez que toca, basta.
      if (disponibilidad[sitio].getCaida()?.cause === "unresponsive")
        return { status: "unresponsive" };
      const reading = await read(sitio, deUnaPagina, (reader) =>
        reader.readServidores(episodio, signal),
      );
      if (reading.status === "unresponsive" && !signal.aborted) await confirm(sitio);
      return reading;
    },
    /** Se sabe que falla todo él, y no una sola página. */
    isDown: (id: SitioId) => disponibilidad[id].getCaida() !== null,
    /**
     * Una página suya no respondió, y no hay otro Sitio: comprueba si falla todo él, aunque no sea el primero. Una
     * vez por página: si ya se miró, basta.
     */
    async confirmDown(id: SitioId) {
      const isKnown = disponibilidad[id].getCaida() || isConfirmado[id];
      if (isActivo(getActivos(), id) && !isKnown) await probe(id);
      return disponibilidad[id].getCaida() !== null;
    },
    /** Alguien lo necesita antes, o después, de cuando tocaría probarlo. Solo si está caído. */
    restUntil: (id: SitioId, time: number) => disponibilidad[id].restUntil(time),

    /** El que pide la verificación. Si son varios, el que se usa antes. */
    getToVerify: (): Sitio | null =>
      getActivos().find(({ id }) => stateOf(id).needsVerification) ?? null,
    openVerification(id: SitioId) {
      if (isActivo(getActivos(), parse(id))) abiertos[id].browser.openVerification();
    },

    /** Cambió la lista de activos. De uno apagado, o que ahora es libre, ya no se le pide la verificación al Usuario. */
    activosChanged() {
      for (const { id } of sitiosConocidos)
        if (!isActivo(getActivos(), id) || isLibreEn(getActivos(), id))
          abiertos[id].browser.cancelVerification();
    },

    /** Empezó a hacer falta la verificación de ese Sitio, o dejó de hacer falta. */
    verificationChanged(id: SitioId) {
      disponibilidad[id].verificationChanged();
      onChange();
    },
  };
}
