import { expect, test } from "vitest";
import { type FiltrosDeVistos, maxQuePasan, sinFiltrosDeVistos } from "./filtros-de-vistos.ts";

const vistos = [1, 2.5, 3, 3.5, 4, 4.5, 5].map((calificacion) => ({ calificacion }));
const pasan = (filtros: Partial<FiltrosDeVistos>) =>
  maxQuePasan(vistos, { ...sinFiltrosDeVistos, ...filtros });

test("sin preguntar se sabe cuántos hay en cada tramo de Calificación", () => {
  expect(pasan({})).toBe(7);
  expect(pasan({ calificaciones: ["five"] })).toBe(1);
  expect(pasan({ calificaciones: ["four"] })).toBe(2);
  expect(pasan({ calificaciones: ["three", "less"] })).toBe(4);
});

test("el Tipo no se sabe: cuentan todos los que podrían ser", () => {
  expect(pasan({ tipos: ["movie"] })).toBe(7);
});
