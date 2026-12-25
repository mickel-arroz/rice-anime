import type { AnimeNuevo } from "@rice-anime/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createTestApi } from "./testing.ts";
import { fichasSeguidas, open as openPc, type TestApi } from "./testing-fichas.ts";

const start = Date.parse("2026-12-24T10:00Z");
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: start }));
afterEach(() => void vi.useRealTimers());

/** Un Dispositivo, con lo que se puede hacer con un Anime nuevo. Una Ficha es "jkanime/karin". */
async function open(api: TestApi, email?: string) {
  const pc = await openPc(api, email);
  const nuevos = () => pc.read<AnimeNuevo[]>("/animes-nuevos");
  const change = async (method: "PUT" | "DELETE", ficha: string) =>
    (await pc.send(method, `/animes-nuevos/descartados/${ficha}`)).status;
  return {
    ...pc,
    nuevos,
    slugs: async () => (await nuevos()).map(({ slug }) => slug),
    discard: (ficha: string) => change("PUT", ficha),
    restore: (ficha: string) => change("DELETE", ficha),
  };
}

/** Una Revisión trajo esos Animes de AnimeAV1, el primero el más nuevo, y cada uno tiene un Episodio. */
async function revise(api: TestApi, ...slugs: string[]) {
  const pc = await openPc(api);
  await pc.send("POST", "/revision/lock/manual");
  const ficha = (slug: string) => ({ sitio: "animeav1", slug, title: slug.toUpperCase() });
  const response = await pc.send("PUT", "/revision/ultimos-agregados", {
    ultimos: slugs.map((slug) => ({ ...ficha(slug), number: 1, imageUrl: null })),
    nuevos: slugs.map((slug, index) => ({
      ...{ ...ficha(slug), imageUrl: null },
      addedAt: new Date(start - (index + 1) * 60_000).toISOString(),
    })),
  });
  expect(response.status).toBe(204);
  await pc.send("POST", "/revision/end", { result: "completed" });
}

test("descartar lo quita en todos los Dispositivos del Usuario y no en los de otro, y deshacerlo lo devuelve a su lugar", async () => {
  const api = await createTestApi();
  await revise(api, "bleach", "karin", "toriko");
  const [pc, laptop, otro] = [
    await open(api, "ana@example.com"),
    await open(api, "ana@example.com"),
    await open(api),
  ];

  expect(await pc.discard("animeav1/karin")).toBe(204);
  expect(await pc.slugs()).toEqual(["bleach", "toriko"]);
  expect(await laptop.slugs()).toEqual(["bleach", "toriko"]);
  expect(await otro.slugs()).toEqual(["bleach", "karin", "toriko"]);

  expect(await laptop.restore("animeav1/karin")).toBe(204);
  expect(await pc.slugs()).toEqual(["bleach", "karin", "toriko"]);
});

test("descartar o deshacer dos veces no es un error, y se puede volver a descartar", async () => {
  const api = await createTestApi();
  await revise(api, "karin");
  const pc = await open(api);

  expect(await pc.restore("animeav1/karin")).toBe(204);
  expect(await pc.discard("animeav1/karin")).toBe(204);
  expect(await pc.discard("animeav1/karin")).toBe(204);
  expect(await pc.slugs()).toEqual([]);
  expect(await pc.restore("animeav1/karin")).toBe(204);
  expect(await pc.restore("animeav1/karin")).toBe(204);
  expect(await pc.slugs()).toEqual(["karin"]);
  expect(await pc.discard("animeav1/karin")).toBe(204);
  expect(await pc.slugs()).toEqual([]);
});

test("dice cuáles descartó y deshizo ese Usuario: ya los conoce", async () => {
  const api = await createTestApi();
  await revise(api, "bleach", "karin");
  const [pc, otro] = [await open(api), await open(api)];
  await pc.discard("animeav1/karin");
  await pc.restore("animeav1/karin");
  // Sin descarte no hay nada que deshacer.
  await pc.restore("animeav1/bleach");

  const known = async ({ nuevos }: typeof pc) =>
    (await nuevos()).filter(({ isRestored }) => isRestored).map(({ slug }) => slug);
  expect(await known(pc)).toEqual(["karin"]);
  expect(await known(otro)).toEqual([]);
});

test("un descarte vale para todas las Fichas del Anime, se emparejen antes o después", async () => {
  const api = await createTestApi();
  await revise(api, "bleach", "karin");
  const pc = await open(api);
  for (const slug of ["karin", "bleach"]) {
    for (const sitio of ["animeav1", "jkanime"]) await pc.publish(`${sitio}/${slug}`, [1], slug);
  }
  expect(await pc.pair("animeav1/karin", "jkanime/karin")).toBe("paired");

  await pc.discard("jkanime/karin");
  expect(await pc.slugs()).toEqual(["bleach"]);
  await pc.restore("animeav1/karin");
  expect(await pc.slugs()).toEqual(["bleach", "karin"]);

  // Se emparejan después: lo descartó por la otra.
  await pc.discard("jkanime/bleach");
  expect(await pc.pair("animeav1/bleach", "jkanime/bleach")).toBe("paired");
  expect(await pc.slugs()).toEqual(["karin"]);
  await pc.restore("animeav1/bleach");
  expect(await pc.slugs()).toEqual(["bleach", "karin"]);
});

test("al elegir, cambiar o quitar una Ficha a mano, el descarte vale para todas y no se pierde", async () => {
  const api = await createTestApi();
  await revise(api, "karin", "karin-2");
  const pc = await open(api);
  for (const slug of ["karin", "karin-otra"]) await pc.publish(`jkanime/${slug}`, [1], slug);

  // Se descartó la de jkanime. Al elegirla, el Anime entero queda descartado.
  await pc.discard("jkanime/karin");
  expect(await pc.choose("animeav1/karin", "jkanime/karin")).toBe(200);
  expect(await pc.slugs()).toEqual(["karin-2"]);
  // Al cambiarla por otra, lo sigue estando.
  expect(await pc.choose("animeav1/karin", "jkanime/karin-otra")).toBe(200);
  expect(await pc.slugs()).toEqual(["karin-2"]);
  // Y al quitarla.
  expect(await pc.choose("animeav1/karin", "jkanime")).toBe(200);
  expect(await pc.slugs()).toEqual(["karin-2"]);

  // La que deja su Anime también lo estaba: con otro, sigue así.
  expect(await pc.choose("animeav1/karin-2", "jkanime/karin-otra")).toBe(200);
  expect(await pc.slugs()).toEqual([]);
});

test("al quitar una Ficha, un descarte deshecho sigue deshecho", async () => {
  const api = await createTestApi();
  await revise(api, "karin");
  const pc = await open(api);
  for (const sitio of ["animeav1", "jkanime"]) await pc.publish(`${sitio}/karin`, [1], "karin");
  expect(await pc.pair("animeav1/karin", "jkanime/karin")).toBe("paired");
  await pc.discard("jkanime/karin");
  await pc.restore("jkanime/karin");

  await pc.choose("animeav1/karin", "jkanime");
  expect(await pc.nuevos()).toMatchObject([{ slug: "karin", isRestored: true }]);
});

test("un Anime descartado sigue en los Últimos agregados, y se puede seguir", async () => {
  const api = await createTestApi();
  await revise(api, "karin");
  const pc = await open(api);
  await pc.discard("animeav1/karin");

  expect(await pc.read("/ultimos-agregados")).toMatchObject([{ slug: "karin", number: 1 }]);
  await pc.follow("animeav1/karin");
  expect(await fichasSeguidas(pc)).toEqual([["animeav1/karin"]]);
  // Al dejar de seguirlo, sigue sin interesarle.
  await pc.unfollow("animeav1/karin");
  expect(await pc.slugs()).toEqual([]);
});

test("solo se descarta un Anime del Catálogo, de un Sitio conocido y con sesión", async () => {
  const api = await createTestApi();
  const pc = await open(api);
  expect(await pc.discard("animeav1/no-existe")).toBe(404);
  expect(await pc.restore("animeav1/no-existe")).toBe(204);
  expect(await pc.discard("otro/karin")).toBe(400);
  const path = "/animes-nuevos/descartados/animeav1/karin";
  for (const method of ["PUT", "DELETE"]) {
    expect((await api.app.request(path, { method })).status).toBe(401);
  }
});
