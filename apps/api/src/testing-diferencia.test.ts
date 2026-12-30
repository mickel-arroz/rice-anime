import { expect, test } from "vitest";
import { primeraDiferencia } from "./testing-diferencia.ts";

test.each([
  [{ a: [1, { b: "x" }] }, { a: [1, { b: "x" }] }, null],
  [{ a: 1, b: undefined }, { a: 1 }, null],
  [{ a: [1, { b: "x" }], c: 1 }, { a: [1, { b: "y" }], c: 2 }, '$.a.1.b: "x" en vez de "y"'],
  [[1], [1, 2], "$.1: undefined en vez de 2"],
  [[1, 2], [1], "$.1: 2 en vez de undefined"],
  [{ a: 1 }, {}, "$.a: 1 en vez de undefined"],
  [[], {}, "$: [] en vez de {}"],
  [null, {}, "$: null en vez de {}"],
])("dice solo lo primero que no coincide: %j y %j", (ahora, antes, diferencia) => {
  expect(primeraDiferencia(ahora, antes)).toBe(diferencia);
});
