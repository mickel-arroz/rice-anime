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

test("cada una queda en la Ficha de la que bajó, aunque no se hubiera visto en ella; las del disco, en la que lo tenga", async () => {
  const pc = await open(await createTestApi());
  await pc.publish("jkanime/karin", [1, 2, 3, 4]);
  await pc.publish("animeav1/karin", [1, 2, 3]);
  expect(await pc.pair("jkanime/karin", "animeav1/karin")).toBe("paired");
  await pc.publish("jkanime/karin", [5, 6]);
  const enAnimeav1 = (number: number, reason: DescargaReport["reason"] = null) => ({
    ...{ ...report("karin", number, "completed"), sitio: "animeav1" as const, reason },
  });
  const reports = [
    enAnimeav1(5),
    enAnimeav1(6, "already-on-disk"),
    enAnimeav1(3, "already-on-disk"),
    report("karin", 2, "completed"),
    enAnimeav1(7),
  ];

  expect(await finishAll(pc, reports)).toEqual({ unknown: [4] });

  expect((await estado(pc)).map(({ sitio, number }) => `${sitio} ${number}`)).toEqual([
    ...["jkanime 2", "animeav1 3", "animeav1 5", "jkanime 6"],
  ]);
  const [animeav1] = await pc.fichas("jkanime/karin");
  expect(animeav1?.ficha?.episodios?.last).toBe(5);
});
