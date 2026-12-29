import { type FichaRef, hasFicha, type Visto } from "@rice-anime/shared";

/** Los Vistos del Usuario, como se conocen en este Dispositivo. */
export interface VistosState {
  /** Lo último que se pudo cargar, o `null` si todavía no se cargó nada. */
  vistos: Visto[] | null;
  /** La última carga falló: puede que lo que se ve no esté al día. */
  failed: boolean;
}

/** Todavía no se cargó nada. */
export const noVistos: VistosState = { vistos: null, failed: false };

/** Cómo se ordena "Vistos". Queda guardado en el disco: no se cambian. */
export const ordenesDeVistos = ["marked", "rated", "az"] as const;
export type OrdenDeVistos = (typeof ordenesDeVistos)[number];

/** El Visto de un Anime que tiene esas Fichas: basta con que coincida una. */
export const findVisto = (vistos: Visto[] | null, fichas: FichaRef[]) =>
  vistos?.find((visto) => fichas.some((ficha) => hasFicha(visto, ficha)));
