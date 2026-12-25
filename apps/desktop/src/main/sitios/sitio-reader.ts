import type { FichaRef, FichaUpload, InicioUpload } from "@rice-anime/shared";
import type { EpisodioRef } from "../../shared/descargas.ts";
import type { AnimeEncontrado, SitioReading } from "../../shared/sitios.ts";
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
  const run = <T>(lectura: Lectura<T>, options: ReadOptions): Promise<SitioReading<T>> =>
    browser.read(new URL(lectura.path, siteUrl).href, lectura.read, options);

  return {
    /** Busca Animes por nombre. */
    async readBusqueda(
      text: string,
      options: ReadOptions,
    ): Promise<SitioReading<AnimeEncontrado[]>> {
      const lectura = adapter.search(text);
      return lectura ? run(lectura, options) : { status: "read", value: [] };
    },

    /** Lee su página de inicio: los Últimos agregados y los Animes recién añadidos. */
    readInicio: (options: ReadOptions): Promise<SitioReading<InicioUpload>> =>
      run(adapter.inicio(), options),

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
      {
        known,
        horario = null,
        onProgress = () => {},
        onRelacionados = () => {},
        ...options
      }: AnimeReadOptions,
    ): Promise<SitioReading<FichaUpload | null>> =>
      run(adapter.anime(slug, { known, horario, onProgress, onRelacionados }), options),

    /**
     * Lee los Servidores de video de un Episodio. Si el Sitio pide la Verificación anti-bots no la espera ni
     * se la pide al Usuario, porque quizá lo tenga otro: termina con `verification`. Si ya se sabía que la
     * piden todas las páginas, no lo visita.
     */
    readServidores: (
      episodio: EpisodioRef,
      signal: AbortSignal,
    ): Promise<SitioReading<ServidoresLeidos>> =>
      run(adapter.servidores(episodio), { signal, whenAsked: "skip" }),
  };
}
