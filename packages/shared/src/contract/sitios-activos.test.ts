import { expect, test } from "vitest";
import { animeav1, jkanime } from "../constants/sitios.ts";
import { readSitiosActivos } from "./sitios-activos.ts";

const jk = { id: "jkanime", isLibre: true };

test("el orden y el tipo son los de la lista; el nombre y las direcciones, los de la app", () => {
  const url = "https://otro.example/";
  const lista = [
    { ...jk, name: "Otro", url, imagesUrl: url },
    { id: "animeav1", isLibre: false },
  ];
  expect(readSitiosActivos(lista)).toEqual([
    { ...jkanime, isLibre: true },
    { ...animeav1, isLibre: false },
  ]);
});

test("salta uno desconocido, repetido o dañado, sin perder los demás", () => {
  const lista = [
    { id: "nuevo", isLibre: true },
    null,
    { id: "animeav1" },
    jk,
    { ...jk, isLibre: false },
  ];
  expect(readSitiosActivos(lista)).toEqual([{ ...jkanime, isLibre: true }]);
});

test.each([undefined, null, "jkanime", {}, []])("sin una lista no hay ninguno: %j", (lista) => {
  expect(readSitiosActivos(lista)).toEqual([]);
});
