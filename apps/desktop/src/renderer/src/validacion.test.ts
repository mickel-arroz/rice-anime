import { expect, test } from "vitest";
import type { Validacion } from "../../shared/validar.ts";
import { numbersText, validacionInfo } from "./validacion.ts";

type Done = Extract<Validacion, { status: "done" }>;
const upTo = (last: number) => Array.from({ length: last }, (_, index) => index + 1);
const done: Done = { status: "done", nuevos: [], enCarpeta: 0, faltan: [] };
const info = (validacion: Validacion, faltan: number[] = []) => {
  const { title, text } = validacionInfo(validacion, faltan, "Windows");
  return `${title}. ${text}`;
};

test("dice qué Episodios son, y junta los seguidos", () => {
  expect(numbersText([25])).toBe("el 25");
  expect(numbersText([25, 26])).toBe("el 25 y 26");
  expect(numbersText(upTo(24))).toBe("del 1 al 24");
  expect(numbersText([7, 8, 10, 11])).toBe("el 7, 8, 10 y 11");
  expect(numbersText([...upTo(3), 5, 7.5, 9, 10, 11])).toBe("del 1 al 3, 5, 7.5 y del 9 al 11");
});

test("al terminar dice cuántos encontró y cuáles faltan", () => {
  const nuevos = upTo(24);
  expect(info({ ...done, nuevos, enCarpeta: 24, faltan: [25, 26] }, [25, 26])).toBe(
    "Encontramos 24 en tu carpeta. Marcamos como descargados del 1 al 24. Faltan 2: el 25 y 26.",
  );
  expect(info({ ...done, nuevos: [3], enCarpeta: 5, faltan: [4] }, [4])).toBe(
    "Encontramos 1 en tu carpeta. Marcamos como descargado el 3. Falta 1: el 4.",
  );
  expect(info({ ...done, nuevos, enCarpeta: 24 })).toBe(
    "Encontramos 24 en tu carpeta. Marcamos como descargados del 1 al 24. Ya no falta ninguno.",
  );
});

test("si no hay nada nuevo no dice que la carpeta esté vacía cuando no lo está", () => {
  expect(info({ ...done, faltan: [1, 2] }, [1, 2])).toBe(
    "No encontramos ninguno en tu carpeta. Faltan 2: el 1 y 2.",
  );
  expect(info({ ...done, enCarpeta: 24, faltan: [25] }, [25])).toBe(
    "No encontramos ninguno nuevo en tu carpeta. Los 24 que hay ya estaban marcados. Falta 1: el 25.",
  );
  expect(info({ ...done, enCarpeta: 1, faltan: [2] }, [2])).toBe(
    "No encontramos ninguno nuevo en tu carpeta. El que hay ya estaba marcado. Falta 1: el 2.",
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
