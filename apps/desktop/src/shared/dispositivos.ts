import type { DispositivoVinculado } from "@rice-anime/shared";

/** Los Dispositivos del Usuario, como se conocen en este. */
export interface DispositivosState {
  /**
   * Lo último que se pudo cargar: primero este Dispositivo y después los demás, del visto más
   * recientemente al que menos. `null` si todavía no se cargó nada.
   */
  dispositivos: DispositivoVinculado[] | null;
  /** Cuándo se cargó. */
  syncedAt: string | null;
  /** La última carga falló: puede que lo que se ve no esté al día. */
  failed: boolean;
}

/** Todavía no se cargó nada. */
export const noDispositivos: DispositivosState = {
  dispositivos: null,
  syncedAt: null,
  failed: false,
};
