import { type Anime, type AnimeUpload, animeUpload } from "@rice-anime/shared";
import { beforeEach, expect, test, vi } from "vitest";
import { createCatalogo } from "./catalogo.ts";

const metadata = { title: "One Piece", imageUrl: null, description: null };
const upTo = (last: number) => Array.from({ length: last }, (_, index) => ({ number: index + 1 }));

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

/** API falsa, que valida lo que recibe con el contrato real. */
function setUp(
  respond: (upload: number) => Response | Promise<Response> = () =>
    new Response(null, { status: 204 }),
) {
  const uploads: AnimeUpload[] = [];
  /** Los Animes con Episodios nuevos ya guardados. */
  const grown: string[] = [];
  const catalogo = createCatalogo({
    request: async (path, init) => {
      expect([path, init?.method]).toEqual(["/animes/one-piece", "PUT"]);
      uploads.push(animeUpload.parse(JSON.parse(String(init?.body))));
      return respond(uploads.length);
    },
    onEpisodiosSaved: (slug) => grown.push(slug),
  });
  return { uploads, grown, catalogo };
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

test("si una parte falla no sube las siguientes, y al asegurarse vuelve a subirlo entero", async () => {
  const { uploads, grown, catalogo } = setUp((upload) =>
    upload === 2 ? new Response(null, { status: 500 }) : new Response(null, { status: 204 }),
  );

  await catalogo.saveAnime("one-piece", { ...metadata, episodios: upTo(450) });
  expect(uploads).toHaveLength(2);
  expect(grown).toEqual([]);

  await catalogo.ensureSaved("one-piece");
  await catalogo.ensureSaved("one-piece");
  expect(uploads.slice(2).map(({ episodios }) => episodios.length)).toEqual([200, 200, 50]);
  expect(grown).toEqual(["one-piece"]);
});

test("asegurarse de que está guardado falla si la subida vuelve a fallar", async () => {
  const { uploads, catalogo } = setUp(() => new Response(null, { status: 500 }));
  await catalogo.saveAnime("one-piece", { ...metadata, episodios: upTo(1) });

  await expect(catalogo.ensureSaved("one-piece")).rejects.toThrow();
  expect(uploads).toHaveLength(2);
});

test("asegurarse de que está guardado espera a la subida en curso", async () => {
  const { promise, resolve } = Promise.withResolvers<Response>();
  const { uploads, catalogo } = setUp(() => promise);
  const saving = catalogo.saveAnime("one-piece", { ...metadata, episodios: upTo(1) });
  const saved = vi.fn();

  const ensured = catalogo.ensureSaved("one-piece").then(saved);
  await new Promise((settled) => setImmediate(settled));
  expect(saved).not.toHaveBeenCalled();
  resolve(new Response(null, { status: 204 }));
  await Promise.all([ensured, saving]);

  expect(uploads).toHaveLength(1);
});

test("avisa cuando se guardan Episodios nuevos, y solo entonces", async () => {
  const { grown, catalogo } = setUp();

  await catalogo.saveAnime("one-piece", { ...metadata, episodios: [] });
  expect(grown).toEqual([]);
  await catalogo.saveAnime("one-piece", { ...metadata, episodios: upTo(1) });
  expect(grown).toEqual(["one-piece"]);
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
  const catalogo = createCatalogo({ request: async () => response, onEpisodiosSaved: () => {} });

  expect(await catalogo.getAnime("one-piece")).toEqual(saved);
  response = new Response(null, { status: 404 });
  expect(await catalogo.getAnime("one-piece")).toBeNull();
  response = new Response(null, { status: 500 });
  await expect(catalogo.getAnime("one-piece")).rejects.toThrow("500");
});
