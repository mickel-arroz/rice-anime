import type { AnimeEnCola } from "@rice-anime/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createTestApi } from "./testing.ts";
import { open, type Pc, upTo, wait } from "./testing-fichas.ts";

/* Lo que acaba de publicarse espera media hora: su Sitio puede no tener todavía todos los reproductores. */

const minute = 60_000;

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-24T10:00Z") }));
afterEach(() => void vi.useRealTimers());

const inMinutes = (minutes: number) => new Date(Date.now() + minutes * minute).toISOString();
/** Desde cuándo se puede bajar cada Episodio de la cola: `[número, hora]`. */
const readyTimes = async (pc: Pc) =>
  (await pc.read<AnimeEnCola[]>("/descargas")).flatMap(({ episodios }) =>
    episodios.map(({ number, readyAt }) => [number, readyAt]),
  );
/** Alguien leyó una Ficha con esos Episodios; de cada uno se puede decir cuándo salió. */
const upload = (pc: Pc, ficha: string, episodios: { number: number; publishedAt?: string }[]) =>
  pc.send("PUT", `/fichas/${ficha}`, {
    ...{ title: "Karin", imageUrl: null, description: null, tipo: null, estado: null, episodios },
    listed: { count: episodios.at(-1)?.number ?? 0, last: episodios.at(-1)?.number ?? null },
  });

test("sin hora de su Sitio, el que aparece espera media hora desde que se vio", async () => {
  const pc = await open(await createTestApi());
  await pc.publish("jkanime/karin", upTo(2));
  await pc.follow("jkanime/karin");
  // La primera vez que se lee una lista no se sabe de cuándo es, y no se espera por nada.
  expect(await readyTimes(pc)).toEqual([
    [1, null],
    [2, null],
  ]);

  wait();
  await pc.publish("jkanime/karin", upTo(3));
  const readyAt = inMinutes(30);
  expect((await readyTimes(pc)).at(-1)).toEqual([3, readyAt]);
  // Volver a leerlo no alarga la espera.
  wait(20 * minute);
  await pc.publish("jkanime/karin", upTo(3));
  expect((await readyTimes(pc)).at(-1)).toEqual([3, readyAt]);
  wait(10 * minute);
  expect((await readyTimes(pc)).at(-1)).toEqual([3, null]);
});

test("con la hora de su Sitio cuenta desde ella, aunque sea la primera lectura", async () => {
  const pc = await open(await createTestApi());
  await upload(pc, "animeav1/karin", [
    { number: 1 },
    { number: 2, publishedAt: inMinutes(-45) },
    { number: 3, publishedAt: inMinutes(-10) },
    // Un reloj adelantado no la alarga.
    { number: 4, publishedAt: inMinutes(600) },
  ]);
  await pc.follow("animeav1/karin");
  expect(await readyTimes(pc)).toEqual([
    [1, null],
    [2, null],
    [3, inMinutes(20)],
    [4, inMinutes(30)],
  ]);
});

test("si otra Ficha del Anime ya lo tenía, no espera", async () => {
  const pc = await open(await createTestApi());
  await pc.publish("jkanime/karin", upTo(3));
  await pc.publish("animeav1/karin", upTo(2));
  await pc.follow("jkanime/karin");
  await pc.pair("jkanime/karin", "animeav1/karin");
  wait();
  await pc.publish("animeav1/karin", upTo(3));
  expect((await readyTimes(pc)).at(-1)).toEqual([3, null]);
});

test("lo que se pide a mano no espera", async () => {
  const pc = await open(await createTestApi());
  await upload(pc, "animeav1/karin", [{ number: 1, publishedAt: inMinutes(-1) }]);
  await pc.follow("animeav1/karin");
  expect(await readyTimes(pc)).toEqual([[1, inMinutes(29)]]);
  expect(await pc.ask("animeav1/karin", 1, "download")).toBe(204);
  expect(await readyTimes(pc)).toEqual([[1, null]]);
});

test("el que se guardó sin saber de cuándo era espera si los Últimos agregados lo dicen", async () => {
  const pc = await open(await createTestApi());
  for (const slug of ["karin", "toriko"]) {
    await pc.publish(`animeav1/${slug}`, [1]);
    await pc.follow(`animeav1/${slug}`);
  }
  expect(await readyTimes(pc)).toEqual([
    [1, null],
    [1, null],
  ]);

  const ultimo = { sitio: "animeav1", title: "Karin", imageUrl: null, number: 1 };
  await pc.send("POST", "/revision/lock");
  const ultimos = [
    { ...ultimo, slug: "karin", publishedAt: inMinutes(-10) },
    // Su Sitio no lo dice: puede estar en la lista desde hace horas.
    { ...ultimo, slug: "toriko" },
  ];
  const subida = { ultimos, nuevos: [] };
  expect((await pc.send("PUT", "/revision/inicio", subida)).status).toBe(204);
  expect(await readyTimes(pc)).toEqual([
    [1, inMinutes(20)],
    [1, null],
  ]);
});

test("el que se conoce por los Últimos agregados también espera", async () => {
  const pc = await open(await createTestApi());
  const ultimo = { sitio: "animeav1", title: "Karin", imageUrl: null, number: 5 };
  expect((await pc.send("POST", "/revision/lock")).status).toBe(200);
  await pc.send("PUT", "/revision/inicio", {
    ultimos: [
      { ...ultimo, slug: "karin", publishedAt: inMinutes(-10) },
      { ...ultimo, slug: "toriko" },
    ],
    nuevos: [],
  });
  await pc.follow("animeav1/karin", 5);
  await pc.follow("animeav1/toriko", 5);
  expect(await readyTimes(pc)).toEqual([
    [5, inMinutes(20)],
    [5, inMinutes(30)],
  ]);
});
