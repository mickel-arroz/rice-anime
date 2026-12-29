import type { TipoDeAnime } from "@rice-anime/shared";
import { expect, test } from "vitest";
import {
  countOfFiltrosDeVistos,
  type FiltrosDeVistos,
  filtrarVistos,
  sinFiltrosDeVistos,
} from "./filtros-de-vistos.ts";

const vistos: { calificacion: number; tipo?: TipoDeAnime }[] = [
  { calificacion: 5, tipo: "series" },
  { calificacion: 4.5, tipo: "movie" },
  { calificacion: 4, tipo: "series" },
  { calificacion: 3.5, tipo: "ova" },
  { calificacion: 3 },
  { calificacion: 2.5, tipo: "movie" },
  { calificacion: 1, tipo: "series" },
];
const pasan = (filtros: Partial<FiltrosDeVistos>) =>
  filtrarVistos(vistos, { ...sinFiltrosDeVistos, ...filtros }).map(
    ({ calificacion }) => calificacion,
  );

test("cada Calificación pasa en su tramo, y solo en ese", () => {
  expect(filtrarVistos(vistos, sinFiltrosDeVistos)).toEqual(vistos);
  expect(pasan({ calificaciones: ["five"] })).toEqual([5]);
  expect(pasan({ calificaciones: ["four"] })).toEqual([4.5, 4]);
  expect(pasan({ calificaciones: ["three"] })).toEqual([3.5, 3]);
  expect(pasan({ calificaciones: ["less"] })).toEqual([2.5, 1]);
});

test("varios del mismo grupo suman, y entre Calificación y Tipo se cumplen los dos", () => {
  expect(pasan({ calificaciones: ["less", "five"] })).toEqual([5, 2.5, 1]);
  expect(pasan({ calificaciones: ["four", "less"], tipos: ["movie"] })).toEqual([4.5, 2.5]);
  expect(pasan({ calificaciones: ["five"], tipos: ["ona"] })).toEqual([]);
});

test("uno del que no se sabe el Tipo no pasa un filtro de Tipo", () => {
  expect(pasan({ calificaciones: ["three"], tipos: ["ova", "series"] })).toEqual([3.5]);
});

test("se cuentan los de los dos grupos", () => {
  expect(countOfFiltrosDeVistos(sinFiltrosDeVistos)).toBe(0);
  expect(countOfFiltrosDeVistos({ calificaciones: ["five", "less"], tipos: ["ova"] })).toBe(3);
});
