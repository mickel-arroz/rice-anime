import type { AnimeEnCola } from "@rice-anime/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { solicitud } from "./db/schema.ts";
import { createTestApi } from "./testing.ts";
import { open, type Pc, upTo, wait } from "./testing-fichas.ts";

// Solo la hora: la base y la API siguen funcionando de verdad.
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-26T10:00Z") }));
afterEach(() => void vi.useRealTimers());

/** Un Dispositivo que no descarga solo. */
async function openManual(...args: Parameters<typeof open>) {
  const pc = await open(...args);
  await pc.send("PUT", "/dispositivo/descarga", { enabled: false });
  return pc;
}
const enCola = async (pc: Pc) => (await pc.read<AnimeEnCola[]>("/descargas"))[0];

test("los sueltos entran en la cola sin seguir el Anime y aunque el Dispositivo no descargue solo", async () => {
  const pc = await openManual(await createTestApi());
  await pc.publish("jkanime/karin", [...upTo(12), 6.5]);

  expect(await pc.askSueltos("jkanime/karin", [11, 7, 8, 6.5, 10])).toBe(204);

  expect(await pc.cola()).toEqual(["jkanime/karin 6.5, 7, 8, 10, 11"]);
  expect((await enCola(pc))?.startEpisodio).toBeNull();
  expect(await pc.seguimientos()).toEqual([]);
  wait();
  await pc.finish("jkanime/karin", 7, "completed");
  expect(await pc.cola()).toEqual(["jkanime/karin 6.5, 8, 10, 11"]);
});

test("salta los que ya están en la cola y los que no están en el Catálogo", async () => {
  const api = await createTestApi();
  const pc = await open(api);
  await pc.publish("jkanime/karin", upTo(4));
  await pc.follow("jkanime/karin", 4);
  await pc.ask("jkanime/karin", 2, "download");
  const before = await api.db.select().from(solicitud);
  wait();

  expect(await pc.askSueltos("jkanime/karin", [1, 2, 4, 5, 99])).toBe(204);

  expect(await pc.cola()).toEqual(["jkanime/karin 1, 2, 4"]);
  const after = await api.db.select().from(solicitud);
  expect(after).toHaveLength(2);
  expect(after).toEqual(expect.arrayContaining(before));
  // El inicio es el de siempre.
  expect((await enCola(pc))?.startEpisodio).toBe(4);
});

test("vale desde cualquier Ficha del Anime, y un Episodio que está en las dos se pide una vez", async () => {
  const api = await createTestApi();
  const pc = await openManual(api);
  await pc.publish("animeav1/chibi-vampire", [1, 2]);
  await pc.publish("jkanime/karin", [1, 2, 3]);
  await pc.pair("animeav1/chibi-vampire", "jkanime/karin");

  expect(await pc.askSueltos("jkanime/karin", [2, 3])).toBe(204);
  expect(await pc.cola()).toEqual(["animeav1/chibi-vampire 2", "jkanime/karin 3"]);
  wait();
  // Desde la otra: el 2 y el 3 ya están.
  expect(await pc.askSueltos("animeav1/chibi-vampire", [1, 2, 3])).toBe(204);
  expect(await pc.cola()).toEqual(["animeav1/chibi-vampire 1, 2", "jkanime/karin 3"]);
  expect(await api.db.select().from(solicitud)).toHaveLength(3);
});

test("también los fallidos, los cancelados y los que ya bajaron, y de estos se sabe que es otra vez", async () => {
  const pc = await openManual(await createTestApi());
  await pc.publish("jkanime/karin", upTo(3));
  await pc.finish("jkanime/karin", 1, "failed");
  await pc.finish("jkanime/karin", 2, "cancelled");
  await pc.finish("jkanime/karin", 3, "completed");
  wait();

  expect(await pc.askSueltos("jkanime/karin", [1, 2, 3])).toBe(204);

  expect((await enCola(pc))?.episodios).toMatchObject([
    { number: 1, isAgain: false },
    { number: 2, isAgain: false },
    { number: 3, isAgain: true },
  ]);
});

test("son solo de ese Dispositivo, y dejar de ver el Anime los retira", async () => {
  const api = await createTestApi();
  const pc = await openManual(api);
  const laptop = await openManual(api, pc.email);
  await pc.publish("jkanime/karin", upTo(3));
  await pc.askSueltos("jkanime/karin", [1, 2]);

  expect(await laptop.cola()).toEqual([]);
  await pc.follow("jkanime/karin", 4);
  expect(await pc.cola()).toEqual(["jkanime/karin 1, 2"]);
  await pc.unfollow("jkanime/karin");
  expect(await pc.cola()).toEqual([]);
});

test("más de mil caben en una petición", async () => {
  const pc = await openManual(await createTestApi());
  const numbers = upTo(1180);
  for (let from = 0; from < numbers.length; from += 200) {
    await pc.publish("jkanime/one-piece", numbers.slice(from, from + 200));
  }

  expect(await pc.askSueltos("jkanime/one-piece", numbers)).toBe(204);
  expect((await enCola(pc))?.episodios.map(({ number }) => number)).toEqual(numbers);
});

test("sin nada que pedir, o de lo que no se conoce, dice que no", async () => {
  const api = await createTestApi();
  const pc = await openManual(api);
  await pc.publish("jkanime/karin", [1]);

  expect(await pc.askSueltos("jkanime/karin", [])).toBe(400);
  expect(await pc.askSueltos("jkanime/karin", [1.23456])).toBe(400);
  expect(await pc.askSueltos("jkanime/bleach", [1])).toBe(404);
  const { token } = await api.seedSession();
  const sinRegistrar = await api.requestAs(token, "/descargas/solicitudes/sueltos", {
    method: "POST",
    headers: { "x-dispositivo-id": crypto.randomUUID() },
    body: JSON.stringify({ sitio: "jkanime", slug: "karin", numbers: [1] }),
  });
  expect(sinRegistrar.status).toBe(409);
  const init = { method: "POST", body: "{}" };
  expect((await api.app.request("/descargas/solicitudes/sueltos", init)).status).toBe(401);
  expect(await pc.cola()).toEqual([]);
  expect(api.errors).toEqual([]);
});
