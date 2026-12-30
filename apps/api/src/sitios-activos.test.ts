import { animeav1, jkanime } from "@rice-anime/shared";
import { tercerSitio } from "@rice-anime/shared/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createTestApi } from "./testing.ts";
import { open } from "./testing-fichas.ts";

vi.mock(import("@rice-anime/shared/sitios"), async (original) =>
  (await import("@rice-anime/shared/testing")).conTercerSitio(original),
);

beforeEach(() => void vi.useFakeTimers({ now: Date.parse("2026-12-24T12:00:00.000Z") }));
afterEach(() => void vi.useRealTimers());

test.each([
  ["sin decir cuáles son, los de verdad", undefined, ["animeav1", "jkanime"]],
  ["en otro orden", [jkanime, animeav1], ["jkanime", "animeav1"]],
  ["con uno solo", [jkanime], ["jkanime"]],
  ["con tres", [animeav1, tercerSitio, jkanime], ["animeav1", "animeflv", "jkanime"]],
])("el Detalle dice qué hay de un Anime en cada Sitio activo: %s", async (_case, activos, ids) => {
  const usuario = await open(await createTestApi(activos && { activos }));
  await usuario.publish("jkanime/karin", [1]);

  const fichas = await usuario.fichas("jkanime/karin");

  expect(fichas.map(({ sitio }) => sitio)).toEqual(ids);
});

test("se puede guardar una Ficha de un tercer Sitio, y emparejarla", async () => {
  const activos = [animeav1, tercerSitio, jkanime];
  const usuario = await open(await createTestApi({ activos }));
  await usuario.publish("animeflv/karin", [1]);
  await usuario.publish("jkanime/karin", [1]);

  expect(await usuario.pair("jkanime/karin", "animeflv/karin")).toBe("paired");
  expect((await usuario.fichas("jkanime/karin")).map(({ ficha }) => ficha?.slug ?? null)).toEqual([
    null,
    "karin",
    "karin",
  ]);
});
