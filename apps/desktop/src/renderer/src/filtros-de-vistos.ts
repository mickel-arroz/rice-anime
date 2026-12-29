import {
  type TipoDeAnime,
  type TramoDeCalificacion,
  tramosDeCalificacion,
} from "@rice-anime/shared";
import type { Marcados } from "./filtros.ts";

/** Las Calificaciones se filtran por tramos. En el orden en que se ofrecen. */
export const tramoNames: Record<TramoDeCalificacion, string> = {
  five: "5 estrellas",
  four: "4 y 4,5",
  three: "3 y 3,5",
  less: "Menos de 3",
};

/** Qué Vistos se ven. No se recuerdan al cerrar la app. Los filtra la API, que los tiene todos. */
export interface FiltrosDeVistos {
  calificaciones: Marcados<TramoDeCalificacion>;
  tipos: Marcados<TipoDeAnime>;
}

export const sinFiltrosDeVistos: FiltrosDeVistos = { calificaciones: [], tipos: [] };

export const countOfFiltrosDeVistos = ({ calificaciones, tipos }: FiltrosDeVistos) =>
  calificaciones.length + tipos.length;

/**
 * Los que podrían pasar los filtros, por lo que se sabe de todos sin preguntar: su Calificación, y no su Tipo. Nunca
 * son menos de los que pasan.
 */
export const maxQuePasan = (
  vistos: { calificacion: number }[],
  { calificaciones }: FiltrosDeVistos,
) =>
  calificaciones.length === 0
    ? vistos.length
    : vistos.filter(({ calificacion }) =>
        calificaciones.some((tramo) => {
          const { min, max } = tramosDeCalificacion[tramo];
          return calificacion >= min && calificacion <= max;
        }),
      ).length;
