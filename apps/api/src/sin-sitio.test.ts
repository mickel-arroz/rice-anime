import {
  animeav1,
  type FichaPorEmparejar,
  type IndiceDeVistos,
  jkanime,
  type Sitio,
} from "@rice-anime/shared";
import { tercerSitio } from "@rice-anime/shared/testing";
import { expect, test, vi } from "vitest";
import { createTestApi } from "./testing.ts";
import { open, type Pc, upTo } from "./testing-fichas.ts";

/*
 * Un Anime que se queda sin ningún Sitio se busca en los demás antes de decirlo. Que ya se buscó en uno, y no estaba o
 * no quedó claro, lo sabe la API: vale para todos los Usuarios.
 */

vi.mock(import("@rice-anime/shared/sitios"), async (original) =>
  (await import("@rice-anime/shared/testing")).conTercerSitio(original),
);

const todos: readonly Sitio[] = [animeav1, tercerSitio, jkanime];
const sinAnimeAV1 = [tercerSitio, jkanime];

const terminada = (pc: Pc, ficha: string, title: string) =>
  pc.send("PUT", `/fichas/${ficha}`, {
    ...{ title, imageUrl: null, description: null, tipo: "series", estado: "finished" },
    episodios: upTo(3).map((number) => ({ number })),
    listed: { count: 3, last: 3 },
  });
const search = async (pc: Pc, ficha: string, sitio: string, found: object) =>
  expect((await pc.send("PUT", `/emparejamientos/${ficha}/${sitio}`, found)).status).toBe(200);
const visto = async (pc: Pc) => (await pc.read<IndiceDeVistos>("/vistos")).vistos[0];
const faltanVistos = async (pc: Pc, sitio: string) =>
  (await pc.read<FichaPorEmparejar[]>(`/emparejamientos/faltan/${sitio}/vistos`)).map(
    ({ sitio, slug }) => `${sitio}/${slug}`,
  );

/** Karin se sigue y Lain está Visto, los dos solo en AnimeAV1. */
async function setUp() {
  const api = await createTestApi({ activos: todos });
  const pc = await open(api);
  await terminada(pc, "animeav1/karin", "Karin");
  await terminada(pc, "animeav1/lain", "Lain");
  await pc.follow("animeav1/karin");
  await pc.send("PUT", "/vistos/animeav1/lain", { calificacion: 5 });
  return { api, pc };
}

test("de cada Anime dice en qué Sitios ya se buscó, no estuviera o no quedara claro", async () => {
  const { api, pc } = await setUp();
  api.deploy(sinAnimeAV1);
  expect((await pc.seguimientos())[0]).not.toHaveProperty("buscadoEn");
  expect(await visto(pc)).not.toHaveProperty("buscadoEn");

  for (const slug of ["karin", "lain"])
    await search(pc, `animeav1/${slug}`, "jkanime", { found: "none" });
  expect((await pc.seguimientos())[0]?.buscadoEn).toEqual(["jkanime"]);
  expect((await visto(pc))?.buscadoEn).toEqual(["jkanime"]);

  await search(pc, "animeav1/karin", "animeflv", { found: "unclear" });
  expect((await pc.seguimientos())[0]?.buscadoEn).toEqual(["animeflv", "jkanime"]);
});

test("sigue contando como buscado aunque toque buscarlo otra vez", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const { api, pc } = await setUp();
  await search(pc, "animeav1/karin", "jkanime", { found: "none" });
  vi.setSystemTime(Date.now() + 10 * 24 * 60 * 60_000);
  // Su sesión ya caducó.
  const otra = await open(api, pc.email);
  expect(await otra.faltan("jkanime")).toEqual(["animeav1/karin"]);
  expect((await otra.seguimientos())[0]?.buscadoEn).toEqual(["jkanime"]);
  vi.useRealTimers();
});

test("si el Usuario dijo que no está en un Sitio, tampoco hay que buscarlo ahí", async () => {
  const { pc } = await setUp();
  expect(await pc.choose("animeav1/karin", "jkanime")).toBe(200);
  expect((await pc.seguimientos())[0]?.buscadoEn).toEqual(["jkanime"]);
});

test("de un Sitio que se apagó después no se dice nada", async () => {
  const { api, pc } = await setUp();
  await search(pc, "animeav1/karin", "jkanime", { found: "none" });
  api.deploy([animeav1, tercerSitio]);
  expect((await pc.seguimientos())[0]).not.toHaveProperty("buscadoEn");
});

test("la primera búsqueda de un Visto en un Sitio cambia la versión, y repetirla no", async () => {
  const { pc } = await setUp();
  const version = async () => (await pc.read<IndiceDeVistos>("/vistos")).version;
  const before = await version();
  await search(pc, "animeav1/lain", "jkanime", { found: "none" });
  const after = await version();
  expect(after).toBe(before + 1);
  await search(pc, "animeav1/lain", "jkanime", { found: "unclear" });
  expect(await version()).toBe(after);
});

test("dice qué Vistos falta buscar en un Sitio, y nada en uno que no se usa", async () => {
  const { api, pc } = await setUp();
  expect(await faltanVistos(pc, "jkanime")).toEqual(["animeav1/lain"]);
  await search(pc, "animeav1/lain", "jkanime", { found: "none" });
  expect(await faltanVistos(pc, "jkanime")).toEqual([]);
  expect(await faltanVistos(pc, "animeflv")).toEqual(["animeav1/lain"]);
  api.deploy([animeav1, jkanime]);
  expect(await faltanVistos(pc, "animeflv")).toEqual([]);
});
