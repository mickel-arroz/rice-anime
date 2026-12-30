import { expect, test } from "vitest";
import { type Fallida, noDescargas, type Terminada } from "../../shared/descargas.ts";
import { tableroRows } from "./tablero.ts";

const anime = (slug: string) => ({
  ...{ sitio: "jkanime" as const, slug },
  ...{ title: slug.toUpperCase(), startEpisodio: 1 },
});
const finishedAt = "2026-12-24T20:44:00.000Z";
const exitosa = (
  slug: string,
  number: number,
  problem: "missing" | "changed" | null = null,
): Terminada => ({
  ...{ ...anime(slug), number, last: null },
  exitosa: {
    path: `D:\\Anime\\${slug}\\${number}.mp4`,
    problem,
    alreadyOnDisk: false,
    origen: { sitio: "jkanime", videoServer: null },
    finishedAt,
    quitada: null,
  },
});
const failed: Fallida = {
  ...{ status: "failed", attempts: 4, finishedAt },
  fallo: { reason: "network", sitios: [], path: null, saved: null },
};
const sinExito = (slug: string, number: number, last: Terminada["last"]): Terminada => ({
  ...{ ...anime(slug), number, exitosa: null, last },
});
const enCola = (number: number) => ({ number, isAgain: false, isRequested: false, readyAt: null });
const deCola = (slug: string, ...numbers: number[]) => ({
  ...{ ...anime(slug), fichas: [{ sitio: "jkanime" as const, slug }] },
  episodios: numbers.map(enCola),
});
const nothing = { ...noDescargas, cola: [] };
const apartado = (slug: string, number: number) => ({
  ...{ ...anime(slug), number },
  cause: { name: "verification", sitio: "jkanime" } as const,
  enPrincipal: "no-episodio" as const,
});

test("primero el Anime que baja, después la cola, los que te esperan, los que no tienen Sitio y lo más reciente", () => {
  const rows = tableroRows({
    ...nothing,
    current: { ...anime("b"), number: 9, stage: { name: "verifying" } },
    cola: [deCola("a", 3, 4), deCola("b", 10)],
    apartados: [apartado("a", 5), apartado("e", 1), apartado("e", 2)],
    sinSitio: [{ ...anime("f"), number: 3 }],
    terminadas: [exitosa("d", 1), exitosa("b", 8), exitosa("c", 2)],
  });

  expect(rows.map(({ slug, summary }) => [slug, summary])).toEqual([
    ["b", "1 bajando, 1 en cola"],
    ["a", "2 en cola, 1 te espera"],
    ["e", "2 te esperan"],
    ["f", "1 sin sitio"],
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
  const cola = [{ ...deCola("a"), episodios: [{ ...enCola(1), isAgain: true }] }];
  const [row] = tableroRows({ ...nothing, cola, terminadas: [exitosa("a", 1)] });

  expect(row?.cells).toEqual([{ number: 1, state: "queued", readyAt: null }]);
});

test("cuenta las que fallaron y las canceladas, y ordena por lo último que pasó", () => {
  const rows = tableroRows({
    ...nothing,
    terminadas: [
      sinExito("c", 1, failed),
      exitosa("b", 1),
      sinExito("a", 3, { status: "cancelled", finishedAt }),
      exitosa("a", 4),
      sinExito("a", 1, failed),
      sinExito("c", 2, failed),
    ],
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
    terminadas: [...all.slice(2), exitosa("a", 1, "missing"), exitosa("a", 2, "changed")],
  });

  expect(row?.cells.map(({ number }) => number)).toEqual([1, 2, 5, 6, 7, 8, 9, 10, 11, 12]);
  expect(row?.summary).toBe("1 no está, 1 cambió");
});

test("un Anime con dos Fichas es una sola fila, la del Sitio principal", () => {
  const enAnimeAV1 = { sitio: "animeav1", slug: "a-en-av1" } as const;
  const rows = tableroRows({
    ...nothing,
    emparejados: [[enAnimeAV1, { sitio: "jkanime", slug: "a" }]],
    terminadas: [exitosa("a", 1), exitosa("b", 1), { ...exitosa("a", 2), ...enAnimeAV1 }],
  });

  expect(rows).toMatchObject([
    { ...enAnimeAV1, title: "A", cells: [{ number: 1 }, { number: 2 }] },
    { slug: "b", cells: [{ number: 1 }] },
  ]);
});
