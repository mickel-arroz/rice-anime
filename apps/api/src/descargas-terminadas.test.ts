import type {
  AnimeEnDispositivo,
  DescargaRegistrada,
  DescargaReport,
  DescargaResult,
} from "@rice-anime/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { descarga } from "./db/schema.ts";
import { createTestApi } from "./testing.ts";
import { open, type Pc, wait } from "./testing-fichas.ts";

/* Las que terminaron y un Dispositivo cuenta juntas, en una sola petición. */

// Solo la hora: la base y la API siguen funcionando de verdad.
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-23T10:00Z") }));
afterEach(() => void vi.useRealTimers());

const report = (slug: string, number: number, result: DescargaResult): DescargaReport => ({
  ...{ sitio: "jkanime", slug, number, result, reason: null, videoServer: "Mp4upload" },
  ...{ attempts: 1, sizeBytes: 1000, startedAt: new Date().toISOString() },
});
const send = (pc: Pc, reports: unknown[]) => pc.send("POST", "/descargas/terminadas", reports);
async function finishAll(pc: Pc, reports: DescargaReport[]) {
  const response = await send(pc, reports);
  expect(response.status).toBe(200);
  return response.json();
}
/** Cómo terminó la última Descarga de cada Episodio de un Anime en este Dispositivo. */
const estado = (pc: Pc) => pc.read<DescargaRegistrada[]>("/descargas/jkanime/karin");

test("registra varias de una vez, en su orden y una sola vez aunque lleguen dos", async () => {
  const api = await createTestApi();
  const pc = await open(api);
  await pc.publish("jkanime/karin", [0, 1, 2, 2.5, 3]);
  await pc.follow("jkanime/karin");
  await pc.finish("jkanime/karin", 2, "cancelled");
  wait();
  const onDisk = { reason: "already-on-disk", videoServer: null } as const;
  const reports = [
    ...[0, 1, 2.5].map((number) => ({ ...report("karin", number, "completed"), ...onDisk })),
    { ...report("karin", 2, "failed"), startedAt: "2026-12-23T08:00:00.000Z" },
    { ...report("karin", 2, "completed"), ...onDisk },
  ];

  expect(await finishAll(pc, reports)).toEqual({ unknown: [] });
  wait();
  expect(await finishAll(pc, reports)).toEqual({ unknown: [] });

  expect(await pc.cola()).toEqual(["jkanime/karin 3"]);
  expect(await api.db.select().from(descarga)).toHaveLength(6);
  expect(await estado(pc)).toMatchObject([
    { number: 0, result: "completed", reason: "already-on-disk", sizeBytes: 1000 },
    { number: 1, result: "completed" },
    { number: 2, result: "completed" },
    { number: 2.5, result: "completed" },
  ]);
  const path = "/descargas/jkanime/karin/dispositivos";
  expect(await pc.read<AnimeEnDispositivo[]>(path)).toMatchObject([
    { dispositivoId: pc.id, episodios: [0, 1, 2, 2.5].map((number) => ({ number })) },
  ]);
});

test("de varias, dice cuáles no están en el Catálogo y registra las demás", async () => {
  const pc = await open(await createTestApi());
  await pc.publish("jkanime/karin", [1, 2]);
  const reports = [
    report("karin", 9, "completed"),
    report("karin", 1, "completed"),
    report("bleach", 1, "completed"),
    report("karin", 2, "completed"),
  ];

  expect(await finishAll(pc, reports)).toEqual({ unknown: [0, 2] });
  expect(await estado(pc)).toMatchObject([{ number: 1 }, { number: 2 }]);

  const [valid] = reports;
  for (const body of [[], [valid, { ...valid, sizeBytes: -1 }], Array(201).fill(valid)])
    expect((await send(pc, body)).status).toBe(400);
});
