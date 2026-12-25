import { describe, expect, test } from "vitest";
import { firstWhole, nextPosition, standIn } from "./fila.ts";

describe("la card que ocupa el lugar de otra", () => {
  const before = ["a", "b", "c", "d"];

  test("es ella misma si sigue ahí", () => {
    expect(standIn("b", before, ["nueva", "a", "b", "c", "d"])).toBe("b");
  });

  test("es la siguiente que queda, aunque se quitaran varias", () => {
    expect(standIn("b", before, ["a", "c", "d"])).toBe("c");
    expect(standIn("b", before, ["a", "d"])).toBe("d");
  });

  test("es la anterior si era la última", () => {
    expect(standIn("d", before, ["a", "b", "c"])).toBe("c");
    expect(standIn("d", before, ["a", "nueva"])).toBe("a");
  });

  test("no es ninguna si no queda ninguna de las que había", () => {
    expect(standIn("b", before, [])).toBeUndefined();
    expect(standIn("b", before, ["nueva"])).toBeUndefined();
  });
});

describe("adónde lleva cada flecha", () => {
  // Siete cards de 300 con 12 entre ellas y 32 a los lados, en una ventana de 1100: caben 3 enteras.
  const wide = { step: 312, gap: 12, margin: 32, width: 1100, end: 1136 };

  test("avanza las que se ven enteras, y se queda en los extremos", () => {
    expect(nextPosition(0, 1, wide)).toBe(936);
    expect(nextPosition(936, 1, wide)).toBe(1136);
    expect(nextPosition(936, -1, wide)).toBe(0);
    expect(nextPosition(312, -1, wide)).toBe(0);
  });

  test("desde el final, alineado a la derecha, vuelve a alinear la primera con el título", () => {
    expect(nextPosition(1136, -1, wide)).toBe(312);
  });

  test("avanza una si no cabe ninguna entera", () => {
    const narrow = { step: 312, gap: 12, margin: 32, width: 320, end: 1916 };
    expect(nextPosition(0, 1, narrow)).toBe(312);
    expect(nextPosition(312, -1, narrow)).toBe(0);
  });

  test("tras un gesto que la dejó entre dos, no se salta ninguna que no se viera entera", () => {
    // Caben una entera y un trozo de otra; se ven trozos de la 1 y de la 2.
    const narrow = { step: 312, gap: 12, margin: 32, width: 400, end: 1836 };
    expect(nextPosition(187, 1, narrow)).toBe(312);
    expect(nextPosition(437, -1, narrow)).toBe(312);
  });
});

test("la primera que se ve entera es la que no tapa el borde, aunque asome la anterior", () => {
  expect(firstWhole(0, 312)).toBe(0);
  expect(firstWhole(312, 312)).toBe(1);
  // Con otra escala de pantalla, las posiciones no son números enteros.
  expect(firstWhole(312.4, 312)).toBe(1);
  expect(firstWhole(450, 312)).toBe(2);
});
