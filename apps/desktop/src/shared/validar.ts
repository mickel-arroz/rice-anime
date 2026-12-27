import type { CarpetaProblem } from "./ajustes.ts";

/** Qué pasó al Validar un Anime. */
export type Validacion =
  | {
      status: "done";
      /** Los que se marcaron ahora como descargados, de menor a mayor. */
      nuevos: number[];
      /** Cuántos Episodios del Catálogo tienen su video en la carpeta, también los que ya se sabían. */
      enCarpeta: number;
      /** Los que todavía le faltan a esta PC, en su orden. `null` si no se sabe qué está en cola. */
      faltan: number[] | null;
    }
  /** No hay Carpeta raíz, o no se puede usar: no cambió nada. `path` es `null` si no hay ninguna elegida. */
  | { status: "no-folder"; path: string | null; problem: CarpetaProblem }
  /** Está, pero el sistema no dejó leer esa ruta: no cambió nada. */
  | { status: "unreadable"; path: string }
  /** La API no dijo qué Episodios hay, o cuáles ya bajaron aquí: no cambió nada. */
  | { status: "failed" };
