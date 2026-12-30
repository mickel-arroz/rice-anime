import type {
  Episodio,
  FichaRef,
  FichaUpload,
  Sitio,
  SitioId,
  TipoDeAnime,
} from "@rice-anime/shared";

/** Un Anime, por una de sus Fichas, y cómo se llama. */
export interface AnimeConTitulo extends FichaRef {
  title: string;
}

/** Un Anime en los resultados de una búsqueda. */
export interface AnimeEncontrado extends AnimeConTitulo {
  imageUrl: string | null;
  /**
   * `null` si no se conoce el que dice el Sitio. Sin él, es que ahí no lo dice: los resultados de una búsqueda
   * lo dicen siempre, y los relacionados de AnimeAV1, no.
   */
  tipo?: TipoDeAnime | null;
  /** Solo la traen los resultados de una búsqueda en AnimeAV1, y no siempre. */
  description?: string;
}

/** Una página de los resultados de una búsqueda. */
export interface PaginaDeBusqueda {
  /** En el orden del Sitio. */
  animes: AnimeEncontrado[];
  /** El número de la siguiente, o `null` si es la última. Sin él, el Sitio no dice si hay otra. */
  nextPage?: number | null;
}

/** Un Anime relacionado con el del Detalle. Lo que no se sabe es `null`. */
export interface Relacionado extends AnimeEncontrado {
  /** Qué es para él, como lo llama su Sitio: "Precuela". */
  relacion: string | null;
  /** El de su estreno. */
  year: number | null;
}

/** Los relacionados con un Anime, del más antiguo al más nuevo, y dónde va él. Hay alguno, al menos. */
export interface LineaDeTiempo {
  anteriores: Relacionado[];
  abierto: Pick<Relacionado, "year" | "tipo">;
  posteriores: Relacionado[];
}

/**
 * Lo que se pudo leer en vivo de un Sitio.
 * - `unresponsive`: no respondió, o respondió con un error; más tarde puede funcionar.
 * - `changed`: la app no entiende la página; hace falta actualizarla.
 * - `verification`: nadie pasó la Verificación anti-bots a tiempo. Solo si la lectura tenía un límite. Uno libre
 *   que la pide es `unresponsive`.
 * - `cancelled`: quien la pidió ya no la necesita.
 */
export type SitioReading<T> =
  | { status: "read"; value: T }
  | { status: "unresponsive" }
  | { status: "changed" }
  | { status: "verification" }
  | { status: "cancelled" };

/** Cómo está un Sitio entero. Que falle una sola Ficha, o un solo Episodio, no cuenta. */
export interface SitioState {
  /** Falta que el Usuario pase la Verificación anti-bots; lo pendiente sigue solo al pasarla. Nunca en uno libre. */
  needsVerification: boolean;
  /** La piden todas sus páginas. Si no, solo la de un reproductor, y lo demás se puede leer. */
  isBlocked: boolean;
  /** `null` si responde bien, o si no se ha probado. No tener internet tampoco lo es. */
  caida: Caida | null;
  /** Por qué estaba caído, si ya se puede volver a usar y nada dice todavía que haya vuelto. */
  porComprobar?: Caida["cause"];
}

/**
 * Qué hace una lectura si el Sitio pide la verificación. Las que no la esperan terminan con `verification`.
 * - `wait`: se la pide al Usuario y espera a que la pase.
 * - `ask`: se la pide, si nadie lo había hecho. Si ya la piden todas las páginas, ni siquiera carga esta.
 * - `skip`: igual, pero solo anota que hace falta.
 * - `probe`: también solo lo anota, y carga la página en todo caso: quizá ya no la pida.
 */
export type WhenAsked = "wait" | "ask" | "skip" | "probe";

/** Lo que pide el Usuario de un Sitio. */
export interface Pedido {
  /** Pulsó "Reintentar": se lee de verdad, aunque el Sitio esté caído y todavía no toque probarlo. */
  isRetry?: boolean | undefined;
}

export interface SearchOptions extends Pedido {
  /** Sin decirlo, espera la verificación. */
  whenAsked?: WhenAsked;
  /** Cuál de sus páginas de resultados. Sin decirlo, la primera. */
  page?: number;
}

/** Un Sitio que no se puede leer. */
export interface Caida {
  /** No responde, o cambió su página y hace falta una versión nueva. */
  cause: "unresponsive" | "changed";
  /** Cuándo se vuelve a probar. */
  retryAt: string;
}

/** Por qué no se puede usar un Sitio ahora. */
export type NoDisponible = "verification" | Caida["cause"];

/** Por qué no está disponible, o `null` si lo está. Mientras no lo esté el principal, se usa uno de respaldo. */
export const noDisponible = ({ isBlocked, caida }: SitioState): NoDisponible | null =>
  isBlocked ? "verification" : (caida?.cause ?? null);

/**
 * Si hay que tratarlo como caído, según por qué no está disponible. Uno libre que pide la verificación lo está: no
 * se le ofrece al Usuario pasarla, y se usa el siguiente. A uno con verificación solo le falta que la pase.
 */
export const isComoCaido = (
  { isLibre }: Pick<Sitio, "isLibre">,
  why: NoDisponible | null,
): boolean => (why === "verification" ? isLibre : why !== null);

/** Lo de cada uno. */
export type SitiosState = Record<SitioId, SitioState>;

type AnimeMetadata = Omit<FichaUpload, "episodios" | "listed" | "expected">;

/** Cómo va la lectura de un Anime: sus datos llegan antes que sus Episodios. */
export interface AnimeProgress extends AnimeMetadata {
  generos: string[];
  read: number;
  /** `null` hasta que el Sitio dice cuántos hay. */
  total: number | null;
}

/** Un Anime con sus Episodios, guardados o recién leídos. */
export interface AnimeVisto extends AnimeMetadata {
  episodios: EpisodioVisto[];
  /**
   * Su lista se leyó en su Sitio hasta el final, ahora o antes. Si no, solo se conocen Episodios
   * sueltos, como los que trajeron los Últimos agregados: faltan otros, y no se sabe cuáles.
   */
  complete: boolean;
}

/** `detectedAt` es `null` hasta que la API lo guarda, que es quien pone la fecha. */
export type EpisodioVisto = Omit<Episodio, "detectedAt"> & { detectedAt: string | null };

/** El detalle de un Anime, que se va completando. */
export interface AnimeDetail {
  /** La que se abrió. */
  ficha: FichaRef;
  /** Primero lo guardado en el Catálogo y después lo leído. `null` si aún no hay nada. */
  anime: AnimeVisto | null;
  /** Lo que se sabe de un Anime sin una lista completa mientras se leen sus Episodios. */
  progress: AnimeProgress | null;
  /** `missing`: el Sitio no tiene ese Anime. Los demás fallos son los de `SitioReading`. */
  reading: "pending" | "read" | "missing" | "unresponsive" | "changed" | "verification";
  /** Como los llama su Sitio. Salen de la última lectura desde que se abrió la app, y no se guardan. `null` sin ninguna. */
  generos: string[] | null;
  /** Sale de la última lectura, y no se guarda. `null` si no se ha leído, o si no hay ningún relacionado. */
  relacionados: LineaDeTiempo | null;
}
