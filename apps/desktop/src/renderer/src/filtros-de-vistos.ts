import type { TipoDeAnime, Visto } from "@rice-anime/shared";
import { type Marcados, passes } from "./filtros.ts";

/** Las Calificaciones se filtran por tramos. */
export type Tramo = "five" | "four" | "three" | "less";

/** En el orden en que se ofrecen. */
export const tramoNames: Record<Tramo, string> = {
  five: "5 estrellas",
  four: "4 y 4,5",
  three: "3 y 3,5",
  less: "Menos de 3",
};

/** Qué Vistos se ven. No se recuerdan al cerrar la app. */
export interface FiltrosDeVistos {
  calificaciones: Marcados<Tramo>;
  tipos: Marcados<TipoDeAnime>;
}

export const sinFiltrosDeVistos: FiltrosDeVistos = { calificaciones: [], tipos: [] };

export const countOfFiltrosDeVistos = ({ calificaciones, tipos }: FiltrosDeVistos) =>
  calificaciones.length + tipos.length;

function tramoOf(calificacion: number): Tramo {
  if (calificacion >= 5) return "five";
  if (calificacion >= 4) return "four";
  return calificacion >= 3 ? "three" : "less";
}

/** Los que pasan los filtros, en el orden en que estaban. */
export const filtrarVistos = <
  Uno extends Pick<Visto, "calificacion"> & Partial<Pick<Visto, "tipo">>,
>(
  vistos: Uno[],
  { calificaciones, tipos }: FiltrosDeVistos,
) =>
  vistos.filter(
    ({ calificacion, tipo }) =>
      passes(calificaciones, tramoOf(calificacion)) && passes(tipos, tipo),
  );
