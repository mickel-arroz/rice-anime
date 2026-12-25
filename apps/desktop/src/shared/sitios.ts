import type { Episodio, FichaRef, FichaUpload, SitioId } from "@rice-anime/shared";

/** Un Anime en los resultados de una búsqueda. */
export interface AnimeEncontrado extends FichaRef {
  title: string;
  imageUrl: string | null;
}

/**
 * Lo que se pudo leer en vivo de un Sitio.
 * - `unresponsive`: no respondió, o respondió con un error; más tarde puede funcionar.
 * - `changed`: la app no entiende la página; hace falta actualizarla.
 * - `verification`: nadie pasó la Verificación anti-bots a tiempo. Solo si la lectura tenía un límite.
 * - `cancelled`: quien la pidió ya no la necesita.
 */
export type SitioReading<T> =
  | { status: "read"; value: T }
  | { status: "unresponsive" }
  | { status: "changed" }
  | { status: "verification" }
  | { status: "cancelled" };

/** Lo que le falta a cualquier lectura de un Sitio. */
export interface SitioState {
  /** Falta que el Usuario pase la Verificación anti-bots; lo pendiente sigue solo al pasarla. */
  needsVerification: boolean;
}

/** Lo de cada uno. */
export type SitiosState = Record<SitioId, SitioState>;

type AnimeMetadata = Omit<FichaUpload, "episodios" | "listed" | "expected">;

/** Cómo va la lectura de un Anime: sus datos llegan antes que sus Episodios. */
export interface AnimeProgress extends AnimeMetadata {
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
}
