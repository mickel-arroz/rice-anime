/**
 * Por qué una carpeta no sirve de Carpeta raíz: es del sistema, es de la propia app, es la raíz de un
 * disco, el sistema no deja escribir en ella, o no está; por ejemplo, porque es de un disco externo sin
 * conectar.
 */
export type CarpetaProblem = "system" | "app" | "drive-root" | "not-writable" | "missing";

/** La Carpeta raíz de esta computadora. Es local: no viaja a la API. */
export interface CarpetaRaiz {
  path: string;
  /** Por qué ahora mismo no se puede usar, o `null` si está bien. */
  problem: CarpetaProblem | null;
  /** Espacio libre, o `null` si no se sabe. */
  freeBytes: number | null;
}

/** Qué pasó al elegir la Carpeta raíz con el selector del sistema. */
export type CarpetaChoice =
  /** `previous`: la que había, si era otra. */
  | { status: "chosen"; previous: string | null }
  /** No sirve, y sigue la que había. `path` es la ruta que se eligió. */
  | { status: "rejected"; path: string; problem: CarpetaProblem }
  | { status: "cancelled" };

/** Si se guardó el cambio. `no-folder`: sin una Carpeta raíz válida no se puede activar. */
export type DownloadsChange = "saved" | "failed" | "no-folder";
