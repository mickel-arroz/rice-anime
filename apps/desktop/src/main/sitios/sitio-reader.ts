import type { FichaRef, FichaUpload, UltimoAgregado } from "@rice-anime/shared";
import type { EpisodioRef } from "../../shared/descargas.ts";
import type { AnimeEncontrado, SitioReading, WhenAsked } from "../../shared/sitios.ts";
import type { AnimeOptions, Horario, Lectura, ServidoresLeidos, SitioAdapter } from "./adapter.ts";
import type { ReadOptions, SitioBrowser } from "./browser.ts";

interface SitioReaderOptions {
  adapter: SitioAdapter;
  browser: Pick<SitioBrowser, "read">;
  /** A dónde se conecta. Es la dirección del Sitio, salvo en los tests. */
  siteUrl: string;
}

type AnimeReadOptions = ReadOptions & Pick<AnimeOptions, "known"> & Partial<AnimeOptions>;

export type SitioReader = ReturnType<typeof createSitioReader>;

/** Todo lo que la app lee en vivo de un Sitio, con su Navegador. */
export function createSitioReader({ adapter, browser, siteUrl }: SitioReaderOptions) {
  let searching = new AbortController();
  const cancelSearch = () => searching.abort();

  const run = <T>(lectura: Lectura<T>, options: ReadOptions): Promise<SitioReading<T>> =>
    browser.read(new URL(lectura.path, siteUrl).href, lectura.read, options);

  return {
    /** Busca Animes por nombre. Hay una sola búsqueda a la vez: la nueva cancela la anterior. */
    async search(
      text: string,
      whenAsked: WhenAsked = "wait",
    ): Promise<SitioReading<AnimeEncontrado[]>> {
      // Llega por IPC: el tipo no garantiza el valor.
      if (typeof text !== "string") throw new TypeError("La búsqueda no es un texto");
      cancelSearch();
      const lectura = adapter.search(text);
      if (!lectura) return { status: "read", value: [] };
      searching = new AbortController();
      return run(lectura, { ...whenAskedOptions[whenAsked], signal: searching.signal });
    },
    cancelSearch,

    /** Busca Animes sin que nadie lo haya pedido: no cancela la búsqueda del Usuario, ni ella a esta. */
    async readBusqueda(
      text: string,
      options: ReadOptions,
    ): Promise<SitioReading<AnimeEncontrado[]>> {
      const lectura = adapter.search(text);
      return lectura ? run(lectura, options) : { status: "read", value: [] };
    },

    readUltimosAgregados: (options: ReadOptions): Promise<SitioReading<UltimoAgregado[]>> =>
      run(adapter.ultimosAgregados(), options),

    /** Lee el último Episodio de cada Anime en emisión. `null` es que el Sitio no lo publica. */
    async readHorario(options: ReadOptions): Promise<SitioReading<Horario | null>> {
      const lectura = adapter.horario();
      return lectura ? run(lectura, options) : { status: "read", value: null };
    },

    /**
     * Lee una Ficha. Si se dijo qué se conocía, puede traer solo los Episodios que faltaban. `null` es que
     * el Sitio no la tiene.
     */
    readAnime: (
      { slug }: FichaRef,
      { known, horario = null, onProgress = () => {}, ...options }: AnimeReadOptions,
    ): Promise<SitioReading<FichaUpload | null>> =>
      run(adapter.anime(slug, { known, horario, onProgress }), options),

    /**
     * Lee los Servidores de video de un Episodio. Si el Sitio pide la Verificación anti-bots no la espera ni
     * se la pide al Usuario, porque quizá lo tenga otro: termina con `verification`. Si ya se sabía que la
     * piden todas las páginas, no lo visita.
     */
    readServidores: (
      episodio: EpisodioRef,
      signal: AbortSignal,
    ): Promise<SitioReading<ServidoresLeidos>> =>
      run(adapter.servidores(episodio), { signal, askOnly: true, verificationMs: 0 }),
  };
}

const whenAskedOptions: Record<WhenAsked, Pick<ReadOptions, "askOnly" | "verificationMs">> = {
  wait: {},
  ask: { askOnly: true },
  skip: { verificationMs: 0 },
};
