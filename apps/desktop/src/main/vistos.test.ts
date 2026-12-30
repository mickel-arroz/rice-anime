import type { Seguimiento, TandaDeVistosQuery, VistoEnIndice } from "@rice-anime/shared";
import { expect, test, vi } from "vitest";
import type { VistosState } from "../shared/vistos.ts";
import { enJkanime } from "./testing.ts";
import { createVistos } from "./vistos.ts";

const entry = (slug: string, calificacion = 4): VistoEnIndice => ({
  fichas: [enJkanime(slug)],
  calificacion,
  markedAt: "2026-12-23T10:00:00.000Z",
});

const isOf = (slug: string) => (one: VistoEnIndice) =>
  one.fichas.some((ficha) => ficha.slug === slug);

/** Una API falsa que guarda los Vistos, y puede fallar. */
function setUp(...marked: VistoEnIndice[]) {
  const world = {
    marked,
    /** Sube con cada cambio, también con los de otro Dispositivo. */
    version: 7,
    /** Las veces que respondió con todos. */
    sent: 0,
    requests: [] as string[],
    fail: null as "offline" | number | null,
    ensureSaved: async (_slug: string) => {},
    states: [] as VistosState[],
    onSaved: vi.fn(),
    onRemoved: vi.fn(),
    onFailure: vi.fn(),
    /** Con qué Seguimiento queda el que se quita. */
    followed: null as Seguimiento | null,
    /** Lo que responde al pedir una tanda. */
    tanda: (_path: string) => new Response(null, { status: 500 }),
    /** Lo que responde al marcar uno. */
    saved: (slug: string, calificacion: number) => entry(slug, calificacion),
  };
  const vistos = createVistos({
    request: async (path, init) => {
      world.requests.push(`${init?.method ?? "GET"} ${path}`);
      if (world.fail === "offline") throw new Error("Sin conexión");
      if (world.fail) return new Response(null, { status: world.fail });
      const { version } = world;
      if (path.startsWith("/vistos/tanda")) return world.tanda(path);
      if (!init?.method) {
        if (new Headers(init?.headers).get("if-none-match") === `"${version}"`) {
          return new Response(null, { status: 304 });
        }
        world.sent++;
        return Response.json({ version, vistos: world.marked });
      }
      const slug = path.split("/")[3] ?? "";
      if (init.method === "DELETE") {
        world.marked = world.marked.filter((one) => !isOf(slug)(one));
        return Response.json({ version: ++world.version, seguimiento: world.followed });
      }
      if (init.method === "PATCH") {
        const { calificacion } = JSON.parse(String(init.body));
        const found = world.marked.find(isOf(slug));
        if (!found) return new Response(null, { status: 404 });
        const changed = { ...found, calificacion };
        world.marked = world.marked.map((one) => (one === found ? changed : one));
        return Response.json({ version: ++world.version, visto: changed });
      }
      if (init.method === "POST") {
        const found = world.marked.find(isOf(slug));
        if (!found) return new Response(null, { status: 404 });
        const finished = { ...found, markedAt: "2026-12-24T10:00:00.000Z" };
        world.marked = [finished, ...world.marked.filter((one) => one !== found)];
        return Response.json({ version: ++world.version, visto: finished });
      }
      const saved = world.saved(slug, JSON.parse(String(init.body)).calificacion);
      world.marked = [saved, ...world.marked.filter((one) => !isOf(slug)(one))];
      return Response.json({ version: ++world.version, visto: saved });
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
  const emparejado = { ...entry("chibi-vampire", 5), fichas: [av1, enJkanime("karin")] };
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
  world.version++;
  expect(await vistos.rate(enJkanime("karin"), 4.5)).toBe(false);
  // Ya se sabe al terminar, sin esperar a la próxima carga.
  expect(vistos.getState().vistos).toEqual([entry("bleach")]);
  expect(world.requests.some((one) => one.startsWith("PUT"))).toBe(false);
});

test("Ya lo terminé conserva la Calificación que le dio otro Dispositivo, y cuenta como dejar de seguirlo", async () => {
  const { world, vistos, open } = setUp(entry("bleach"), entry("karin", 3));
  await open();
  world.marked = [entry("bleach"), entry("karin", 5)];
  world.version++;

  expect(await vistos.finish(enJkanime("karin"))).toBe(true);

  const finished = { ...entry("karin", 5), markedAt: "2026-12-24T10:00:00.000Z" };
  expect(vistos.getState().vistos).toEqual([finished, entry("bleach")]);
  expect(world.onSaved.mock.calls).toEqual([[finished]]);
  expect(world.requests.slice(0, 2)).toEqual([
    "GET /vistos",
    "POST /vistos/jkanime/karin/terminado",
  ]);
});

test("si otro Dispositivo ya lo desmarcó, Ya lo terminé falla, y deja de verse como Visto sin dejar de seguirlo", async () => {
  const { world, vistos, open } = setUp(entry("bleach"), entry("karin", 2));
  vi.spyOn(console, "error").mockImplementation(() => {});
  await open();
  world.marked = [entry("bleach")];
  world.version++;
  expect(await vistos.finish(enJkanime("karin"))).toBe(false);
  expect(vistos.getState().vistos).toEqual([entry("bleach")]);
  expect(world.onSaved).not.toHaveBeenCalled();
  expect(world.onFailure).toHaveBeenCalledTimes(1);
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
  world.version++;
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

/* Lo que se vuelve a pedir, y lo que no. */

test("si no cambió nada, la API no los manda otra vez, y no se avisa de ningún cambio", async () => {
  const { world, vistos, open } = setUp(entry("karin"));
  await open();
  const { length } = world.states;
  for (let time = 0; time < 3; time++) {
    vistos.sessionChecked({ offline: false });
    await vistos.loaded();
  }
  expect(world.requests).toHaveLength(4);
  expect(world.sent).toBe(1);
  expect(world.states).toHaveLength(length);
});

test("un cambio propio tampoco hace que lleguen otra vez, y sube la versión", async () => {
  const { world, vistos, open } = setUp(entry("karin"));
  await open();
  await vistos.mark(enJkanime("bleach"), 3);
  await vistos.rate(enJkanime("bleach"), 4);
  await vistos.remove(enJkanime("karin"));
  expect(vistos.getState()).toEqual({ vistos: [entry("bleach")], version: 10, failed: false });
  vistos.sessionChecked({ offline: false });
  await vistos.loaded();
  expect(world.sent).toBe(1);
});

test("si a la vez cambió algo otro Dispositivo, el cambio propio lo trae", async () => {
  const { world, vistos, open } = setUp(entry("karin", 2));
  await open();
  world.marked = [entry("toriko"), entry("karin", 2)];
  world.version++;
  await vistos.rate(enJkanime("karin"), 5);
  await vistos.loaded();
  expect(vistos.getState()).toEqual({
    ...{ vistos: [entry("toriko"), entry("karin", 5)], version: 9, failed: false },
  });
});

const primera: TandaDeVistosQuery = { orden: "az", calificaciones: [], tipos: [], cuantos: 20 };

test("una tanda se pide con su orden, sus filtros y desde dónde", async () => {
  const { world, vistos, open } = setUp(entry("karin"));
  await open();
  const tanda = { version: 7, vistos: [], siguen: 0 };
  world.tanda = () => Response.json(tanda);
  expect(await vistos.tanda(primera)).toEqual({ status: "read", tanda });
  await vistos.tanda({
    ...{ orden: "marked", calificaciones: ["five", "less"], tipos: ["movie"], cuantos: 40 },
    ...{ despues: enJkanime("karin"), version: 7 },
  });
  expect(world.requests.slice(1)).toEqual([
    "GET /vistos/tanda?orden=az&cuantos=20",
    "GET /vistos/tanda?orden=marked&cuantos=40&calificaciones=five,less&tipos=movie&despues=jkanime/karin&version=7",
  ]);
});

test("una tanda dice si falló o si algo cambió, y si es más nueva pone al día lo que se sabe de todos", async () => {
  const { world, vistos, open } = setUp(entry("karin"));
  vi.spyOn(console, "error").mockImplementation(() => {});
  await open();
  expect(await vistos.tanda(primera)).toEqual({ status: "failed" });
  world.tanda = () => new Response(null, { status: 409 });
  expect(await vistos.tanda(primera)).toEqual({ status: "changed" });

  world.marked = [entry("bleach")];
  world.version++;
  world.tanda = () => Response.json({ version: 8, vistos: [], siguen: 0 });
  await vistos.tanda(primera);
  await vistos.loaded();
  expect(vistos.getState()).toMatchObject({ vistos: [entry("bleach")], version: 8 });
});
