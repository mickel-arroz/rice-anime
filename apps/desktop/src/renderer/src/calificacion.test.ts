import { expect, test } from "vitest";
import {
  calificacionAt,
  calificacionText,
  calificacionWithKey,
  filledPart,
} from "./calificacion.ts";

test.each([
  // La mitad izquierda de cada estrella da la media.
  [0, 1],
  [23, 1],
  [47, 1],
  [49, 1.5],
  [72, 1.5],
  [73, 2],
  [180, 4],
  [200, 4.5],
  [217, 5],
  [240, 5],
  // Se salió por un lado.
  [-10, 1],
  [260, 5],
])("a %i px de las cinco, que miden 240, quedarían %f", (x, expected) => {
  expect(calificacionAt(x, 240)).toBe(expected);
});

test.each([
  ["ArrowRight", 3, 3.5],
  ["ArrowUp", 3, 3.5],
  ["ArrowLeft", 3, 2.5],
  ["ArrowDown", 3, 2.5],
  ["ArrowRight", 5, 5],
  ["ArrowLeft", 1, 1],
  ["ArrowRight", null, 1],
  ["ArrowLeft", null, 1],
  ["Home", 4.5, 1],
  ["End", null, 5],
  ["1", 4.5, 1],
  ["5", 2, 5],
  // Las demás no eligen nada.
  ["0", 3, null],
  ["6", 3, null],
  ["a", 3, null],
  ["Tab", 3, null],
])("con %s, de %j pasa a %j", (key, from, expected) => {
  expect(calificacionWithKey(key, from)).toBe(expected);
});

test("cada estrella se llena entera, a medias o nada", () => {
  expect([0, 1, 2, 3, 4].map((index) => filledPart(3.5, index))).toEqual([1, 1, 1, 0.5, 0]);
  expect(filledPart(null, 0)).toBe(0);
});

test("se lee con coma, y sin decimales si no los tiene", () => {
  expect(calificacionText(3.5)).toBe("3,5 de 5 estrellas");
  expect(calificacionText(1)).toBe("1 de 5 estrellas");
});
