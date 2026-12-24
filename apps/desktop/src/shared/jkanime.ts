import type { AnimeUpload, Episodio } from "@rice-anime/shared";

/** Un Anime en los resultados de una búsqueda. */
export interface AnimeEncontrado {
  slug: string;
  title: string;
  imageUrl: string | null;
}

/**
 * Lo que se pudo leer en vivo de jkanime.
 * - `unresponsive`: no respondió, o respondió con un error; más tarde puede funcionar.
 * - `changed`: la app no entiende la página; hace falta actualizarla.
 * - `cancelled`: quien la pidió ya no la necesita.
 */
export type JkanimeReading<T> =
  | { status: "read"; value: T }
  | { status: "unresponsive" }
  | { status: "changed" }
  | { status: "cancelled" };

/** Estado general de la lectura de jkanime, para la franja de estado. */
export interface JkanimeState {
  /** Falta que el Usuario pase la Verificación anti-bots; lo pendiente sigue solo al pasarla. */
  needsVerification: boolean;
  /** Por qué falló la última lectura; `null` si fue bien. */
  problem: "unresponsive" | "changed" | null;
}

type AnimeMetadata = Omit<AnimeUpload, "episodios" | "listed">;

/** Cómo va la lectura de un Anime: sus datos llegan antes que sus Episodios. */
export interface AnimeProgress extends AnimeMetadata {
  read: number;
  /** `null` hasta que jkanime dice cuántos hay. */
  total: number | null;
}

/** Un Anime con su lista de Episodios, guardada o recién leída. */
export interface AnimeVisto extends AnimeMetadata {
  episodios: EpisodioVisto[];
}

/** `detectedAt` es `null` hasta que la API lo guarda, que es quien pone la fecha. */
export type EpisodioVisto = Omit<Episodio, "detectedAt"> & { detectedAt: string | null };

/** El detalle de un Anime, que se va completando. */
export interface AnimeDetail {
  slug: string;
  /** Primero lo guardado en el Catálogo y después lo leído. `null` si aún no hay una lista. */
  anime: AnimeVisto | null;
  /** Lo que se sabe de un Anime sin guardar mientras se leen sus Episodios. */
  progress: AnimeProgress | null;
  /** `missing`: jkanime no tiene ese Anime. Los demás fallos son los de `JkanimeReading`. */
  reading: "pending" | "read" | "missing" | "unresponsive" | "changed";
}
