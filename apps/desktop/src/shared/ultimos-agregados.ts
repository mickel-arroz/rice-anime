import type { UltimoAgregado } from "@rice-anime/shared";

/** Los Últimos agregados, como se conocen en este Dispositivo. */
export interface UltimosAgregadosState {
  /** Lo último que se pudo cargar. Vacía si no ha habido ninguna Revisión; `null` si no se sabe. */
  ultimos: UltimoAgregado[] | null;
  /** La última carga falló: puede que lo que se ve no esté al día. */
  failed: boolean;
}

/** Todavía no se cargó nada. */
export const noUltimosAgregados: UltimosAgregadosState = { ultimos: null, failed: false };
