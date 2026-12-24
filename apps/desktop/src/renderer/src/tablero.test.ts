import { expect, test } from "vitest";
import type { DescargaExitosa, DescargaFallida } from "../../shared/descargas.ts";
import { tableroRows } from "./tablero.ts";

const anime = (slug: string) => ({ slug, title: slug.toUpperCase(), startEpisodio: 1 });
const exitosa = (slug: string, number: number): DescargaExitosa => ({
  ...anime(slug),
  number,
  problem: null,
  path: `D:\\Anime\\${slug}\\${number}.mp4`,
  alreadyOnDisk: false,
  finishedAt: "2026-12-24T20:44:00.000Z",
});

const at = (finishedAt: string) => ({ finishedAt });
const fallida = (slug: string, number: number): DescargaFallida => ({
  ...anime(slug),
  number,
  attempts: 4,
  fallo: { reason: "network", servidores: 5, path: null, saved: null },
  finishedAt: "2026-12-24T20:44:00.000Z",
});
const nothing = { current: null, cola: [], exitosas: [], fallidas: [], canceladas: [] };

test("primero el Anime que baja, después la cola y después lo más reciente", () => {
  const rows = tableroRows({
    ...nothing,
    current: { ...anime("b"), number: 9, stage: { name: "verifying" } },
    cola: [
      { ...anime("a"), episodios: [3, 4], again: [] },
      { ...anime("b"), episodios: [10], again: [] },
    ],
    exitosas: [exitosa("d", 1), exitosa("b", 8), exitosa("c", 2)],
  });

  expect(rows.map(({ slug, summary }) => [slug, summary])).toEqual([
    ["b", "1 bajando, 1 en cola"],
    ["a", "2 en cola"],
    ["d", "Al día"],
    ["c", "Al día"],
  ]);
  expect(rows[0]?.cells.map(({ number, state }) => [number, state])).toEqual([
    [8, "downloaded"],
    [9, "downloading"],
    [10, "queued"],
  ]);
});

test("una que vuelve a tocar sale una sola vez, en cola", () => {
  const cola = [{ ...anime("a"), episodios: [1], again: [1] }];
  const [row] = tableroRows({ ...nothing, cola, exitosas: [exitosa("a", 1)] });

  expect(row?.cells).toEqual([{ number: 1, state: "queued" }]);
});

test("cuenta las que fallaron y las canceladas, y ordena por lo último que pasó", () => {
  const cancelada = { ...anime("a"), number: 3, ...at("2026-12-24T20:50:00.000Z") };
  const rows = tableroRows({
    ...nothing,
    exitosas: [{ ...exitosa("b", 1), ...at("2026-12-24T20:55:00.000Z") }, exitosa("a", 4)],
    fallidas: [
      { ...fallida("a", 1), ...at("2026-12-24T20:40:00.000Z") },
      { ...fallida("c", 1), ...at("2026-12-24T21:00:00.000Z") },
      { ...fallida("c", 2), ...at("2026-12-24T20:00:00.000Z") },
    ],
    canceladas: [cancelada],
  });

  expect(rows.map(({ slug, summary }) => [slug, summary])).toEqual([
    ["c", "2 fallaron"],
    ["b", "Al día"],
    ["a", "1 falló, 1 cancelada"],
  ]);
  expect(rows[2]?.cells.map(({ number, state }) => [number, state])).toEqual([
    [1, "failed"],
    [3, "cancelled"],
    [4, "downloaded"],
  ]);
});

test("de lo descargado salen los 8 últimos; lo que falta o cambió, siempre", () => {
  const all = Array.from({ length: 12 }, (_, index) => exitosa("a", index + 1));
  const [row] = tableroRows({
    ...nothing,
    exitosas: [
      ...all.slice(2),
      { ...exitosa("a", 1), problem: "missing" },
      { ...exitosa("a", 2), problem: "changed" },
    ],
  });

  expect(row?.cells.map(({ number }) => number)).toEqual([1, 2, 5, 6, 7, 8, 9, 10, 11, 12]);
  expect(row?.summary).toBe("1 no está, 1 cambió");
});
