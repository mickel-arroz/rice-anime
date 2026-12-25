import type { FichaRef, SitioId } from "@rice-anime/shared";
import { expect, test } from "vitest";
import { createTestApi } from "./testing.ts";
import {
  ago,
  agregado,
  minute,
  open as openPc,
  prepareClock,
  ultimo,
  waitToRevise,
} from "./testing-animes-nuevos.ts";
import { fichasSeguidas, type TestApi } from "./testing-fichas.ts";

prepareClock();

/** Un Dispositivo, con lo que se puede hacer con un Anime nuevo. Una Ficha es "jkanime/karin". */
async function open(api: TestApi, email?: string) {
  const pc = await openPc(api, email);
  const refOf = (ficha: string): FichaRef => {
    const [sitio, slug = ""] = ficha.split("/");
    return { sitio: sitio as SitioId, slug };
  };
  const change = (isDiscarded: boolean) => async (ficha: string) =>
    (await pc.send("PUT", path, { fichas: [refOf(ficha)], isDiscarded })).status;
  return { ...pc, discard: change(true), restore: change(false) };
}

const path = "/animes-nuevos/descartes";

/** Una Revisión trajo esos Animes de AnimeAV1, el primero el más nuevo, y cada uno tiene un Episodio. */
const revise = async (api: TestApi, ...slugs: string[]) =>
  (await openPc(api)).revise(
    slugs.map((slug, index) => agregado(slug, { addedAt: ago((index + 1) * minute) })),
  );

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

test("vale también para las Fichas que se juntan sin estar emparejadas", async () => {
  const api = await createTestApi();
  const pc = await open(api);
  // Con AnimeAV1 caído, solo se conoce el de jkanime.
  await pc.take();
  const enJkanime = { sitio: "jkanime", title: "Karin" } as const;
  await pc.upload(
    [agregado("karin-tv", { ...enJkanime, imageUrl: null, addedAt: ago(0) })],
    [ultimo("karin-tv", 1, enJkanime)],
  );
  await pc.end();
  expect(await pc.discard("jkanime/karin-tv")).toBe(204);

  // Vuelve AnimeAV1, donde se llama igual.
  waitToRevise();
  await pc.revise([agregado("karin", { title: "Karin" })]);
  expect(await pc.nuevos()).toEqual([]);

  // Otro Dispositivo que todavía lo tenía a la vista lo descarta por las dos, y lo deshace.
  const fichas = [
    { sitio: "animeav1", slug: "karin" },
    { sitio: "jkanime", slug: "karin-tv" },
  ];
  await pc.send("PUT", path, { fichas, isDiscarded: true });
  expect(await pc.nuevos()).toEqual([]);
  await pc.send("PUT", path, { fichas, isDiscarded: false });
  expect(await pc.nuevos()).toMatchObject([{ slug: "karin", fichas, isRestored: true }]);
});

test("un Anime descartado sigue en los Últimos agregados, y se puede seguir", async () => {
  const api = await createTestApi();
  const pc = await open(api);
  await pc.take();
  await pc.upload([agregado("karin")], [ultimo("karin", 1)]);
  await pc.end();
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
  expect((await pc.send("PUT", path, { fichas: [], isDiscarded: true })).status).toBe(400);
  expect((await api.app.request(path, { method: "PUT" })).status).toBe(401);
});
