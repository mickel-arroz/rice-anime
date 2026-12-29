import type { Visto } from "@rice-anime/shared";

/** Los Vistos del Usuario, como se conocen en este Dispositivo. */
export interface VistosState {
  /** Lo último que se pudo cargar, o `null` si todavía no se cargó nada. */
  vistos: Visto[] | null;
  /** La última carga falló: puede que lo que se ve no esté al día. */
  failed: boolean;
}

/** Todavía no se cargó nada. */
export const noVistos: VistosState = { vistos: null, failed: false };
