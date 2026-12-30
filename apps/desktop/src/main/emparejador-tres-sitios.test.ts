import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  animeav1,
  type EmparejamientoRequest,
  type FichaRef,
  jkanime,
  type Seguimiento,
  type SitioId,
} from "@rice-anime/shared";
import { tercerSitio } from "@rice-anime/shared/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { NoDisponible, SitioReading } from "../shared/sitios.ts";
import { createEmparejador } from "./emparejador.ts";
import { animeLeido } from "./testing.ts";

/*
 * Con tres Sitios activos: qué se busca en los que van después del primero, y cuándo.
 */

vi.mock(import("@rice-anime/shared/sitios"), async (original) =>
  (await import("@rice-anime/shared/testing")).conTercerSitio(original),
);

const minute = 60 * 1000;
const [a, f, j] = [animeav1.id, tercerSitio.id, jkanime.id] as const;
const activos = [animeav1, tercerSitio, jkanime];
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
) {
  const fichas = new Map(Object.entries(seguidos).map(([slug, ids]) => [slug, [...ids]]));
  const refsOf = (slug: string): FichaRef[] =>
    activos
      .filter(({ id }) => fichas.get(slug)?.includes(id))
      .map(({ id }) => ({ sitio: id, slug }));
  const missing = new Set<string>();
  const world = {
    /** Las Fichas que se abrieron, y las que se pidieron a la API. */
    visits: [] as string[],
    requests: [] as string[],
    /** Los Sitios activos ahora, y lo que pasa en cada visita. */
    activos,
    onVisit: () => {},
    caidos,
    refsOf,
  };
  const visit = async <T>(what: string, sitio: SitioId, value: T): Promise<SitioReading<T>> => {
    world.visits.push(what);
    world.onVisit();
    const why = world.caidos[sitio];
    return why ? { status: why } : { status: "read", value };
  };
  const request = async (path: string, init?: RequestInit) => {
    world.requests.push(path);
    const [, faltan] = /^\/emparejamientos\/faltan\/(\w+)$/.exec(path) ?? [];
    if (faltan)
      return Response.json(
        [...fichas]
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
  const emparejador = createEmparejador({
    request,
    getActivos: () => world.activos,
    getSeguidos: async () => {
      world.requests.push("/seguimientos");
      return [...fichas.keys()].map((slug) => ({ fichas: refsOf(slug) }) as Seguimiento);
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
    whyUnavailable: (id) => world.caidos[id] ?? null,
    file: join(dir, "paso.json"),
    onSearched: () => {},
    onChange: () => {},
  });
  emparejador.sessionChecked({ offline: false });
  await advance(minute);
  return { world, emparejador };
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
