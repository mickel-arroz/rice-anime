import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type EmparejamientoRequest,
  type FichaPorEmparejar,
  type FichaRef,
  type FichaUpload,
  fichaKey,
} from "@rice-anime/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { PasoState } from "../shared/emparejador.ts";
import type { AnimeEncontrado, SitioReading } from "../shared/sitios.ts";
import { createEmparejador } from "./emparejador.ts";
import { animeLeido, enJkanime, getActivosDeLaApp, sitiosCon } from "./testing.ts";

const second = 1000;
const minute = 60 * second;
const hour = 60 * minute;
const start = Date.parse("2026-12-24T10:00:00.000Z");
const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** Una carpeta para cada test, con lo que la app guarda. */
let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "paso-"));
  vi.useFakeTimers({ now: start });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await rm(dir, { recursive: true });
});

/** Lo que se lee de una Ficha: su título y sus Episodios, del 1 al último. */
const leida = (title: string, last = 12): FichaUpload => ({
  ...{ title, imageUrl: null, description: null, tipo: null, estado: null },
  episodios: Array.from({ length: last }, (_, index) => ({ number: index + 1 })),
  listed: { count: last, last },
});
/** Cómo se anota la visita al inicio de AnimeAV1. */
const inicio = "(inicio)";
const encontrado = (slug: string, title: string): AnimeEncontrado => ({
  ...{ sitio: "animeav1", slug, title, imageUrl: null },
});

/**
 * La API con lo que se sigue en jkanime, y AnimeAV1 con sus Fichas. La API acepta cualquier candidato
 * que no esté en `unclear`: cuándo lo es lo decide ella, y tiene sus propios tests.
 */
function createWorld(...titles: string[]) {
  const followed: FichaPorEmparejar[] = titles.map((title) => ({
    ...enJkanime(title.toLowerCase().replaceAll(" ", "-")),
    title,
  }));
  const world = {
    followed,
    /** Las Fichas de AnimeAV1, por slug. */
    fichas: {} as Record<string, FichaUpload>,
    /** Lo que da cada búsqueda por título. */
    results: {} as Record<string, AnimeEncontrado[]>,
    unclear: [] as string[],
    /** Cómo quedó cada una. */
    searched: {} as Record<string, string>,
    /** Cada visita a AnimeAV1, con el segundo en que empezó. */
    visits: [] as [number, string][],
    /** Lo que responde AnimeAV1 en vez de la página. */
    fail: null as Exclude<SitioReading<never>["status"], "read"> | null,
    /** Las páginas que fallan ellas solas. */
    broken: {} as Record<string, Exclude<SitioReading<never>["status"], "read">>,
    /** Se sabe que AnimeAV1 entero no se puede leer. */
    isDown: false,
    apiFails: false,
    isBusy: false,
    saved: [] as string[],
    file: join(dir, "paso.json"),
    /** Lo que se visitó, sin la hora. */
    pages: () => world.visits.map(([, page]) => page),
    /** Otro Usuario ya lo emparejó. */
    pair: (title: string) => {
      world.searched[fichaKey(find(title))] = "paired";
    },
  };
  const find = (title: string) => {
    const found = followed.find((one) => one.title === title);
    if (!found) throw new Error(`No sigue ${title}`);
    return found;
  };
  const visit = async <T>(page: string, value: T): Promise<SitioReading<T>> => {
    world.visits.push([(Date.now() - start) / second, page]);
    const failure = world.fail ?? world.broken[page];
    return failure ? { status: failure } : { status: "read", value };
  };
  const request = async (path: string, init?: RequestInit) => {
    if (world.apiFails) throw new Error("Sin conexión");
    if (path === "/emparejamientos/faltan/animeav1")
      return Response.json(world.followed.filter((one) => !world.searched[fichaKey(one)]));
    if (path === "/seguimientos")
      return Response.json(
        world.followed.map(({ title, ...ficha }) => {
          const isPaired = world.searched[fichaKey(ficha)] === "paired";
          const enAnimeav1: FichaRef = { sitio: "animeav1", slug: ficha.slug };
          const fichas = isPaired ? [enAnimeav1, ficha] : [ficha];
          return {
            ...{ ...fichas[0], fichas, title, imageUrl: null, isSoloEnRespaldo: false },
            ...{ startEpisodio: 1, createdAt: new Date(start).toISOString() },
            ...{ lastEpisodio: null, recentEpisodios: [] },
          };
        }),
      );
    if (path.startsWith("/fichas/animeav1/")) {
      world.saved.push(path.slice("/fichas/animeav1/".length));
      return new Response(null, { status: 204 });
    }
    const key = /^\/emparejamientos\/(jkanime\/[^/]+)\/animeav1$/.exec(path)?.[1];
    if (!key) throw new Error(`Petición inesperada: ${path}`);
    const body: EmparejamientoRequest = JSON.parse(String(init?.body));
    const candidate = body.found === "one" ? body.slug : null;
    // Primero se guarda lo leído: la API lo comprueba con lo que hay en el Catálogo.
    if (candidate) expect(world.saved).toContain(candidate);
    const results = { none: "missing", unclear: "unclear", one: "paired" } as const;
    const isUnclear = candidate !== null && world.unclear.includes(candidate);
    const result = isUnclear ? "unclear" : results[body.found];
    world.searched[key] = result;
    return Response.json({ result });
  };
  /** Abre la app: cada vez empieza de nuevo, con lo que haya en el disco y en la API. */
  const open = async ({ offline = false } = {}) => {
    const states: PasoState[] = [];
    const onSearched = vi.fn();
    const emparejador = createEmparejador({
      request,
      getActivos: getActivosDeLaApp,
      getSeguidos: async () => (await request("/seguimientos")).json(),
      getConocidos: async () => null,
      getVistos: async () => null,
      onSearchedSinSitio: () => {},
      reader: {
        readAnime: ({ slug }) => {
          const ficha = world.fichas[slug];
          return visit(slug, ficha ? animeLeido(ficha) : null);
        },
        readBusqueda: (_sitio, text) => visit(`¿${text}?`, world.results[text] ?? []),
        readInicio: () => visit(inicio, { ultimos: [], nuevos: [] }),
      },
      isBusy: () => world.isBusy,
      getSitios: () => sitiosCon(() => (world.isDown ? "unresponsive" : null)),
      file: world.file,
      onSearched,
      onChange: (state) => states.push(state),
    });
    emparejador.sessionChecked({ offline });
    await advance(0);
    return { emparejador, states, onSearched };
  };
  return { world, open };
}

test("busca uno a uno, con pausas, primero por el mismo slug y después por el título", async () => {
  const { world, open } = createWorld("Karin", "Bleach", "Toriko");
  world.fichas = { karin: leida("Chibi Vampire"), "bleach-tv": leida("Bleach") };
  world.results = { Bleach: [encontrado("bleach-tv", "BLEACH"), encontrado("otro", "Bleach 2")] };

  const { emparejador, states, onSearched } = await open();
  await advance(minute);

  expect(world.visits).toEqual([
    [4, "karin"],
    [8, "bleach"],
    [12, "¿Bleach?"],
    [16, "bleach-tv"],
    [20, "toriko"],
    [24, "¿Toriko?"],
  ]);
  expect(world.searched).toEqual({
    "jkanime/karin": "paired",
    "jkanime/bleach": "paired",
    "jkanime/toriko": "missing",
  });
  expect(onSearched.mock.calls).toEqual([["paired"], ["paired"], ["missing"]]);
  expect(states).toEqual([
    { status: "running", done: 0, total: 3 },
    { status: "running", done: 1, total: 3 },
    { status: "running", done: 2, total: 3 },
    { status: "finished", passed: 2, siguen: ["Toriko"] },
  ]);
  expect(emparejador.getState()).toEqual(states.at(-1));
});

test("con más de un candidato, o si puede haber más en otra página, no propone ninguno", async () => {
  const { world, open } = createWorld("Karin", "Bleach", "Naruto");
  world.fichas = { a: leida("Karin"), b: leida("Karin"), n0: leida("Naruto") };
  const llena = (slug: string, title: string) =>
    Array.from({ length: 20 }, (_, index) => encontrado(`${slug}${index}`, `${title} ${index}`));
  world.results = {
    Karin: [encontrado("a", "Karin"), encontrado("b", "karin")],
    Bleach: llena("b", "Bleach"),
    // Hay uno que se llama igual, y quizá otro en la siguiente.
    Naruto: [encontrado("n0", "Naruto"), ...llena("n", "Naruto").slice(1)],
  };

  await open();
  await advance(minute);

  expect(world.searched).toEqual({
    ...{ "jkanime/karin": "unclear", "jkanime/bleach": "unclear" },
    "jkanime/naruto": "unclear",
  });
  expect(world.saved).toEqual([]);
});

test("si el mismo slug está pero la API no lo ve claro, no busca otro por el título", async () => {
  const { world, open } = createWorld("Karin");
  world.fichas = { karin: leida("Karin", 500) };
  world.unclear = ["karin"];

  const { emparejador } = await open();
  await advance(minute);

  expect(world.pages()).toEqual(["karin"]);
  expect(emparejador.getState()).toEqual({ status: "finished", passed: 0, siguen: ["Karin"] });
});

test("si se cierra la app a la mitad, al abrirla sigue donde quedó", async () => {
  const { world, open } = createWorld("Karin", "Bleach", "Toriko");
  world.fichas = { karin: leida("Karin"), bleach: leida("Bleach"), toriko: leida("Toriko") };
  const { emparejador } = await open();
  await advance(5 * second);
  emparejador.dispose();
  await advance(minute);
  expect(world.pages()).toEqual(["karin"]);

  const { states } = await open();
  await advance(minute);

  expect(world.pages()).toEqual(["karin", "bleach", "toriko"]);
  expect(states).toEqual([
    { status: "running", done: 1, total: 3 },
    { status: "running", done: 2, total: 3 },
    { status: "finished", passed: 3, siguen: [] },
  ]);
});

test("lo que otro Usuario empareja mientras tanto no se vuelve a buscar, y cuenta como pasado", async () => {
  const { world, open } = createWorld("Karin", "Bleach");
  world.fichas = { karin: leida("Karin"), bleach: leida("Bleach") };
  const { emparejador } = await open();
  world.pair("Bleach");
  await advance(minute);

  expect(world.pages()).toEqual(["karin"]);
  expect(emparejador.getState()).toEqual({ status: "finished", passed: 2, siguen: [] });
});

test.each([
  ["unresponsive", ["karin", inicio]],
  ["verification", ["karin"]],
] as const)(
  "si AnimeAV1 falla (%s) se detiene, y lo intenta otra vez a los 15 minutos",
  async (fail, visited) => {
    const { world, open } = createWorld("Karin", "Bleach");
    world.fichas = { karin: leida("Karin"), bleach: leida("Bleach") };
    world.fail = fail;
    const { emparejador } = await open();
    await advance(10 * minute);
    // Comprobar la sesión no insiste antes de tiempo.
    emparejador.sessionChecked({ offline: false });
    await advance(minute);
    expect(world.pages()).toEqual(visited);
    expect(emparejador.getState()).toBeNull();

    world.fail = null;
    await advance(5 * minute);

    expect(world.pages()).toEqual([...visited, "karin", "bleach"]);
    expect(emparejador.getState()).toMatchObject({ status: "finished", passed: 2 });
  },
);

test("sin conexión con la API espera, y al volver sigue", async () => {
  const { world, open } = createWorld("Karin");
  world.fichas = { karin: leida("Karin") };
  world.apiFails = true;
  const { emparejador } = await open({ offline: true });
  await advance(minute);
  expect(world.visits).toEqual([]);

  world.apiFails = false;
  emparejador.sessionChecked({ offline: false });
  await advance(minute);

  expect(emparejador.getState()).toMatchObject({ status: "finished", passed: 1 });
});

test.each([
  ["no se entiende", "changed", ["karin", "bleach"]],
  ["no responde", "unresponsive", ["karin", inicio, "bleach"]],
] as const)(
  "una Ficha que %s no detiene a las demás, y se busca otra vez tras la siguiente Revisión",
  async (_case, failure, visited) => {
    const { world, open } = createWorld("Karin", "Bleach");
    world.fichas = { karin: leida("Karin"), bleach: leida("Bleach") };
    world.broken = { karin: failure };
    const { emparejador } = await open();
    await advance(minute);
    expect(emparejador.getState()).toEqual({ status: "finished", passed: 1, siguen: ["Karin"] });

    // Ni sola, ni porque se siga otro Anime.
    await advance(3 * 60 * minute);
    emparejador.check();
    await advance(minute);
    expect(world.pages()).toEqual(visited);

    world.broken = {};
    emparejador.revisionCompleted();
    await advance(minute);

    expect(world.pages()).toEqual([...visited, "karin"]);
    expect(world.searched["jkanime/karin"]).toBe("paired");
  },
);

test("una búsqueda por título que falla tampoco detiene a las demás", async () => {
  const { world, open } = createWorld("Karin", "Bleach");
  world.fichas = { bleach: leida("Bleach") };
  world.broken = { "¿Karin?": "unresponsive" };
  await open();
  await advance(hour);

  expect(world.pages()).toEqual(["karin", "¿Karin?", inicio, "bleach"]);
  expect(world.searched).toEqual({ "jkanime/bleach": "paired" });
});

test("lo que se pide mientras busca se mira al terminar", async () => {
  const { world, open } = createWorld("Karin", "Bleach");
  world.fichas = { karin: leida("Karin"), bleach: leida("Bleach") };
  world.broken = { karin: "changed" };
  const { emparejador } = await open();
  await advance(5 * second);
  world.broken = {};
  emparejador.revisionCompleted();
  await advance(minute);

  expect(world.searched).toEqual({ "jkanime/karin": "paired", "jkanime/bleach": "paired" });
});

test("si no se entiende ninguna, no da el paso por terminado", async () => {
  const { world, open } = createWorld("Karin", "Bleach");
  world.fail = "changed";

  const { emparejador } = await open();
  await advance(minute);

  expect(world.pages()).toEqual(["karin", "bleach"]);
  expect(emparejador.getState()).toBeNull();
});

test("si AnimeAV1 cambia a la mitad se detiene, y sigue cuando se puede leer", async () => {
  const { world, open } = createWorld("Karin", "Bleach", "Toriko");
  world.fichas = { karin: leida("Karin"), bleach: leida("Bleach"), toriko: leida("Toriko") };
  const { emparejador } = await open();
  await advance(5 * second);
  world.fail = "changed";
  await advance(4 * second);
  world.isDown = true;
  await advance(minute);

  // No da por terminado un paso del que no sabe nada.
  expect(world.pages()).toEqual(["karin", "bleach"]);
  expect(emparejador.getState()).toBeNull();

  Object.assign(world, { fail: null, isDown: false });
  await advance(16 * minute);
  expect(emparejador.getState()).toEqual({ status: "finished", passed: 3, siguen: [] });
});

test("no lee a la vez que la Revisión: espera a que termine", async () => {
  const { world, open } = createWorld("Karin");
  world.fichas = { karin: leida("Karin") };
  world.isBusy = true;
  await open();
  await advance(10 * minute);
  expect(world.visits).toEqual([]);

  world.isBusy = false;
  await advance(minute);

  expect(world.pages()).toEqual(["karin"]);
});

test("el resultado queda a la vista hasta que el Usuario lo lee, también si se reinicia la app", async () => {
  const { world, open } = createWorld("Karin");
  world.fichas = { karin: leida("Karin") };
  (await open()).emparejador.dispose();
  const first = await open();
  await advance(minute);
  first.emparejador.dispose();

  const { emparejador, states } = await open();
  expect(emparejador.getState()).toEqual({ status: "finished", passed: 1, siguen: [] });
  emparejador.dismiss();
  expect(states).toEqual([null]);

  expect((await open()).emparejador.getState()).toBeNull();
});

test("lo que se empieza a seguir después se busca sin decir nada", async () => {
  const { world, open } = createWorld("Karin");
  const { followed } = world;
  world.followed = [];
  world.fichas = { karin: leida("Karin") };
  const { emparejador, states, onSearched } = await open();
  await advance(minute);

  world.followed = followed;
  emparejador.check();
  await advance(minute);

  expect(onSearched.mock.calls).toEqual([["paired"]]);
  expect(states).toEqual([]);
});
