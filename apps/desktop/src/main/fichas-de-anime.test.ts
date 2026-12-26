import type { FichaDeAnime, FichaRef, FichasDeAnime } from "@rice-anime/shared";
import { expect, test } from "vitest";
import { createFichasDeAnime } from "./fichas-de-anime.ts";
import { enJkanime } from "./testing.ts";

const jk = enJkanime("karin");
const av1: FichaRef = { sitio: "animeav1", slug: "chibi-vampire" };
const removedAt = "2026-12-24T20:00:00.000Z";
const fila = ({ sitio, slug }: FichaRef, title: string): FichaDeAnime => ({
  ...{ sitio, estado: "chosen" },
  ficha: { slug, title, imageUrl: null, isListed: true, episodios: null },
});
const respuesta: FichasDeAnime = {
  sitios: [fila(av1, "Chibi Vampire"), { sitio: "jkanime", estado: "none", ficha: null }],
  episodios: [],
  anteriores: [{ ...jk, removedAt }],
};

function setUp() {
  const world = {
    sent: [] as string[],
    learned: [] as unknown[],
    log: [] as string[],
    status: 200,
    unsaved: null as string | null,
  };
  const fichas = createFichasDeAnime({
    request: async (path, init) => {
      world.sent.push(`${init?.method ?? "GET"} ${path} ${init?.body ?? ""}`.trim());
      if (world.status === 0) throw new Error("Sin conexión");
      return Response.json(respuesta, { status: world.status });
    },
    ensureSaved: async ({ slug }) => {
      if (slug === world.unsaved) throw new Error("No está en el Catálogo");
    },
    onRead: (anime) => world.learned.push(anime),
    onSaved: async () => void world.log.push("guardado"),
    onFailure: () => world.log.push("falló"),
  });
  return { world, fichas };
}

test("elegir una Ficha la guarda en la API con su inicio, y avisa de cómo queda el Anime", async () => {
  const { world, fichas } = setUp();

  const saved = await fichas.choose(jk, "animeav1", { slug: av1.slug, startEpisodio: 3 });

  expect(saved).toEqual(respuesta);
  expect(world.sent).toEqual([
    'PUT /fichas/jkanime/karin/anime/animeav1 {"slug":"chibi-vampire","startEpisodio":3}',
  ]);
  expect(world.learned).toEqual([
    { fichas: [av1], title: "Chibi Vampire", anteriores: respuesta.anteriores },
  ]);
  expect(world.log).toEqual(["guardado"]);
});

test("sin la API, o si la elegida no se pudo subir, no se guarda nada", async () => {
  const { world, fichas } = setUp();
  world.unsaved = av1.slug;
  expect(await fichas.choose(jk, "animeav1", { slug: av1.slug })).toBeNull();
  expect(world.sent).toEqual([]);

  world.status = 0;
  expect(await fichas.choose(av1, "jkanime", { slug: null })).toBeNull();
  expect(world.log).toEqual(["falló", "falló"]);
  expect(await fichas.get(jk)).toBeNull();
});
