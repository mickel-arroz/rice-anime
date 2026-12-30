import {
  type FichaDeAnime,
  type FichaRef,
  type FichasDeAnime,
  jkanime,
  revisionPauseMs,
  sitiosActivos,
} from "@rice-anime/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SitioReading } from "../../shared/sitios.ts";
import type { ReadOptions } from "../sitios/browser.ts";
import { animeLeido } from "../testing.ts";
import { SitioUnresponsiveError } from "./episodio-en-sitios.ts";
import { createFindFicha } from "./ficha-en-sitio.ts";
import { TransientEnlaceError } from "./servidor-http.ts";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const enAnimeav1: FichaRef = { sitio: "animeav1", slug: "karin" };
const enJkanime: FichaRef = { sitio: "jkanime", slug: "karin-tv" };
const episodio = { ...enAnimeav1, title: "Karin", number: 1, startEpisodio: 1 };

const fichaOf = (slug: string) => ({
  ...{ slug, title: "Karin", imageUrl: null, isListed: true, episodios: null },
});
const leida = {
  ...{ title: "Karin", imageUrl: null, description: null, tipo: null, estado: null },
  ...{ episodios: [{ number: 1 }], listed: { count: 1, last: 1 } },
};

/** Un Anime que está en AnimeAV1, y lo que sabe la API de jkanime. */
function setUp(deJkanime: Partial<FichaDeAnime> = {}) {
  const world = {
    activos: sitiosActivos,
    /** Las que ya se conocen aquí. */
    known: [enAnimeav1],
    deJkanime: { sitio: "jkanime", estado: "pending", ficha: null, ...deJkanime } as FichaDeAnime,
    /** Las suyas de Sitios apagados. Entonces la API no dice nada de esos Sitios. */
    apagadas: undefined as FichasDeAnime["apagadas"],
    isJkanimeApagado: false,
    apiFails: false,
    /** Lo que da jkanime por su slug. */
    fichas: { karin: leida } as Record<string, typeof leida>,
    /** Lo que responde en vez de la página. */
    fail: null as Exclude<SitioReading<never>["status"], "read"> | null,
    /** Lo que decide la API al buscarla. */
    result: "paired",
    visits: [] as string[],
    options: [] as ReadOptions[],
    onSearched: vi.fn(),
  };
  const visit = async <T>(page: string, value: T, options: ReadOptions) => {
    world.visits.push(page);
    world.options.push(options);
    return world.fail
      ? { status: world.fail }
      : ({ status: "read", value } satisfies SitioReading<T>);
  };
  const findFicha = createFindFicha({
    request: async (path, init) => {
      if (init?.method !== "PUT") throw new Error(`Petición inesperada: ${path}`);
      if (!path.startsWith("/emparejamientos/")) return new Response(null, { status: 204 });
      const { found, slug } = JSON.parse(String(init.body));
      const result = found === "one" ? world.result : found === "none" ? "missing" : "unclear";
      if (result === "paired") world.deJkanime = { ...world.deJkanime, ficha: fichaOf(slug) };
      return Response.json({ result });
    },
    reader: {
      readAnime: ({ slug }, options) => {
        const ficha = world.fichas[slug];
        return visit(slug, ficha ? animeLeido(ficha) : null, options);
      },
      readBusqueda: (_sitio, text, options) => visit(`¿${text}?`, [], options),
    },
    getActivos: () => world.activos,
    fichasOf: () => world.known,
    getFichas: async () =>
      world.apiFails
        ? null
        : {
            episodios: [],
            apagadas: world.apagadas,
            sitios: [
              ...(world.apagadas
                ? []
                : [{ sitio: "animeav1", estado: "own", ficha: fichaOf("karin") } as const]),
              ...(world.isJkanimeApagado ? [] : [world.deJkanime]),
            ],
          },
    onSearched: world.onSearched,
  });
  const { signal } = new AbortController();
  return { world, find: (sitio: "animeav1" | "jkanime") => findFicha(episodio, sitio, signal) };
}

test("la que ya se conoce no se pregunta a nadie", async () => {
  const { world, find } = setUp();
  world.apiFails = true;
  world.known = [enAnimeav1, enJkanime];
  expect(await find("jkanime")).toEqual({ status: "found", ficha: enJkanime });
  expect(world.visits).toEqual([]);
});

test("en AnimeAV1 no se busca desde las Descargas", async () => {
  const { world, find } = setUp();
  world.known = [enJkanime];
  expect(await find("animeav1")).toEqual({ status: "missing" });
  expect(world.visits).toEqual([]);
});

test("en el principal se busca si el Anime no tiene Ficha en ningún otro Sitio activo", async () => {
  const { world, find } = setUp();
  world.activos = [jkanime];
  expect(await find("jkanime")).toMatchObject({ status: "found" });
  expect(world.visits).toEqual(["karin"]);
});

test("si solo tiene la de un Sitio apagado, se busca con el título de esa", async () => {
  const { world, find } = setUp();
  world.activos = [jkanime];
  world.apagadas = [{ ...enAnimeav1, title: "Karin" }];
  expect(await find("jkanime")).toMatchObject({ status: "found" });
  expect(world.visits).toEqual(["karin"]);
});

test("en jkanime se busca la primera vez que hace falta, sin pedir la verificación", async () => {
  const { world, find } = setUp();
  expect(await find("jkanime")).toEqual({
    status: "found",
    ficha: { sitio: "jkanime", slug: "karin" },
  });
  expect(world.visits).toEqual(["karin"]);
  expect(world.options).toMatchObject([{ whenAsked: "skip" }]);
  expect(world.onSearched).toHaveBeenCalledWith("paired");
});

test("entre una página y otra hay una pausa", async () => {
  const { world, find } = setUp();
  world.fichas = {};
  const found = find("jkanime");
  await vi.advanceTimersByTimeAsync(revisionPauseMs - 1);
  expect(world.visits).toEqual(["karin"]);
  await vi.advanceTimersByTimeAsync(1);
  expect(world.visits).toEqual(["karin", "¿Karin?"]);
  expect(await found).toEqual({ status: "missing" });
});

test("si la API no lo ve claro, hay que elegirla", async () => {
  const { world, find } = setUp();
  world.result = "unclear";
  expect(await find("jkanime")).toEqual({ status: "unclear" });
});

test.each<[string, Partial<FichaDeAnime>, string]>([
  ["ya se buscó y no estaba", { estado: "missing" }, "missing"],
  ["ya se buscó y es dudosa", { estado: "unclear" }, "unclear"],
  ["el Usuario dijo que no está", { estado: "none" }, "missing"],
  // Lo que decidió no se vuelve a buscar.
  ["el Usuario dijo que no está, hace Episodios", { estado: "none", isOutdated: true }, "missing"],
])("si %s no se busca otra vez", async (_why, deJkanime, status) => {
  const { world, find } = setUp(deJkanime);
  expect(await find("jkanime")).toEqual({ status });
  expect(world.visits).toEqual([]);
});

test("se busca otra vez si no se encontró y desde entonces salió otro Episodio", async () => {
  const { world, find } = setUp({ estado: "missing", isOutdated: true });
  expect(await find("jkanime")).toMatchObject({ status: "found" });
  expect(world.visits).toEqual(["karin"]);
});

test("la que emparejó otro Usuario ya vale", async () => {
  const { world, find } = setUp({ estado: "paired", ficha: fichaOf("karin-tv") });
  expect(await find("jkanime")).toEqual({ status: "found", ficha: enJkanime });
  expect(world.visits).toEqual([]);
});

test("si no se pudo buscar dice por qué, y nada queda buscado", async () => {
  const { world, find } = setUp();
  world.fail = "verification";
  expect(await find("jkanime")).toEqual({ status: "verification" });
  world.fail = "changed";
  expect(await find("jkanime")).toEqual({ status: "changed" });
  world.fail = "unresponsive";
  await expect(find("jkanime")).rejects.toBeInstanceOf(SitioUnresponsiveError);
  world.apiFails = true;
  await expect(find("jkanime")).rejects.toBeInstanceOf(TransientEnlaceError);
  expect(world.onSearched).not.toHaveBeenCalled();
});

test("si la API ya no habla de ese Sitio es que se apagó: ahí no está, y no se busca", async () => {
  const { world, find } = setUp();
  // La app todavía tiene la lista de antes.
  world.isJkanimeApagado = true;
  expect(await find("jkanime")).toEqual({ status: "missing" });
  expect(world.visits).toEqual([]);
});
