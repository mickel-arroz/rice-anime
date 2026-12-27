import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { type AjusteDePetalos, petalosOriginales } from "../shared/petalos.ts";
import { createAjusteDePetalos } from "./petalos.ts";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "petalos-"));
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

const open = (file = join(dir, "petalos.json")) => createAjusteDePetalos(file);
const azules: AjusteDePetalos = {
  ...{ isEnabled: true, size: 180, count: 40, speed: 150, transparency: 20, color: "#6f9be8" },
};

test("empiezan como los originales, y lo que se elige se recuerda", () => {
  expect(open().get()).toEqual(petalosOriginales);
  open().set(azules);
  expect(open().get()).toEqual(azules);
});

test.each([
  { size: 5000 },
  { count: 0 },
  { speed: 0 },
  { transparency: 100 },
  { color: "url(http://otro.example)" },
])("lo que no se puede elegir no se guarda: %o", (wrong) => {
  const petalos = open();
  petalos.set(azules);
  // Llega de la ventana: el tipo no garantiza el valor.
  expect(() => petalos.set({ ...azules, ...wrong })).toThrow();
  expect(open().get()).toEqual(azules);

  writeFileSync(join(dir, "petalos.json"), JSON.stringify({ ...azules, ...wrong }));
  expect(open().get()).toEqual(petalosOriginales);
});

test("si no se puede guardar, vale hasta que se cierre la app", () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  // Su carpeta no existe.
  const petalos = open(join(dir, "no-existe", "petalos.json"));
  petalos.set(azules);
  expect(petalos.get()).toEqual(azules);
  expect(error).toHaveBeenCalledOnce();
});
