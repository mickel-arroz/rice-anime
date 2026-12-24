import { type Anime, type AnimeUpload, animeUpload } from "@rice-anime/shared";
import { expect, test } from "vitest";
import { createCatalogo } from "./catalogo.ts";

const metadata = { title: "One Piece", imageUrl: null, description: null };
const upTo = (last: number) =>
  Array.from({ length: last }, (_, index) => ({
    number: index + 1,
    url: `https://jkanime.net/one-piece/${index + 1}/`,
  }));

/** API falsa, que valida lo que recibe con el contrato real. */
function setUp(respond: (upload: number) => Response = () => new Response(null, { status: 204 })) {
  const uploads: AnimeUpload[] = [];
  const catalogo = createCatalogo({
    request: async (path, init) => {
      expect([path, init?.method]).toEqual(["/animes/one-piece", "PUT"]);
      uploads.push(animeUpload.parse(JSON.parse(String(init?.body))));
      return respond(uploads.length);
    },
  });
  return { uploads, catalogo };
}

test("sube un Anime largo por partes, de menor a mayor y con sus datos en cada una", async () => {
  const { uploads, catalogo } = setUp();

  const listed = { count: 450, last: 450 };
  await catalogo.saveAnime("one-piece", { ...metadata, episodios: upTo(450), listed });

  // Hasta la última parte, la lista del Catálogo no está completa.
  expect(uploads.map((upload) => upload.listed)).toEqual([undefined, undefined, listed]);
  expect(uploads.map(({ episodios }) => [episodios[0]?.number, episodios.at(-1)?.number])).toEqual([
    [1, 200],
    [201, 400],
    [401, 450],
  ]);
  expect(uploads.every(({ title }) => title === "One Piece")).toBe(true);
});

test("sin Episodios nuevos sube solo los datos del Anime", async () => {
  const { uploads, catalogo } = setUp();

  await catalogo.saveAnime("one-piece", { ...metadata, episodios: [] });

  expect(uploads).toEqual([{ ...metadata, episodios: [] }]);
});

test("si una parte falla, no sube las siguientes", async () => {
  const { uploads, catalogo } = setUp((upload) =>
    upload === 2 ? new Response(null, { status: 500 }) : new Response(null, { status: 204 }),
  );

  await expect(
    catalogo.saveAnime("one-piece", { ...metadata, episodios: upTo(450) }),
  ).rejects.toThrow("500");
  expect(uploads).toHaveLength(2);
});

test("distingue un Anime sin guardar de un fallo de la API", async () => {
  const saved: Anime = {
    slug: "one-piece",
    ...metadata,
    updatedAt: "2026-12-23T10:00:00.000Z",
    listed: null,
    episodios: [],
  };
  let response = Response.json(saved);
  const catalogo = createCatalogo({ request: async () => response });

  expect(await catalogo.getAnime("one-piece")).toEqual(saved);
  response = new Response(null, { status: 404 });
  expect(await catalogo.getAnime("one-piece")).toBeNull();
  response = new Response(null, { status: 500 });
  await expect(catalogo.getAnime("one-piece")).rejects.toThrow("500");
});
