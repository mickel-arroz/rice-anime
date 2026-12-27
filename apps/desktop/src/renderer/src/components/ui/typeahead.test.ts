import { describe, expect, test } from "vitest";
import { findTyped } from "./typeahead.ts";

describe("la opción que se busca escribiendo", () => {
  const tramos = ["1 a 100", "101 a 200", "201 a 300", "1101 a 1180"];
  const orden = ["Más reciente", "A-Z", "Z-A", "Atrasados", "Órdenes"];

  test("es la siguiente que empieza así, dando la vuelta", () => {
    expect(findTyped(tramos, 3, "1")).toBe(0);
    expect(findTyped(tramos, 0, "1")).toBe(1);
    expect(findTyped(tramos, 0, "2")).toBe(2);
  });

  test("con más letras, es la misma mientras siga valiendo", () => {
    expect(findTyped(tramos, 1, "10")).toBe(1);
    expect(findTyped(tramos, 0, "11")).toBe(3);
  });

  test("repetir una letra pasa por todas las que empiezan por ella", () => {
    expect(findTyped(orden, 0, "a")).toBe(1);
    expect(findTyped(orden, 1, "aa")).toBe(3);
    expect(findTyped(orden, 3, "aaa")).toBe(1);
  });

  test("no distingue mayúsculas ni tildes", () => {
    expect(findTyped(orden, 0, "o")).toBe(4);
    expect(findTyped(orden, 1, "MAS")).toBe(0);
  });

  test("no es ninguna si no hay", () => {
    expect(findTyped(tramos, 0, "x")).toBe(-1);
    expect(findTyped([], -1, "x")).toBe(-1);
  });
});
