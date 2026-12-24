import { mkdir, mkdtemp, readFile, rm, rmdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { computerName, createDispositivoId, osName } from "./dispositivo.ts";

let dir: string;
let file: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "rice-anime-dispositivo-"));
  file = join(dir, "dispositivo.json");
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const uuid = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/;

test("genera el id una vez y lo conserva entre aperturas de la app", async () => {
  const firstRun = createDispositivoId(file);
  // Varias peticiones a la vez en la primera apertura.
  const [id, again] = await Promise.all([firstRun.id(), firstRun.id()]);

  expect(id).toMatch(uuid);
  expect(again).toBe(id);
  expect(await createDispositivoId(file).id()).toBe(id);
});

test("dos instalaciones tienen ids distintos", async () => {
  const other = createDispositivoId(join(dir, "otra.json"));

  expect(await createDispositivoId(file).id()).not.toBe(await other.id());
});

test.each(["", "{", "null", '{"id":"no-es-un-id"}'])(
  "si el archivo está dañado (%j) genera un id nuevo y lo conserva",
  async (content) => {
    await writeFile(file, content);

    const id = await createDispositivoId(file).id();

    expect(id).toMatch(uuid);
    expect(await createDispositivoId(file).id()).toBe(id);
  },
);

test("si no se puede leer el archivo falla, en vez de cambiar de id, y luego se recupera", async () => {
  // Una carpeta en su lugar: leerla falla, pero no porque falte.
  await mkdir(file);
  const { id: load } = createDispositivoId(file);
  await expect(load()).rejects.toThrow();

  await rmdir(file);
  const id = await load();
  expect(await readFile(file, "utf8")).toContain(id);
});

test("al desvincularse cambia el id una sola vez, y conserva el nuevo", async () => {
  const dispositivo = createDispositivoId(file);
  const unlinked = await dispositivo.id();

  dispositivo.discard(unlinked);
  const next = await dispositivo.id();
  // Otra respuesta a una petición de antes.
  dispositivo.discard(unlinked);

  expect(next).toMatch(uuid);
  expect(next).not.toBe(unlinked);
  expect(await dispositivo.id()).toBe(next);
  expect(await createDispositivoId(file).id()).toBe(next);
});

test("si no puede guardar el id nuevo, lo usa mientras la app siga abierta", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const dispositivo = createDispositivoId(file);
  const unlinked = await dispositivo.id();
  await rm(file);
  await mkdir(file);

  dispositivo.discard(unlinked);

  expect(await dispositivo.id()).not.toBe(unlinked);
  expect(error).toHaveBeenCalledOnce();
  error.mockRestore();
});

test.each([
  ["win32", "10.0.26300", "Windows 11"],
  ["win32", "10.0.22000", "Windows 11"],
  ["win32", "10.0.19045", "Windows 10"],
  ["darwin", "15.6.1", "macOS 15.6.1"],
  ["linux", "6.8.0-45-generic", "Linux"],
] as const)("en %s %s el sistema se muestra como %s", (platform, version, expected) => {
  expect(osName(platform, version)).toBe(expected);
});

test.each([
  ["PC-DE-ANA", "PC-DE-ANA"],
  ["MacBook-de-Ana.local", "MacBook-de-Ana"],
  ["", "Computadora sin nombre"],
])("la computadora %j se llama %s", (hostname, expected) => {
  expect(computerName(hostname)).toBe(expected);
});
