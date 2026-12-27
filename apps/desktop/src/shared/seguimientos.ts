import type { Seguimiento } from "@rice-anime/shared";

/** Los Seguimientos del Usuario, como se conocen en este Dispositivo. */
export interface SeguimientosState {
  /** Lo último que se pudo cargar, o `null` si todavía no se cargó nada. */
  seguimientos: Seguimiento[] | null;
  /** La última carga falló: puede que lo que se ve no esté al día. */
  failed: boolean;
}

/** Todavía no se cargó nada. */
export const noSeguimientos: SeguimientosState = { seguimientos: null, failed: false };

/** Cómo se ordena "Estoy viendo". Queda guardado en el disco: no se cambian. */
export const ordenes = ["recent", "az", "za"] as const;
export type Orden = (typeof ordenes)[number];
