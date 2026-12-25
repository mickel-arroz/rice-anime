import { type FichaRef, type Sitio, type SitioId, sitioId, sitios } from "@rice-anime/shared";
import type { SitiosState } from "../../shared/sitios.ts";
import type { ReadOptions, SitioBrowser } from "./browser.ts";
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

export type Sitios = ReturnType<typeof createSitios>;

/** Todos los Sitios abiertos. Cada uno tiene su sesión y su propia Verificación anti-bots. */
export function createSitios(abiertos: Record<SitioId, Abierto>) {
  /** Llega por IPC: el tipo no garantiza el valor. */
  const find = (id: SitioId) => abiertos[sitioId.parse(id)];
  const cancelSearch = () => {
    for (const { id } of sitios) abiertos[id].reader.cancelSearch();
  };

  return {
    getState: (): SitiosState => ({
      animeav1: abiertos.animeav1.browser.getState(),
      jkanime: abiertos.jkanime.browser.getState(),
    }),

    /** Busca Animes en uno. Hay una sola búsqueda a la vez, sea del Sitio que sea. */
    search(id: SitioId, text: string) {
      const { reader } = find(id);
      cancelSearch();
      return reader.search(text);
    },
    cancelSearch,
    /** Busca en uno, aparte de la búsqueda de Inicio: ninguna cancela a la otra. */
    readBusqueda: (id: SitioId, text: string, options: ReadOptions) =>
      find(id).reader.readBusqueda(text, options),

    readUltimosAgregados: (id: SitioId, options: ReadOptions) =>
      find(id).reader.readUltimosAgregados(options),
    readHorario: (id: SitioId, options: ReadOptions) => find(id).reader.readHorario(options),
    /** Lee una Ficha en su Sitio. */
    readAnime: (ficha: FichaRef, options: Parameters<SitioReader["readAnime"]>[1]) =>
      find(ficha.sitio).reader.readAnime(ficha, options),

    /** El que pide la verificación. Si son varios, el que se usa antes. */
    getToVerify: (): Sitio | null =>
      sitios.find(({ id }) => abiertos[id].browser.getState().needsVerification) ?? null,
    openVerification: (id: SitioId) => find(id).browser.openVerification(),
  };
}
