import { mkdir, mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dayMs, minuteMs, registroLocalMaxBytes } from "@rice-anime/shared";
import type { ProcessMetric } from "electron";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { z } from "zod";
import { ApiError } from "./api-client.ts";
import { createRegistroLocal } from "./registro-local.ts";

const start = new Date("2026-12-29T10:00:00.000Z");
const current = "registro-local.jsonl";
const older = "registro-local.anterior.jsonl";
let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "rice-anime-registro-local-"));
  // El disco es de verdad: solo se simulan el reloj y la espera de cada minuto.
  vi.useFakeTimers({ now: start, toFake: ["Date", "setInterval", "clearInterval"] });
});
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await rm(folder, { recursive: true, force: true });
});

/** Un proceso como los da Electron, con lo que no se debe anotar. */
const metric = (type: ProcessMetric["type"], cpu: number, memory: number): ProcessMetric => ({
  type,
  pid: 987654,
  creationTime: 1_700_000_000_000,
  name: "Frieren en C:\\Users\\Ana",
  serviceName: "https://animeav1.com/media/frieren",
  cpu: { percentCPUUsage: cpu, idleWakeupsPerSecond: 0 },
  memory: { workingSetSize: memory, peakWorkingSetSize: memory },
});

function open(options: Partial<Parameters<typeof createRegistroLocal>[0]> = {}) {
  return createRegistroLocal({
    folder,
    version: "1.2.0",
    cores: 8,
    getMetrics: () => [metric("Browser", 1.25, 204_800), metric("GPU", 50, 1_677_722)],
    hasInternet: async () => true,
    ...options,
  });
}

const readText = (name = current) => readFile(join(folder, name), "utf8");
const readLines = async (name?: string) =>
  (await readText(name))
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line));

test("cada minuto anota la hora, la versión, y la CPU y la memoria de cada proceso", async () => {
  const registro = open();
  registro.start();

  vi.advanceTimersByTime(2 * minuteMs);
  await registro.stop();

  // La CPU, en % de un núcleo: Electron la da en % de toda la computadora. La memoria, en MB.
  const procesos = [
    { tipo: "Browser", cpu: 10, memoria: 200 },
    { tipo: "GPU", cpu: 400, memoria: 1638 },
  ];
  expect(await readLines()).toEqual([
    { hora: "2026-12-29T10:01:00.000Z", version: "1.2.0", procesos },
    { hora: "2026-12-29T10:02:00.000Z", version: "1.2.0", procesos },
  ]);
});

test("al cerrar la app deja de anotar", async () => {
  const registro = open();
  registro.start();
  await registro.stop();

  vi.advanceTimersByTime(5 * minuteMs);
  await registro.stop();

  expect(await readdir(folder)).toEqual([]);
});

const timeout = () => new DOMException("https://api.test tardó", "TimeoutError");
const wrongShape = () => z.object({ id: z.string() }).safeParse({ id: 1 }).error;

describe("los cortes de conexión", () => {
  test.each([
    ["sin internet", "sin internet", new TypeError("fetch failed"), false],
    ["con internet, pero sin llegar a la API", "error de la API", new TypeError("fetch"), true],
    ["la API tarda demasiado", "tiempo agotado", timeout(), true],
    ["la API responde un error", "error de la API", new ApiError(500), true],
    ["la API responde otra cosa", "error de la API", wrongShape(), true],
    ["la API no responde JSON", "error de la API", new SyntaxError("Unexpected <"), true],
  ])("anota cuándo empieza y termina: %s", async (_case, clase, error, isOnline) => {
    const registro = open({ hasInternet: async () => isOnline });

    registro.cortes.began(error);
    vi.setSystemTime(start.getTime() + 90_000);
    registro.cortes.ended();
    await registro.stop();

    expect(await readLines()).toEqual([
      { hora: "2026-12-29T10:00:00.000Z", version: "1.2.0", corte: "empieza", clase },
      { hora: "2026-12-29T10:01:30.000Z", version: "1.2.0", corte: "termina" },
    ]);
  });

  test("un fallo de esta PC no se hace pasar por uno de la API", async () => {
    const registro = open();
    registro.cortes.began(Object.assign(new Error("EPERM"), { code: "EPERM" }));
    registro.cortes.ended();
    await registro.stop();

    const [first] = await readLines();
    expect(first).toEqual({ hora: start.toISOString(), version: "1.2.0", corte: "empieza" });
  });

  test("cerrar la app termina el corte, y no espera a saber si hay internet", async () => {
    const registro = open({ hasInternet: () => new Promise(() => {}) });
    registro.cortes.began(new TypeError("fetch failed"));

    await registro.stop();

    expect(await readLines()).toEqual([
      { hora: start.toISOString(), version: "1.2.0", corte: "empieza" },
      { hora: start.toISOString(), version: "1.2.0", corte: "termina" },
    ]);
  });
});

test("no lleva nombres, rutas, direcciones, identificadores ni el texto de los errores", async () => {
  const registro = open();
  registro.start();
  const secret = "Frieren de ana@example.com en C:\\Users\\Ana, https://api.test/me u1";
  registro.cortes.began(new TypeError(secret, { cause: new Error(secret) }));
  registro.cortes.ended();
  registro.cortes.began(Object.assign(new Error(secret), { code: "EPERM", path: secret }));
  vi.advanceTimersByTime(minuteMs);
  await registro.stop();

  // Lo que queda al quitar lo único que se puede anotar.
  const allowed = z.union([
    z.strictObject({
      hora: z.iso.datetime(),
      version: z.literal("1.2.0"),
      procesos: z.array(
        z.strictObject({
          tipo: z.enum(["Browser", "GPU"]),
          cpu: z.number(),
          memoria: z.number(),
        }),
      ),
    }),
    z.strictObject({
      hora: z.iso.datetime(),
      version: z.literal("1.2.0"),
      corte: z.enum(["empieza", "termina"]),
      clase: z.enum(["sin internet", "tiempo agotado", "error de la API"]).optional(),
    }),
  ]);
  const lines = await readLines();
  expect(lines).toHaveLength(5);
  for (const line of lines) expect(() => allowed.parse(line)).not.toThrow();
  expect(await readText()).not.toMatch(/frieren|ana|users|http|@|987654|EPERM/i);
});

describe("el tamaño", () => {
  test("al llegar a su máximo borra lo más viejo y conserva lo último", async () => {
    const maxBytes = 2_000;
    const registro = open({ maxBytes });
    registro.start();
    vi.advanceTimersByTime(100 * minuteMs);
    await registro.stop();

    const sizes = await Promise.all(
      [current, older].map(async (name) => (await stat(join(folder, name))).size),
    );
    expect((sizes[0] ?? 0) + (sizes[1] ?? 0)).toBeLessThanOrEqual(maxBytes);
    expect((await readdir(folder)).sort()).toEqual([older, current].sort());
    const minutes = [...(await readLines(older)), ...(await readLines())].map(
      ({ hora }) => (Date.parse(hora) - start.getTime()) / minuteMs,
    );
    // Seguidos y hasta el último, y al menos la mitad del máximo.
    expect(minutes).toEqual(minutes.map((_minute, index) => 101 - minutes.length + index));
    expect((sizes[0] ?? 0) + (sizes[1] ?? 0)).toBeGreaterThan(maxBytes / 2);
  });

  test("cubre al menos los últimos cuatro días, también con muchas ventanas", async () => {
    const registro = open({
      getMetrics: () => Array.from({ length: 12 }, () => metric("Utility", 12.34, 1_234_567)),
    });
    registro.start();
    vi.advanceTimersByTime(minuteMs);
    await registro.stop();

    const { size } = await stat(join(folder, current));
    // Recién borrado lo más viejo, queda la mitad.
    expect(registroLocalMaxBytes / 2 / size).toBeGreaterThan((4 * dayMs) / minuteMs);
  });
});

test("si no se puede escribir, lo intenta una vez por minuto y sigue cuando se pueda", async () => {
  const failed = vi.spyOn(console, "error").mockImplementation(() => {});
  // Una carpeta con el nombre del archivo.
  await mkdir(join(folder, current));
  const getMetrics = vi.fn(() => [metric("Browser", 1, 1024)]);
  const registro = open({ getMetrics });
  registro.start();
  getMetrics.mockClear();

  vi.advanceTimersByTime(3 * minuteMs);
  await expect.poll(() => failed.mock.calls.length).toBe(1);
  expect(getMetrics).toHaveBeenCalledTimes(3);
  await rm(join(folder, current), { recursive: true });
  vi.advanceTimersByTime(minuteMs);
  await registro.stop();

  expect((await readLines()).at(-1).hora).toBe("2026-12-29T10:04:00.000Z");
  // Lo dice una vez, no cada minuto.
  expect(failed).toHaveBeenCalledTimes(1);
});
