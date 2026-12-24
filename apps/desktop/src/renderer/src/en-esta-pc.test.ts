import { expect, test } from "vitest";
import type { DescargaExitosa, DescargaFallida } from "../../shared/descargas.ts";
import {
  type EnEstaPcState,
  enEstaPc,
  fallidasAtendidas,
  firstOf,
  sinDescargaInfo,
  tallyText,
} from "./en-esta-pc.ts";

const karin = { slug: "karin", title: "Karin", startEpisodio: 1 };
const exitosa = (number: number, more: Partial<DescargaExitosa> = {}): DescargaExitosa => ({
  ...karin,
  number,
  path: `D:\\Anime\\Karin\\${number}.mp4`,
  problem: null,
  alreadyOnDisk: false,
  finishedAt: "2026-12-24T20:00:00.000Z",
  ...more,
});
const fallida = (number: number, finishedAt: string): DescargaFallida => ({
  ...karin,
  number,
  attempts: 4,
  fallo: { reason: "network", servidores: 5, path: null, saved: null },
  finishedAt,
});
const nothing = { current: null, cola: [], exitosas: [], fallidas: [], canceladas: [] };
const earlier = "2026-12-24T19:00:00.000Z";
const later = "2026-12-24T21:00:00.000Z";

test("de cada Episodio manda lo pendiente; después, el archivo que está bien, y si no, lo último", () => {
  const found = enEstaPc("karin", {
    ...nothing,
    current: { ...karin, number: 1, stage: { name: "verifying" } },
    cola: [{ ...karin, episodios: [2], again: [2] }],
    exitosas: [
      exitosa(1),
      exitosa(2),
      exitosa(3),
      exitosa(4, { problem: "missing" }),
      exitosa(5, { problem: "changed" }),
      exitosa(6),
      exitosa(8, { problem: "missing" }),
      { ...exitosa(9), slug: "bleach" },
    ],
    fallidas: [fallida(3, later), fallida(8, later), fallida(6, earlier)],
    canceladas: [{ ...karin, number: 7, finishedAt: later }],
  });
  const states = [...found.values()].map(({ number, state }) => [number, state]);

  expect(states.sort()).toEqual([
    [1, "downloading"],
    [2, "queued"],
    [3, "downloaded"],
    [4, "missing"],
    [5, "changed"],
    [6, "downloaded"],
    [7, "cancelled"],
    [8, "failed"],
  ]);
  expect(found.get(3)?.fallida).toMatchObject({ finishedAt: later });
  expect(found.get(6)?.fallida).toBeUndefined();
});

test("de una exitosa que viene dos veces manda la primera, que es la más al día", () => {
  const exitosas = [exitosa(1, { problem: "missing" }), exitosa(1)];

  expect(enEstaPc("karin", { ...nothing, exitosas }).get(1)?.state).toBe("missing");
});

test("las fallidas de un Anime que ya no sigue no cuentan, salvo las que pidió sin seguirlo", () => {
  const followed = fallida(1, later);
  const unfollowed = { ...fallida(2, later), slug: "bleach" };
  const asked = { ...fallida(3, later), slug: "naruto", startEpisodio: null };
  const fallidas = [followed, unfollowed, asked];

  expect(fallidasAtendidas(fallidas, [{ slug: "karin" }])).toEqual([followed, asked]);
  // Todavía no se sabe qué sigue.
  expect(fallidasAtendidas(fallidas, null)).toEqual(fallidas);
});

const all = (...states: EnEstaPcState[]) => states.map((state, number) => ({ number, state }));

test("cuenta lo que hay en esta PC", () => {
  expect(tallyText(all("downloaded", "downloaded", "queued", "failed", "missing"))).toBe(
    "2 descargados, 1 en cola, 1 falló",
  );
  expect(tallyText(all("downloaded"))).toBe("1 descargado");
  expect(tallyText(all("missing"))).toBe("");
});

test("se abre en lo que más atención pide", () => {
  const order: EnEstaPcState[] = ["failed", "missing"];
  expect(firstOf(all("downloaded", "missing", "failed"), order)?.number).toBe(2);
  expect(firstOf(all("downloaded"), order)).toBeUndefined();
});

test.each([
  [6.5, {}, "Los especiales no se descargan solos."],
  [6, { start: undefined }, "No sigues este Anime."],
  [6, {}, "Es anterior al 9, tu Episodio de inicio."],
  [9, {}, "Salió antes de que esta PC empezara a descargar."],
  [9, { isDownloading: false }, "Esta PC no descarga episodios."],
  [9, { isColaKnown: false }, "No pudimos comprobar qué le toca a esta PC."],
])("dice por qué no baja el %d con %o", (number, more, text) => {
  const context = { start: 9, isDownloading: true, isColaKnown: true, ...more };
  expect(sinDescargaInfo(number, context).text).toBe(text);
});
