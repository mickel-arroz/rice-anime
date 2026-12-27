import { expect, test } from "vitest";
import type { Validacion } from "../../shared/validar.ts";
import { validacionInfo } from "./validacion.ts";

type Done = Extract<Validacion, { status: "done" }>;
const upTo = (last: number) => Array.from({ length: last }, (_, index) => index + 1);
const done: Done = { status: "done", nuevos: [], enCarpeta: 0, faltan: [], enCola: [] };
const info = (validacion: Validacion) => {
  const { title, text } = validacionInfo(validacion, "Windows");
  return `${title}. ${text}`;
};

test("al terminar dice cuántos encontró y cuáles faltan", () => {
  const nuevos = upTo(24);
  expect(info({ ...done, nuevos, enCarpeta: 24, faltan: [25, 26] })).toBe(
    "Encontramos 24 en tu carpeta. Marcamos como descargados del 1 al 24. Faltan 2: el 25 y 26.",
  );
  expect(info({ ...done, nuevos: [3], enCarpeta: 5, faltan: [4] })).toBe(
    "Encontramos 1 en tu carpeta. Marcamos como descargado el 3. Falta 1: el 4.",
  );
  expect(info({ ...done, nuevos, enCarpeta: 24 })).toBe(
    "Encontramos 24 en tu carpeta. Marcamos como descargados del 1 al 24. Ya no falta ninguno.",
  );
});

test("si no hay nada nuevo no dice que la carpeta esté vacía cuando no lo está", () => {
  expect(info({ ...done, faltan: [1, 2] })).toBe(
    "No encontramos ninguno en tu carpeta. Faltan 2: el 1 y 2.",
  );
  expect(info({ ...done, enCarpeta: 24, faltan: [25] })).toBe(
    "No encontramos ninguno nuevo en tu carpeta. Los 24 que hay ya estaban marcados. Falta 1: el 25.",
  );
  expect(info({ ...done, enCarpeta: 1, faltan: [2] })).toBe(
    "No encontramos ninguno nuevo en tu carpeta. El que hay ya estaba marcado. Falta 1: el 2.",
  );
});

test("si los que faltan ya están en la cola, no dice que no falte ninguno", () => {
  expect(info({ ...done, nuevos: upTo(4), enCarpeta: 4, enCola: upTo(24).slice(4) })).toBe(
    "Encontramos 4 en tu carpeta. Marcamos como descargados del 1 al 4. Los 20 que faltan ya están en la cola.",
  );
  expect(info({ ...done, enCola: [1] })).toBe(
    "No encontramos ninguno en tu carpeta. El que falta ya está en la cola.",
  );
  // De esos no hay que decir nada más: lo que importa es lo que no va a bajar.
  expect(info({ ...done, faltan: [1], enCola: [2] })).toBe(
    "No encontramos ninguno en tu carpeta. Falta 1: el 1.",
  );
});

test("si no se sabe qué está en cola, no dice qué falta", () => {
  expect(info({ ...done, nuevos: [1], enCarpeta: 1, faltan: null })).toBe(
    "Encontramos 1 en tu carpeta. Marcamos como descargado el 1.",
  );
});

test("si no pudo, dice por qué", () => {
  const path = "E:\\Anime";
  expect(info({ status: "no-folder", path: null, problem: "missing" })).toBe(
    "No encontramos la Carpeta raíz. No has elegido ninguna.",
  );
  expect(info({ status: "no-folder", path, problem: "missing" })).toBe(
    "No encontramos la Carpeta raíz. E:\\Anime no está. Si es un disco externo, conéctalo.",
  );
  expect(info({ status: "unreadable", path })).toBe(
    "No pudimos leer la Carpeta raíz. Windows no dejó leer E:\\Anime.",
  );
  expect(info({ status: "failed" })).toBe(
    "No pudimos validar. No sabemos qué Episodios tiene este Anime o cuáles ya bajaste. Inténtalo de nuevo.",
  );
});
