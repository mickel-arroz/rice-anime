import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Orden } from "../shared/seguimientos.ts";
import type { OrdenDeVistos } from "../shared/vistos.ts";
import { createAjusteDeOrden } from "./orden.ts";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "orden-"));
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

const openBoth = (file = join(dir, "orden.json")) => createAjusteDeOrden(file);
/** El de "Estoy viendo". */
const open = (file?: string) => openBoth(file).seguimientos;

test("el orden empieza en Más reciente, y el que se elige se recuerda", () => {
  expect(open().get()).toBe("recent");
  open().set("za");
  expect(open().get()).toBe("za");
});

test("un orden que no existe no se guarda, y con el archivo dañado se vuelve al de siempre", () => {
  const orden = open();
  orden.set("az");
  // Llega de la ventana: el tipo no garantiza el valor.
  expect(() => orden.set("oldest" as Orden)).toThrow();
  expect(open().get()).toBe("az");

  writeFileSync(join(dir, "orden.json"), '{"seguimientos":"oldest"}');
  expect(open().get()).toBe("recent");
});

test("si no se puede guardar, vale hasta que se cierre la app", () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  // Su carpeta no existe.
  const orden = open(join(dir, "no-existe", "orden.json"));
  orden.set("az");
  expect(orden.get()).toBe("az");
  expect(error).toHaveBeenCalledOnce();
});

test("el de Vistos empieza en Últimos marcados y se recuerda, sin cambiar el de Estoy viendo", () => {
  // Lo guardó una versión sin Vistos.
  writeFileSync(join(dir, "orden.json"), '{"seguimientos":"za"}');
  expect(openBoth().vistos.get()).toBe("marked");
  openBoth().vistos.set("rated");
  expect(openBoth().vistos.get()).toBe("rated");
  expect(openBoth().seguimientos.get()).toBe("za");
  openBoth().seguimientos.set("az");
  expect(openBoth().vistos.get()).toBe("rated");
});

test("si uno de los dos no vale, el otro se conserva", () => {
  writeFileSync(join(dir, "orden.json"), '{"seguimientos":"za","vistos":"oldest"}');
  expect(openBoth().vistos.get()).toBe("marked");
  expect(openBoth().seguimientos.get()).toBe("za");
  expect(() => openBoth().vistos.set("za" as OrdenDeVistos)).toThrow();
});
