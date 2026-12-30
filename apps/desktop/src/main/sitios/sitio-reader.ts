import type { FichaRef, InicioUpload } from "@rice-anime/shared";
import type { EpisodioRef } from "../../shared/descargas.ts";
import type { AnimeEncontrado, PaginaDeBusqueda, SitioReading } from "../../shared/sitios.ts";
import type {
  AnimeLeido,
  AnimeOptions,
  Horario,
  Lectura,
  ServidoresLeidos,
  SitioAdapter,
} from "./adapter.ts";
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

  /** Busca Animes por nombre, y lee una página de sus resultados. */
  async function readPaginaDeBusqueda(
    text: string,
    page: number,
    options: ReadOptions,
  ): Promise<SitioReading<PaginaDeBusqueda>> {
    const lectura = adapter.search(text, page);
    return lectura
      ? run(lectura, options)
      : { status: "read", value: { animes: [], nextPage: null } };
  }

  return {
    readPaginaDeBusqueda,

    /** Lo mismo, con solo los Animes de la primera. */
    async readBusqueda(
      text: string,
      options: ReadOptions,
    ): Promise<SitioReading<AnimeEncontrado[]>> {
      const reading = await readPaginaDeBusqueda(text, 1, options);
      return reading.status === "read" ? { ...reading, value: reading.value.animes } : reading;
    },

    /** Lee su página de inicio: los Últimos agregados y los Animes recién añadidos. */
    readInicio: (options: ReadOptions): Promise<SitioReading<InicioUpload>> =>
      run(adapter.inicio(), options),

    /** Si el Sitio publica su horario. Para saberlo no se visita nada. */
    hasHorario: () => adapter.horario() !== null,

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
    ): Promise<SitioReading<AnimeLeido | null>> =>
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
      run(adapter.servidores(episodio), { signal, whenAsked: "skip" }),
  };
}
