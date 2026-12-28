import type { FichaRef } from "@rice-anime/shared";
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
      /** Los que tampoco están en la carpeta, pero ya están en la cola, en su orden. */
      enCola: number[];
    }
  /** No hay Carpeta raíz, o no se puede usar: no cambió nada. `path` es `null` si no hay ninguna elegida. */
  | { status: "no-folder"; path: string | null; problem: CarpetaProblem }
  /** Está, pero el sistema no dejó leer esa ruta: no cambió nada. */
  | { status: "unreadable"; path: string }
  /** La API no dijo qué Episodios hay, o cuáles ya bajaron aquí: no cambió nada. */
  | { status: "failed" };

/** Lo que pasó con uno de los Animes al validarlos todos. */
export interface AnimeValidado extends FichaRef {
  title: string;
  imageUrl: string | null;
  validacion: Validacion;
}

/** Cómo va "Validar todos", o cómo terminó la última vez desde que se abrió la app. */
export type ValidarTodosState =
  /** No se ha validado. */
  | { status: "idle" }
  /** `done` son los que ya miró. `total` es `null` mientras carga lo que sigue. */
  | { status: "searching"; done: number; total: number | null }
  | {
      status: "done";
      /** Los que miró, en el orden de los Seguimientos. */
      animes: AnimeValidado[];
      /** Cuántos había que mirar. */
      total: number;
      /** Qué le pasó a la Carpeta raíz, si por eso no siguió con los demás. */
      problem: SinCarpeta | null;
    }
  /** No se pudo saber qué Animes sigue. */
  | { status: "failed" }
  /** Se eligió una Carpeta raíz sin conexión, así que no se ha mirado qué hay en ella. */
  | { status: "offline" };

export type SinCarpeta = Extract<Validacion, { status: "no-folder" }>;

export const noValidarTodos: ValidarTodosState = { status: "idle" };
