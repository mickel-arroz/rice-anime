import {
  type FichaRef,
  type Sitio,
  type SitioId,
  sitioId,
  sitioPrincipal,
  sitios,
} from "@rice-anime/shared";
import type { SitioReading, SitioState, SitiosState } from "../../shared/sitios.ts";
import type { ReadOptions, SitioBrowser } from "./browser.ts";
import { createDisponibilidad, type Disponibilidad } from "./disponibilidad.ts";
import type { SitioReader } from "./sitio-reader.ts";

interface Abierto {
  reader: Pick<
    SitioReader,
    | "search"
    | "cancelSearch"
    | "readBusqueda"
    | "readUltimosAgregados"
    | "readHorario"
    | "readAnime"
  >;
  browser: Pick<SitioBrowser, "getState" | "openVerification">;
}

interface SitiosOptions {
  hasInternet(): Promise<boolean>;
  /** Cambió cómo está alguno. */
  onChange(): void;
}

export type Sitios = ReturnType<typeof createSitios>;

/**
 * Todos los Sitios abiertos. Cada uno tiene su sesión y su propia Verificación anti-bots. Aquí se sabe
 * cuáles se pueden usar: si el principal falla no se visita en un rato, y lo que se le pida termina
 * enseguida con el mismo fallo.
 */
export function createSitios(
  abiertos: Record<SitioId, Abierto>,
  { hasInternet, onChange }: SitiosOptions,
) {
  const watchOf = (id: SitioId): Disponibilidad =>
    createDisponibilidad({
      needsVerification: () => abiertos[id].browser.getState().needsVerification,
      hasInternet,
      // El de respaldo no se visita sin necesidad.
      probe: id === sitioPrincipal.id ? () => probe(id) : null,
      onChange,
    });
  const disponibilidad: Record<SitioId, Disponibilidad> = {
    animeav1: watchOf("animeav1"),
    jkanime: watchOf("jkanime"),
  };

  /** Llega por IPC: el tipo no garantiza el valor. */
  const parse = (id: SitioId) => sitioId.parse(id);
  const cancelSearch = () => {
    for (const { id } of sitios) abiertos[id].reader.cancelSearch();
  };
  const stateOf = (id: SitioId): SitioState => ({
    ...abiertos[id].browser.getState(),
    caida: disponibilidad[id].getCaida(),
  });

  /** Lee del Sitio, si no está descansando, y toma nota de cómo fue. */
  async function read<T>(
    id: SitioId,
    kind: { isGeneral: boolean },
    run: (reader: Abierto["reader"]) => Promise<SitioReading<T>>,
  ): Promise<SitioReading<T>> {
    const { whySkip, report } = disponibilidad[parse(id)];
    const skipped = whySkip();
    if (skipped) return { status: skipped };
    const reading = await run(abiertos[id].reader);
    await report(reading.status, kind);
    return reading;
  }
  const general = { isGeneral: true };
  const deUnaPagina = { isGeneral: false };

  /** Prueba si volvió. Nadie lo pidió ahora: no le pide la verificación al Usuario. */
  async function probe(id: SitioId) {
    const { signal } = new AbortController();
    const reading = await abiertos[id].reader.readUltimosAgregados({ signal, verificationMs: 0 });
    await disponibilidad[id].report(reading.status, general);
  }

  return {
    getState: (): SitiosState => ({ animeav1: stateOf("animeav1"), jkanime: stateOf("jkanime") }),

    /**
     * Busca Animes en uno. Hay una sola búsqueda a la vez, sea del Sitio que sea. Con `askOnly` no espera la
     * verificación: se la pide al Usuario, y termina.
     */
    search(id: SitioId, text: string, options?: Pick<ReadOptions, "askOnly">) {
      parse(id);
      cancelSearch();
      return read(id, general, (reader) => reader.search(text, options));
    },
    cancelSearch,

    /** Busca sin que lo haya pedido el Usuario. */
    readBusqueda: (id: SitioId, text: string, options: ReadOptions) =>
      read(id, general, (reader) => reader.readBusqueda(text, options)),
    readUltimosAgregados: (id: SitioId, options: ReadOptions) =>
      read(id, general, (reader) => reader.readUltimosAgregados(options)),
    readHorario: (id: SitioId, options: ReadOptions) =>
      read(id, deUnaPagina, (reader) => reader.readHorario(options)),
    /** Lee una Ficha en su Sitio. */
    readAnime: (ficha: FichaRef, options: Parameters<SitioReader["readAnime"]>[1]) =>
      read(ficha.sitio, deUnaPagina, (reader) => reader.readAnime(ficha, options)),

    /** El que pide la verificación. Si son varios, el que se usa antes. */
    getToVerify: (): Sitio | null => sitios.find(({ id }) => stateOf(id).needsVerification) ?? null,
    openVerification: (id: SitioId) => abiertos[parse(id)].browser.openVerification(),

    /** Empezó a hacer falta la verificación de ese Sitio, o dejó de hacer falta. */
    verificationChanged(id: SitioId) {
      disponibilidad[id].verificationChanged();
      onChange();
    },
  };
}
