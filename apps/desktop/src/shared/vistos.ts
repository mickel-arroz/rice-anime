import {
  type FichaRef,
  hasFicha,
  type TandaDeVistos,
  type VistoEnIndice,
} from "@rice-anime/shared";

/**
 * Lo que este Dispositivo sabe de todos los Vistos del Usuario: lo justo para reconocerlos en cualquier pantalla.
 * La lista, con lo que enseña cada card, se pide de tanda en tanda.
 */
export interface VistosState {
  /** Lo último que se pudo cargar, o `null` si todavía no se cargó nada. */
  vistos: VistoEnIndice[] | null;
  /** La de `vistos`: sube con cada cambio, también de otro Dispositivo. */
  version: number;
  /** La última carga falló: puede que lo que se ve no esté al día. */
  failed: boolean;
}

/** Todavía no se cargó nada. */
export const noVistos: VistosState = { vistos: null, version: 0, failed: false };

/** Cómo fue pedir una tanda. `changed`: los Vistos cambiaron desde la anterior, así que hay que empezar otra vez. */
export type TandaLeida =
  { status: "read"; tanda: TandaDeVistos } | { status: "changed" | "failed" };

/** El Visto de un Anime que tiene esas Fichas: basta con que coincida una. */
export const findVisto = (vistos: VistoEnIndice[] | null, fichas: FichaRef[]) =>
  vistos?.find((visto) => fichas.some((ficha) => hasFicha(visto, ficha)));
