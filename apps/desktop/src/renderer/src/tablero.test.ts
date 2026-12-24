import { expect, test } from "vitest";
import type { DescargaExitosa } from "../../shared/descargas.ts";
import { tableroRows } from "./tablero.ts";

const anime = (slug: string) => ({ slug, title: slug.toUpperCase(), startEpisodio: 1 });
const exitosa = (slug: string, number: number): DescargaExitosa => ({
  ...anime(slug),
  number,
  path: `D:\\Anime\\${slug}\\${number}.mp4`,
  alreadyOnDisk: false,
  finishedAt: "2026-12-24T20:44:00.000Z",
});

test("primero el Anime que baja, después la cola y después lo más reciente", () => {
  const rows = tableroRows({
    current: { ...anime("b"), number: 9, stage: { name: "verifying" } },
    cola: [
      { ...anime("a"), episodios: [3, 4] },
      { ...anime("b"), episodios: [10] },
    ],
    recent: [exitosa("d", 1), exitosa("b", 8), exitosa("c", 2)],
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
  const cola = [{ ...anime("a"), episodios: [1] }];
  const [row] = tableroRows({ current: null, cola, recent: [exitosa("a", 1)] });

  expect(row?.cells).toEqual([{ number: 1, state: "queued" }]);
});
