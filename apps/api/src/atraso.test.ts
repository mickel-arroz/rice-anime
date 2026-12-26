import type { AnimeAtrasado, FichasDeAnime } from "@rice-anime/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createTestApi } from "./testing.ts";
import { open, type TestApi, upTo, wait } from "./testing-fichas.ts";

// Solo la hora: la base y la API siguen funcionando de verdad.
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-24T10:00Z") }));
afterEach(() => void vi.useRealTimers());

const day = 24 * 60 * 60_000;

/** Un Usuario que sigue Karin en AnimeAV1, que lleva esos Episodios y espera el siguiente mañana. */
async function setUp({
  start = 1,
  numbers = upTo(8),
  api = undefined as TestApi | undefined,
} = {}) {
  api ??= await createTestApi();
  const pc = await open(api);
  /** Alguien leyó la Ficha de AnimeAV1, con la fecha prevista del siguiente. */
  const publish = (all: number[], expected?: { number: number; at: string } | null) =>
    pc.send("PUT", "/fichas/animeav1/karin", {
      ...{ title: "Karin", imageUrl: null, description: null, tipo: null, estado: null, expected },
      episodios: all.map((number) => ({ number })),
      listed: { count: all.length, last: all.at(-1) },
    });
  const at = new Date(Date.now() + day).toISOString();
  await publish(numbers, { number: (numbers.at(-1) ?? 0) + 1, at });
  await pc.follow("animeav1/karin", start);
  return {
    ...{ api, pc, at, publish },
    /** Los pregunta quien tiene el candado, como la Revisión. */
    atrasados: async () => {
      await pc.send("POST", "/revision/lock");
      const atrasados = await pc.read<AnimeAtrasado[]>("/revision/atrasados");
      await pc.send("POST", "/revision/end", { result: "cancelled" });
      return atrasados;
    },
    atraso: async () => (await pc.read<FichasDeAnime>("/fichas/animeav1/karin/anime")).atraso,
  };
}

test("va atrasado cuando pasan 2 días de la fecha prevista y AnimeAV1 no lo tiene", async () => {
  const { at, atrasados, atraso, publish } = await setUp();
  wait(3 * day - 1000);
  expect(await atrasados()).toEqual([]);
  expect(await atraso()).toBeUndefined();

  wait(1000);
  expect(await atrasados()).toEqual([
    { sitio: "animeav1", slug: "karin", title: "Karin", respaldos: [], needsSearch: true },
  ]);
  expect(await atraso()).toEqual({ number: 9, expectedAt: at });

  await publish(upTo(9));
  expect(await atrasados()).toEqual([]);
  expect(await atraso()).toBeUndefined();
});

test("un Anime terminado, en pausa o sin fecha prevista no va atrasado", async () => {
  const { atrasados, atraso, publish } = await setUp();
  await publish(upTo(8), null);
  wait(4 * day);
  expect(await atrasados()).toEqual([]);
  expect(await atraso()).toBeUndefined();
});

test("no se busca lo que nadie espera: ni antes de su Episodio de inicio, ni sin seguirlo", async () => {
  const { pc, atrasados, atraso } = await setUp();
  // El inicio lo pone la otra Ficha, que va por delante.
  await pc.publish("jkanime/karin", upTo(10));
  await pc.pair("animeav1/karin", "jkanime/karin");
  await pc.follow("animeav1/karin", 10);
  wait(4 * day);
  expect(await atrasados()).toEqual([]);

  await pc.follow("animeav1/karin", 9);
  expect(await atrasados()).toHaveLength(1);
  await pc.unfollow("animeav1/karin");
  expect(await atrasados()).toEqual([]);
  expect(await atraso()).toBeUndefined();
});

test("con Ficha de jkanime dice cuál leer, y sigue atrasado aunque jkanime ya lo tenga", async () => {
  const { pc, atrasados } = await setUp();
  await pc.publish("jkanime/karin", upTo(8));
  await pc.pair("animeav1/karin", "jkanime/karin");
  wait(3 * day);
  const respaldo = { sitio: "jkanime", slug: "karin", listed: { count: 8, last: 8 } };
  expect(await atrasados()).toMatchObject([{ respaldos: [respaldo], needsSearch: false }]);

  // Los siguientes de jkanime también hacen falta mientras AnimeAV1 no se ponga al día.
  await pc.publish("jkanime/karin", upTo(9));
  expect(await atrasados()).toHaveLength(1);
  expect((await pc.cola()).join()).toContain("jkanime/karin 9");
});

test("lo que ya se buscó sin encontrarlo no se busca otra vez, ni lo que decidió el Usuario", async () => {
  const { api, pc, atrasados } = await setUp();
  wait(3 * day);
  await pc.send("PUT", "/emparejamientos/animeav1/karin/jkanime", { found: "unclear" });
  expect(await atrasados()).toMatchObject([{ respaldos: [], needsSearch: false }]);

  const otro = await setUp({ api });
  await otro.publish(upTo(8), { number: 9, at: new Date(Date.now() - 3 * day).toISOString() });
  await pc.publish("jkanime/karin-tv", upTo(8));
  expect(await pc.choose("animeav1/karin", "jkanime/karin-tv")).toBe(200);
  // Es la misma Ficha de AnimeAV1 para los dos: una sola vez, y sin decir de quién es cada cosa.
  expect(await atrasados()).toMatchObject([
    { respaldos: [{ sitio: "jkanime", slug: "karin-tv" }], needsSearch: false },
  ]);
  expect(JSON.stringify(await atrasados())).not.toContain(pc.email);
});

test("solo los ve quien tiene el candado: dicen qué Animes sigue alguien", async () => {
  const { api, pc } = await setUp();
  wait(3 * day);
  const otro = await open(api);
  await pc.send("POST", "/revision/lock");

  expect((await otro.send("GET", "/revision/atrasados")).status).toBe(409);
  expect((await pc.send("GET", "/revision/atrasados")).status).toBe(200);
});

test("lo que se buscó sin encontrarlo se busca otra vez a los 7 días", async () => {
  const { pc, atrasados } = await setUp();
  wait(3 * day);
  await pc.send("PUT", "/emparejamientos/animeav1/karin/jkanime", { found: "none" });
  wait(7 * day - 1);
  expect(await atrasados()).toMatchObject([{ needsSearch: false }]);
  wait(1);
  expect(await atrasados()).toMatchObject([{ needsSearch: true }]);
});

test("un Anime que solo está en jkanime no va atrasado: no hay otro Sitio en el que buscarlo", async () => {
  const { pc, atrasados } = await setUp();
  await pc.publish("jkanime/bleach", upTo(3), "Bleach");
  await pc.follow("jkanime/bleach");
  wait(4 * day);
  expect((await atrasados()).map(({ slug }) => slug)).toEqual(["karin"]);
});

test("un número que se saltó va atrasado 2 días después de salir el siguiente", async () => {
  const { pc, atrasados, atraso, publish } = await setUp({ numbers: upTo(6) });
  const at = new Date(Date.now() + 30 * day).toISOString();
  await publish([...upTo(6), 8], { number: 9, at });
  wait(2 * day - 1000);
  expect(await atrasados()).toEqual([]);
  wait(1000);
  expect(await atrasados()).toHaveLength(1);
  expect(await atraso()).toEqual({ number: 7, expectedAt: null });

  // Con el de jkanime ya no falta, y baja de ahí.
  await pc.publish("jkanime/karin", upTo(8));
  await pc.pair("animeav1/karin", "jkanime/karin");
  expect(await atrasados()).toEqual([]);
  expect((await pc.cola()).join()).toContain("jkanime/karin 7");
});

test("no cuentan los huecos anteriores al inicio, ni un especial, ni los de un Anime terminado", async () => {
  const { pc, atrasados, publish } = await setUp({ start: 5, numbers: [1, 2, 4, 5, 6, 6.5] });
  const at = new Date(Date.now() + 30 * day).toISOString();
  await publish([1, 2, 4, 5, 6, 6.5], { number: 7, at });
  wait(3 * day);
  expect(await atrasados()).toEqual([]);

  await pc.follow("animeav1/karin", 3);
  expect(await atrasados()).toHaveLength(1);
  await publish([1, 2, 4, 5, 6, 6.5], null);
  expect(await atrasados()).toEqual([]);
});

test("que la lista no empiece en el 1 no es un hueco", async () => {
  const { atrasados, publish } = await setUp({ numbers: [13, 14] });
  await publish([13, 14], { number: 15, at: new Date(Date.now() + 30 * day).toISOString() });
  wait(3 * day);
  expect(await atrasados()).toEqual([]);
});
