/** De dónde salen las imágenes de jkanime. La ventana no puede cargar las de ningún otro sitio. */
export const jkanimeImageHosts = ["cdn.jkdesa.com"];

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
