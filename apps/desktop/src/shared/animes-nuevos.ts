import type { AnimeNuevo } from "@rice-anime/shared";

/** Los Animes nuevos, como se conocen en este Dispositivo. */
export interface AnimesNuevosState {
  /** Lo último que se pudo cargar. Vacía si no hay ninguno; `null` si no se sabe. */
  animes: AnimeNuevo[] | null;
  /** La última carga falló: puede que lo que se ve no esté al día. */
  failed: boolean;
}

/** Todavía no se cargó nada. */
export const noAnimesNuevos: AnimesNuevosState = { animes: null, failed: false };
