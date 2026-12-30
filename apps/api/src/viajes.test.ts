import { expect, test } from "vitest";
import { createTestApi } from "./testing.ts";
import { open, upTo } from "./testing-fichas.ts";

/*
 * En producción, cada viaje a la base es una petición a Turso, y se esperan una tras otra. El primero es siempre el
 * de la sesión.
 */
async function setUp() {
  const api = await createTestApi();
  const pc = await open(api);
  await pc.publish("animeav1/karin", upTo(12));
  await pc.publish("jkanime/karin", upTo(12));
  await pc.pair("animeav1/karin", "jkanime/karin");
  await pc.follow("animeav1/karin");
  return { api, pc };
}

test("el Anime de una Ficha se lee en un solo viaje, además del de la sesión", async () => {
  const { api, pc } = await setUp();
  expect(await api.tripsOf(() => pc.fichas("animeav1/karin"))).toBe(2);
});

test("seguir un Anime son dos viajes, además del de la sesión", async () => {
  const { api, pc } = await setUp();
  expect(await api.tripsOf(() => pc.follow("jkanime/karin", 3))).toBe(3);
});

test("marcar un Visto es un solo viaje, además del de la sesión", async () => {
  const { api, pc } = await setUp();
  await pc.send("PUT", "/fichas/animeav1/karin", {
    ...{ title: "Karin", imageUrl: null, description: null, tipo: null, estado: "finished" },
    episodios: [],
  });
  const mark = async () => {
    const response = await pc.send("PUT", "/vistos/animeav1/karin", { calificacion: 4 });
    expect(response.status).toBe(200);
  };
  expect(await api.tripsOf(mark)).toBe(2);
});

test("pedir lo que falta es un solo viaje, además del de la sesión", async () => {
  const { api, pc } = await setUp();
  expect(await api.tripsOf(() => pc.askFaltan("jkanime/karin"))).toBe(2);
});

test("emparejar son dos viajes, además del de la sesión", async () => {
  const { api, pc } = await setUp();
  await pc.publish("animeav1/bleach", upTo(12), "Bleach");
  await pc.publish("jkanime/bleach", upTo(12), "Bleach");
  expect(await api.tripsOf(() => pc.pair("animeav1/bleach", "jkanime/bleach"))).toBe(3);
});
