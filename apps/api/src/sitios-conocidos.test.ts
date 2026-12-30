import { animeav1, jkanime, type Sitio } from "@rice-anime/shared";
import { tercerSitio } from "@rice-anime/shared/testing";
import { expect, test, vi } from "vitest";
import { createTestApi } from "./testing.ts";
import { open, ultimo } from "./testing-animes-nuevos.ts";

vi.mock(import("@rice-anime/shared/sitios"), async (original) =>
  (await import("@rice-anime/shared/testing")).conTercerSitio(original),
);

const activos = [animeav1, tercerSitio, jkanime];

/** De qué Sitios son los Últimos agregados que recibe una app que dice eso, si la Revisión trajo uno de cada Sitio. */
async function sitiosQueLlegan(conoce: string | null) {
  const pc = await open(await createTestApi({ activos, conoce }));
  await pc.take();
  const ultimos = activos.map(({ id: sitio }: Sitio) => ultimo("karin", 1, { sitio }));
  expect(await pc.upload([], ultimos)).toBe(204);
  return (await pc.read<{ sitio: string }[]>("/ultimos-agregados")).map(({ sitio }) => sitio);
}

test("a una app que dice qué Sitios conoce le llega lo de todos ellos", async () => {
  expect(await sitiosQueLlegan("animeav1,jkanime,animeflv")).toEqual([
    "animeav1",
    "animeflv",
    "jkanime",
  ]);
});

test.each([
  ["no dice nada, como la 1.2.0", null],
  ["dice algo vacío", ""],
  ["dice algo que no es una lista", "animeav1;animeflv"],
  ["deja uno en blanco", "animeav1,,animeflv"],
  ["no conoce ninguno de los de la API", "otro"],
])("a una app que %s solo le llega lo de AnimeAV1 y jkanime", async (_case, value) => {
  expect(await sitiosQueLlegan(value)).toEqual(["animeav1", "jkanime"]);
});

test("de uno que la app no conoce no le llega nada, aunque diga también otros que la API no conoce", async () => {
  expect(await sitiosQueLlegan("animeflv, otro")).toEqual(["animeflv"]);
});
