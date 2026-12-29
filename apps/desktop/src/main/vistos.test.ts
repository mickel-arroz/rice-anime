import type { Seguimiento, Visto } from "@rice-anime/shared";
import { expect, test, vi } from "vitest";
import type { VistosState } from "../shared/vistos.ts";
import { enJkanime } from "./testing.ts";
import { createVistos } from "./vistos.ts";

const entry = (slug: string, calificacion = 4): Visto => ({
  ...enJkanime(slug),
  fichas: [enJkanime(slug)],
  title: slug,
  imageUrl: null,
  calificacion,
  markedAt: "2026-12-23T10:00:00.000Z",
});

/** Una API falsa que guarda los Vistos, y puede fallar. */
function setUp(...marked: Visto[]) {
  const world = {
    marked,
    requests: [] as string[],
    fail: null as "offline" | number | null,
    ensureSaved: async (_slug: string) => {},
    states: [] as VistosState[],
    onSaved: vi.fn(),
    onRemoved: vi.fn(),
    onFailure: vi.fn(),
    /** Con qué Seguimiento queda el que se quita. */
    followed: null as Seguimiento | null,
    /** Lo que responde al marcar uno. */
    saved: (slug: string, calificacion: number) => entry(slug, calificacion),
  };
  const vistos = createVistos({
    request: async (path, init) => {
      world.requests.push(`${init?.method ?? "GET"} ${path}`);
      if (world.fail === "offline") throw new Error("Sin conexión");
      if (world.fail) return new Response(null, { status: world.fail });
      if (!init?.method) return Response.json(world.marked);
      const slug = path.split("/")[3] ?? "";
      if (init.method === "DELETE") {
        world.marked = world.marked.filter((one) => one.slug !== slug);
        return Response.json(world.followed);
      }
      if (init.method === "PATCH") {
        const { calificacion } = JSON.parse(String(init.body));
        const found = world.marked.find((one) => one.slug === slug);
        if (!found) return new Response(null, { status: 404 });
        const changed = { ...found, calificacion };
        world.marked = world.marked.map((one) => (one === found ? changed : one));
        return Response.json(changed);
      }
      const saved = world.saved(slug, JSON.parse(String(init.body)).calificacion);
      world.marked = [saved, ...world.marked.filter((one) => one.slug !== slug)];
      return Response.json(saved);
    },
    ensureSaved: ({ slug }) => world.ensureSaved(slug),
    onSaved: world.onSaved,
    onRemoved: world.onRemoved,
    onFailure: world.onFailure,
    onChange: (state) => world.states.push(state),
  });
  const open = async () => {
    vistos.sessionChecked({ offline: false });
    await expect.poll(() => vistos.getState().vistos).not.toBeNull();
  };
  return { world, vistos, open };
}

test("marcar uno espera a que esté en el Catálogo, y lo añade a la lista sin volver a pedirla", async () => {
  const { world, vistos, open } = setUp(entry("karin"));
  await open();
  const saving = Promise.withResolvers<void>();
  world.ensureSaved = () => saving.promise;

  const marked = vistos.mark(enJkanime("bleach"), 3.5);
  await new Promise((resolve) => setImmediate(resolve));
  expect(world.requests).toEqual(["GET /vistos"]);
  saving.resolve();

  expect(await marked).toBe(true);
  expect(vistos.getState().vistos).toEqual([entry("bleach", 3.5), entry("karin")]);
  expect(world.onSaved).toHaveBeenCalledWith(entry("bleach", 3.5));
  expect(world.requests).toEqual(["GET /vistos", "PUT /vistos/jkanime/bleach"]);
});

test("un Anime con dos Fichas sale una sola vez", async () => {
  const { world, vistos, open } = setUp(entry("karin", 2), entry("bleach"));
  await open();
  const av1 = { sitio: "animeav1", slug: "chibi-vampire" } as const;
  const emparejado = { ...entry("chibi-vampire", 5), ...av1, fichas: [av1, enJkanime("karin")] };
  world.saved = () => emparejado;

  await vistos.mark(av1, 5);

  expect(vistos.getState().vistos).toEqual([emparejado, entry("bleach")]);
});

test("si no se pudo guardar, lo dice, no cambia la lista y pide comprobar la conexión", async () => {
  const { world, vistos, open } = setUp(entry("karin"));
  vi.spyOn(console, "error").mockImplementation(() => {});
  await open();
  for (const fail of ["offline", 409, 500] as const) {
    world.fail = fail;
    expect(await vistos.mark(enJkanime("bleach"), 1)).toBe(false);
  }
  expect(vistos.getState().vistos).toEqual([entry("karin")]);
  expect(world.onSaved).not.toHaveBeenCalled();
  expect(world.onFailure).toHaveBeenCalledTimes(3);
});

test("cambiar la Calificación no mueve el Anime en la lista, ni cuenta como dejar de seguirlo", async () => {
  const { world, vistos, open } = setUp(entry("bleach"), entry("karin", 2), entry("toriko"));
  await open();
  expect(await vistos.rate(enJkanime("karin"), 4.5)).toBe(true);
  expect(vistos.getState().vistos).toEqual([entry("bleach"), entry("karin", 4.5), entry("toriko")]);
  expect(world.onSaved).not.toHaveBeenCalled();
  expect(world.requests).toEqual(["GET /vistos", "PATCH /vistos/jkanime/karin"]);
});

test("si otro Dispositivo ya lo desmarcó, cambiar la Calificación falla y deja de verse como Visto", async () => {
  const { world, vistos, open } = setUp(entry("bleach"), entry("karin", 2));
  vi.spyOn(console, "error").mockImplementation(() => {});
  await open();
  world.marked = [entry("bleach")];
  expect(await vistos.rate(enJkanime("karin"), 4.5)).toBe(false);
  // Ya se sabe al terminar, sin esperar a la próxima carga.
  expect(vistos.getState().vistos).toEqual([entry("bleach")]);
  expect(world.requests.some((one) => one.startsWith("PUT"))).toBe(false);
});

test("quitar la marca lo saca de la lista sin volver a pedirla, y dice con qué Seguimiento queda", async () => {
  const { world, vistos, open } = setUp(entry("bleach"), entry("karin", 2));
  await open();
  const karin: Seguimiento = {
    ...{ ...enJkanime("karin"), fichas: [enJkanime("karin")], isSoloEnRespaldo: false },
    ...{ title: "karin", imageUrl: null, startEpisodio: 3, createdAt: "2026-12-20T10:00:00.000Z" },
    ...{ lastEpisodio: null, recentEpisodios: [] },
  };
  world.followed = karin;
  expect(await vistos.remove(enJkanime("karin"))).toBe(true);
  expect(vistos.getState().vistos).toEqual([entry("bleach")]);
  expect(world.onRemoved.mock.calls).toEqual([[karin]]);

  world.followed = null;
  expect(await vistos.remove(enJkanime("bleach"))).toBe(true);
  expect(vistos.getState().vistos).toEqual([]);
  expect(world.onRemoved.mock.calls).toEqual([[karin], [null]]);
  expect(world.requests).toEqual([
    "GET /vistos",
    "DELETE /vistos/jkanime/karin",
    "DELETE /vistos/jkanime/bleach",
  ]);
});

test("si no se pudo quitar la marca, sigue como Visto y con su Calificación", async () => {
  const { world, vistos, open } = setUp(entry("karin", 2));
  vi.spyOn(console, "error").mockImplementation(() => {});
  await open();
  for (const fail of ["offline", 500] as const) {
    world.fail = fail;
    expect(await vistos.remove(enJkanime("karin"))).toBe(false);
  }
  expect(vistos.getState().vistos).toEqual([entry("karin", 2)]);
  expect(world.onRemoved).not.toHaveBeenCalled();
  expect(world.onFailure).toHaveBeenCalledTimes(2);
});

test("si no se pudo cambiar la Calificación, sigue la que tenía", async () => {
  const { world, vistos, open } = setUp(entry("karin", 2));
  vi.spyOn(console, "error").mockImplementation(() => {});
  await open();
  for (const fail of ["offline", 500] as const) {
    world.fail = fail;
    expect(await vistos.rate(enJkanime("karin"), 5)).toBe(false);
  }
  expect(vistos.getState().vistos).toEqual([entry("karin", 2)]);
  expect(world.onFailure).toHaveBeenCalledTimes(2);
});

test("sin conexión conserva lo último cargado, y al volver trae lo de otros Dispositivos", async () => {
  const { world, vistos, open } = setUp(entry("karin"));
  await open();
  world.marked = [entry("bleach")];
  vistos.sessionChecked({ offline: true });
  expect(vistos.getState().vistos).toEqual([entry("karin")]);
  expect(world.requests).toHaveLength(1);

  vistos.sessionChecked({ offline: false });
  await expect.poll(() => vistos.getState().vistos).toEqual([entry("bleach")]);
});

test.each([
  ["../me", 4],
  ["karin", 0.5],
  ["karin", 3.2],
  ["karin", null],
])("no acepta %j con %j estrellas", async (slug, calificacion) => {
  const { world, vistos, open } = setUp();
  await open();
  await expect(vistos.mark(enJkanime(slug), calificacion as number)).rejects.toThrow();
  await expect(vistos.rate(enJkanime(slug), calificacion as number)).rejects.toThrow();
  expect(world.requests).toEqual(["GET /vistos"]);
});
