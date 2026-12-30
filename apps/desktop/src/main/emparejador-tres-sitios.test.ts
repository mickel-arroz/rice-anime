import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  animeav1,
  type EmparejamientoRequest,
  type FichaRef,
  jkanime,
  type Seguimiento,
  type Sitio,
  type SitioId,
} from "@rice-anime/shared";
import { tercerSitio } from "@rice-anime/shared/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { NoDisponible, SitioReading } from "../shared/sitios.ts";
import { createEmparejador } from "./emparejador.ts";
import { animeLeido, sitiosCon } from "./testing.ts";

/*
 * Con tres Sitios activos: qué se busca en los que van después del primero, y cuándo.
 */

vi.mock(import("@rice-anime/shared/sitios"), async (original) =>
  (await import("@rice-anime/shared/testing")).conTercerSitio(original),
);

const minute = 60 * 1000;
const [a, f, j] = [animeav1.id, tercerSitio.id, jkanime.id] as const;
const todos = [animeav1, tercerSitio, jkanime];
const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "paso-"));
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await rm(dir, { recursive: true });
});

/**
 * Lo que sigue el Usuario, con los Sitios en que se sabe que está. `tienen` son los Animes que hay de verdad en cada
 * Sitio, y `caidos`, por qué no se puede usar alguno.
 */
async function open(
  seguidos: Record<string, SitioId[]>,
  tienen: Partial<Record<SitioId, string[]>> = {},
  caidos: Partial<Record<SitioId, NoDisponible>> = {},
  activos: readonly Sitio[] = todos,
  vistos: Record<string, SitioId[]> = {},
) {
  const isVisto = (slug: string) => slug in vistos;
  const fichas = new Map(
    Object.entries({ ...seguidos, ...vistos }).map(([slug, ids]) => [slug, [...ids]]),
  );
  const inSitios = (sitios: readonly Sitio[], slug: string): FichaRef[] =>
    sitios
      .filter(({ id }) => fichas.get(slug)?.includes(id))
      .map(({ id }) => ({ sitio: id, slug }));
  /** Como la API: las de Sitios apagados, solo si no tiene otra. */
  const refsOf = (slug: string): FichaRef[] => {
    const activas = inSitios(world.activos, slug);
    return activas.length > 0 ? activas : inSitios(todos, slug);
  };
  const missing = new Set<string>();
  const world = {
    /** Las Fichas que se abrieron, y las que se pidieron a la API. */
    visits: [] as string[],
    requests: [] as string[],
    /** Los Sitios activos ahora, y lo que pasa en cada visita. */
    activos,
    onVisit: () => {},
    caidos,
    /** Los que lo estaban, y nada dice todavía si volvieron. */
    porComprobar: {} as Partial<Record<SitioId, "unresponsive" | "changed">>,
    refsOf,
    seguir(slug: string, ids: SitioId[]) {
      seguidos[slug] = ids;
      fichas.set(slug, [...ids]);
    },
  };
  const visit = async <T>(what: string, sitio: SitioId, value: T): Promise<SitioReading<T>> => {
    world.visits.push(what);
    world.onVisit();
    const why = world.caidos[sitio];
    return why ? { status: why } : { status: "read", value };
  };
  const request = async (path: string, init?: RequestInit) => {
    world.requests.push(path);
    const [, faltan, soloVistos] = /^\/emparejamientos\/faltan\/(\w+)(\/vistos)?$/.exec(path) ?? [];
    if (faltan)
      return Response.json(
        [...fichas]
          .filter(([slug]) => isVisto(slug) === (soloVistos !== undefined))
          .filter(([slug, ids]) => !ids.includes(faltan as SitioId) && !missing.has(faltan + slug))
          .map(([slug, [sitio]]) => ({ sitio, slug, title: slug })),
      );
    if (path.startsWith("/fichas/")) return new Response(null, { status: 204 });
    const [, slug = "", otro] = /^\/emparejamientos\/\w+\/(.+)\/(\w+)$/.exec(path) ?? [];
    const { found }: EmparejamientoRequest = JSON.parse(String(init?.body));
    if (found === "one") fichas.get(slug)?.push(otro as SitioId);
    else missing.add(otro + slug);
    return Response.json({ result: found === "one" ? "paired" : "missing" });
  };
  const conFichas = (slugs: string[]) =>
    slugs.map((slug) => ({ fichas: refsOf(slug) }) as Seguimiento);
  const getSeguidos = () => conFichas(Object.keys(seguidos));
  const onSearchedSinSitio = vi.fn();
  const emparejador = createEmparejador({
    request,
    getActivos: () => world.activos,
    getConocidos: async () => getSeguidos(),
    getSeguidos: async () => {
      world.requests.push("/seguimientos");
      return getSeguidos();
    },
    reader: {
      readAnime: ({ sitio, slug }) => {
        const leida = { title: slug, imageUrl: null, description: null, tipo: null, estado: null };
        const listed = { count: 1, last: 1 };
        const ficha = { ...leida, episodios: [{ number: 1 }], listed };
        const isThere = tienen[sitio]?.includes(slug);
        return visit(`${sitio}: ${slug}`, sitio, isThere ? animeLeido(ficha) : null);
      },
      readBusqueda: (sitio, text) => visit(`${sitio}: ¿${text}?`, sitio, []),
      readInicio: (sitio) => visit(`${sitio}: inicio`, sitio, { ultimos: [], nuevos: [] }),
    },
    isBusy: () => false,
    getSitios: () =>
      sitiosCon(
        (id) => world.caidos[id],
        (id) => world.porComprobar[id],
      ),
    file: join(dir, "paso.json"),
    getVistos: async () => conFichas(Object.keys(vistos)),
    onSearched: () => {},
    onSearchedSinSitio,
    onChange: () => {},
  });
  emparejador.sessionChecked({ offline: false });
  await advance(minute);
  return { world, emparejador, onSearchedSinSitio };
}

test("con todos bien no se busca de antemano en los que van después, ni se pregunta por ellos", async () => {
  const { world, emparejador } = await open(
    { karin: [a], bleach: [a, j] },
    { [f]: ["karin", "bleach"], [j]: ["karin"] },
  );
  emparejador.revisionCompleted();
  await advance(60 * minute);

  expect(world.visits).toEqual([]);
  expect(new Set(world.requests)).toEqual(new Set([`/emparejamientos/faltan/${a}`]));
});

test("al caer el primero, lo que solo estaba ahí se busca en el siguiente, y después en el otro", async () => {
  const { world, emparejador } = await open(
    { karin: [a], bleach: [a], toriko: [a, j] },
    { [f]: ["karin"], [j]: ["bleach"] },
  );
  world.caidos[a] = "unresponsive";
  emparejador.sitiosChanged();
  await advance(2 * minute);

  expect(world.visits).toEqual([
    ...[`${f}: karin`, `${f}: bleach`, `${f}: ¿bleach?`],
    // El que ya apareció no se busca más, y Toriko nunca hizo falta.
    `${j}: bleach`,
  ]);
  expect(world.refsOf("karin").map(({ sitio }) => sitio)).toEqual([a, f]);
  expect(world.refsOf("bleach").map(({ sitio }) => sitio)).toEqual([a, j]);
});

test("si también falla el siguiente, se busca en el que va después", async () => {
  const { world } = await open(
    { karin: [a] },
    { [f]: ["karin"], [j]: ["karin"] },
    { [a]: "unresponsive", [f]: "changed" },
  );

  expect(world.visits).toEqual([`${j}: karin`]);
});

test("si vuelve el primero mientras busca, lo deja", async () => {
  const { world, emparejador } = await open({ karin: [a], bleach: [a] }, { [f]: ["karin"] });
  world.caidos[a] = "unresponsive";
  emparejador.sitiosChanged();
  await advance(5 * 1000);
  world.caidos = {};
  emparejador.sitiosChanged();
  await advance(30 * minute);

  expect(world.visits).toEqual([`${f}: karin`]);
});

test("si a su Sitio solo le falta la verificación, no se busca en otro que no sea el primero", async () => {
  const { world } = await open(
    { karin: [j] },
    { [f]: ["karin"] },
    { [j]: "verification", [a]: "unresponsive" },
  );

  expect(world.visits).toEqual([]);
});

test("con uno que pide la verificación no se busca, y al pasarla sí", async () => {
  const { world, emparejador } = await open(
    { karin: [a] },
    { [j]: ["karin"] },
    { [a]: "unresponsive", [j]: "verification" },
  );
  expect(world.visits).toEqual([`${f}: karin`, `${f}: ¿karin?`]);

  world.caidos = { [a]: "unresponsive" };
  emparejador.sitiosChanged();
  await advance(minute);
  expect(world.visits.slice(2)).toEqual([`${j}: karin`]);
});

test("lo que solo estaba en un Sitio apagado se busca en los demás, por orden, sin que caiga ninguno", async () => {
  const { world } = await open(
    { karin: [a], bleach: [a], toriko: [a, j], naruto: [f] },
    { [f]: ["karin"], [j]: ["karin", "bleach", "naruto"] },
    {},
    [tercerSitio, jkanime],
  );
  await advance(10 * minute);

  expect(world.visits.filter((one) => one.startsWith(a))).toEqual([]);
  // El primero que queda se mira para todo, como siempre.
  expect(world.refsOf("karin")).toEqual([{ sitio: f, slug: "karin" }]);
  expect(world.refsOf("bleach")).toEqual([{ sitio: j, slug: "bleach" }]);
  // Estos ya tenían otro: en el que va después no se buscan.
  expect(world.visits).not.toContain(`${j}: karin`);
  expect(world.visits).not.toContain(`${j}: naruto`);
});

test("si se apaga con la app abierta se busca enseguida, y con su Ficha de vuelta ya no", async () => {
  const { world, emparejador } = await open({ karin: [f] }, { [j]: ["karin"] });
  // En el primero no está.
  expect(world.visits.every((one) => one.startsWith(a))).toBe(true);
  world.visits.length = 0;

  world.activos = [animeav1, jkanime];
  emparejador.sitiosChanged();
  await advance(minute);
  expect(world.visits).toEqual([`${j}: karin`]);
  expect(world.refsOf("karin")).toEqual([{ sitio: j, slug: "karin" }]);

  world.visits.length = 0;
  world.activos = todos;
  emparejador.sitiosChanged();
  await advance(10 * minute);
  expect(world.visits).toEqual([]);
  expect(world.refsOf("karin")).toHaveLength(2);
});

test.each([
  ["AnimeAV1", [animeav1], a],
  ["AnimeFLV", [tercerSitio], f],
  ["jkanime", [jkanime], j],
] as const)("solo con %s activo, nada más se visita ese", async (_name, activos, unico) => {
  const { world } = await open(
    { karin: [a], bleach: [f], toriko: [j] },
    { [a]: ["karin", "bleach", "toriko"], [f]: ["karin", "bleach"], [j]: ["karin", "bleach"] },
    {},
    activos,
  );
  await advance(10 * minute);
  expect(world.visits.length).toBeGreaterThan(0);
  expect(world.visits.every((one) => one.startsWith(`${unico}: `))).toBe(true);
});

test("si se apaga el Sitio en el que buscaba, no lo visita más y sigue en los que quedan", async () => {
  const seguidos: Record<string, SitioId[]> = { karin: [j], bleach: [j], toriko: [j] };
  const caidos = { [a]: "unresponsive" as const };
  const { world, emparejador } = await open(seguidos, { [f]: ["bleach"] }, caidos);
  expect(world.visits).toEqual([]);

  delete world.caidos[a];
  world.onVisit = () => {
    world.activos = [tercerSitio, jkanime];
  };
  emparejador.check();
  await advance(30 * minute);

  expect(world.visits.filter((one) => one.startsWith(a))).toEqual([`${a}: karin`]);
  expect(world.visits).toContain(`${f}: bleach`);
});

test("un Visto que se quedó sin Sitio se busca en todos los demás, después de lo que se sigue", async () => {
  const { world, onSearchedSinSitio } = await open(
    { karin: [j] },
    { [f]: ["naruto"] },
    {},
    [tercerSitio, jkanime],
    { bleach: [a], naruto: [a], toriko: [j] },
  );
  await advance(10 * minute);

  expect(world.visits).toEqual([
    ...[`${f}: karin`, `${f}: ¿karin?`],
    ...[`${f}: bleach`, `${f}: ¿bleach?`, `${f}: naruto`],
    // El que ya apareció no se busca más, y Toriko nunca hizo falta.
    ...[`${j}: bleach`, `${j}: ¿bleach?`],
  ]);
  expect(world.refsOf("naruto")).toEqual([{ sitio: f, slug: "naruto" }]);
  // La lista de Vistos puede ser larga: se vuelve a pedir una vez, y no por cada uno.
  expect(onSearchedSinSitio).toHaveBeenCalledOnce();
});

test("al caer el único Sitio de un Visto se busca también, y con todos bien no se pregunta por ninguno", async () => {
  const { world, emparejador, onSearchedSinSitio } = await open({}, {}, {}, todos, {
    bleach: [a],
  });
  expect(world.requests.filter((path) => path.endsWith("/vistos"))).toEqual([]);

  world.caidos[a] = "unresponsive";
  emparejador.sitiosChanged();
  await advance(2 * minute);
  expect(world.visits).toEqual([
    ...[`${f}: bleach`, `${f}: ¿bleach?`],
    ...[`${j}: bleach`, `${j}: ¿bleach?`],
  ]);
  expect(onSearchedSinSitio).toHaveBeenCalledOnce();
});

test("si vuelve el Sitio de un Visto mientras lo busca, lo deja", async () => {
  const caidos = { [a]: "unresponsive" as const };
  const { world } = await open({}, {}, caidos, todos, { bleach: [a], naruto: [a] });
  world.visits.length = 0;
  delete world.caidos[a];
  await advance(10 * minute);
  expect(world.visits.length).toBeLessThan(2);
});

test.each([
  ["seguido", { karin: [a] }, {}],
  ["Visto", {}, { karin: [a] }],
] as [string, Record<string, SitioId[]>, Record<string, SitioId[]>][])(
  "con el Sitio de un %s apagado, se busca en otro en cuanto ese vuelve, aunque no quede ninguno caído",
  async (_name, seguidos, vistos) => {
    for (const why of ["verification", "unresponsive"] as const) {
      const { world, emparejador } = await open(
        seguidos,
        { [j]: ["karin"] },
        { [j]: why },
        [tercerSitio, jkanime],
        vistos,
      );
      await advance(5 * minute);
      world.visits.length = 0;
      delete world.caidos[j];
      emparejador.sitiosChanged();
      await advance(minute);
      expect(world.visits).toEqual([`${j}: karin`]);
      emparejador.dispose();
      await rm(join(dir, "paso.json"), { force: true });
    }
  },
);

test("con todos bien y sin nada apagado, que vuelva uno no hace preguntar nada", async () => {
  const { world, emparejador } = await open({ karin: [a] }, {}, { [j]: "unresponsive" }, todos, {
    bleach: [a],
  });
  const { length } = world.requests;
  delete world.caidos[j];
  emparejador.sitiosChanged();
  await advance(minute);
  expect(world.requests).toHaveLength(length);
});

test.each<[string, Partial<Record<SitioId, NoDisponible>>, readonly Sitio[]]>([
  ["apagado", {}, [tercerSitio, jkanime]],
  ["caído", { [a]: "unresponsive" }, todos],
])(
  "lo que se sigue mientras busca muchos Vistos no espera a que acaben, con el suyo %s",
  async (_name, caidos, activos) => {
    const muchos = Array.from({ length: 100 }, (_, index) => `visto-${index}`);
    const seguidos: Record<string, SitioId[]> = {};
    const { world, emparejador } = await open(
      seguidos,
      { [f]: ["karin"] },
      caidos,
      activos,
      Object.fromEntries(muchos.map((slug) => [slug, [a] as SitioId[]])),
    );
    expect(world.visits.length).toBeGreaterThan(0);

    world.seguir("karin", [a]);
    emparejador.check();
    await advance(minute);
    expect(world.visits).toContain(`${f}: karin`);
    // Los Vistos siguen donde iban, y ninguno se repite.
    await advance(60 * minute);
    expect(world.visits).toContain(`${j}: visto-99`);
    expect(new Set(world.visits).size).toBe(world.visits.length);
  },
);

test("uno que estaba caído sigue contando así mientras nada diga que volvió", async () => {
  const { world, emparejador } = await open({ karin: [f] }, { [j]: ["karin"] });
  world.visits.length = 0;
  world.porComprobar[f] = "unresponsive";
  emparejador.check();
  await advance(minute);
  expect(world.visits).toEqual([`${j}: karin`]);
});
