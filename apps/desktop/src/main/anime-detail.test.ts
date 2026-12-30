import {
  type EstadoDeAnime,
  type Ficha,
  type FichaUpload,
  fichaUpload,
  type TipoDeAnime,
} from "@rice-anime/shared";
import { expect, test, vi } from "vitest";
import type { AnimeDetail, AnimeEncontrado, SitioReading } from "../shared/sitios.ts";
import { createAnimeDetail } from "./anime-detail.ts";
import { createCatalogo } from "./catalogo.ts";
import type { AnimeLeido, RelacionadoLeido } from "./sitios/adapter.ts";
import type { Sitios } from "./sitios/sitios.ts";
import { animeLeido, enJkanime } from "./testing.ts";

const longAgo = "2026-01-01T00:00:00.000Z";
const now = "2026-12-23T10:00:00.000Z";
const metadata = { title: "Karin", imageUrl: null, description: "Una vampira." };
/** Lo mismo, como lo lee el Sitio. */
const leido = { ...metadata, tipo: null, estado: null };
const episodios = (...numbers: number[]) => numbers.map((number) => ({ number }));

type ReadOptions = Parameters<Sitios["readAnime"]>[1];

/** Una API y un lector de jkanime falsos, con el Catálogo de verdad entre ellos. */
function setUp({ saved }: { saved?: number[] } = {}) {
  const world = {
    saved: new Map<number, string>(saved?.map((number) => [number, longAgo])),
    metadata: (saved ? metadata : null) as Pick<Ficha, keyof typeof metadata> | null,
    tipo: undefined as TipoDeAnime | undefined,
    estado: undefined as EstadoDeAnime | undefined,
    /** Una API de antes no lo dice. */
    expected: null as Ficha["expected"],
    listed: saved ? { count: saved.length, last: saved.at(-1) ?? null } : null,
    offline: false,
    uploads: [] as FichaUpload[],
    /** Lo que se le pidió al lector. */
    reads: [] as ReadOptions[],
    read: async (_options: ReadOptions): Promise<SitioReading<AnimeLeido | null>> => ({
      status: "read",
      value: animeLeido({
        ...{ ...leido, episodios: episodios(1, 2, 6.5), listed: { count: 3, last: 6.5 } },
      }),
    }),
    details: [] as AnimeDetail[],
    /** Lo que se buscó en el Sitio, y lo que responde. */
    searches: [] as string[],
    search: async (): Promise<SitioReading<AnimeEncontrado[]>> => ({ status: "read", value: [] }),
  };
  /** La API, que valida lo que recibe con el contrato real. */
  const request = async (_path: string, init?: RequestInit) => {
    if (world.offline) throw new Error("Sin conexión");
    if (init?.method === "PUT") {
      const { listed, ...upload } = fichaUpload("jkanime").parse(JSON.parse(String(init.body)));
      world.uploads.push(upload);
      world.listed = listed ?? world.listed;
      world.metadata = metadata;
      for (const { number } of upload.episodios) {
        if (!world.saved.has(number)) world.saved.set(number, now);
      }
      return new Response(null, { status: 204 });
    }
    if (!world.metadata) return new Response(null, { status: 404 });
    const saved = [...world.saved].sort(([a], [b]) => a - b);
    return Response.json({
      ...enJkanime("karin"),
      ...world.metadata,
      ...{ tipo: world.tipo, estado: world.estado },
      updatedAt: now,
      ...{ listed: world.listed, expected: world.expected },
      episodios: saved.map(([number, detectedAt]) => ({ number, detectedAt })),
    } satisfies Ficha);
  };
  const detail = createAnimeDetail({
    catalogo: createCatalogo({ request, onEpisodiosSaved: () => {} }),
    reader: {
      readAnime: (_ficha, options) => {
        world.reads.push(options);
        return world.read(options);
      },
      readComplemento: (sitio, text) => {
        world.searches.push(`${sitio}: ${text}`);
        return world.search();
      },
    },
    onChange: (state) => world.details.push(state),
  });
  return { world, detail };
}

const listOf = ({ anime }: AnimeDetail) =>
  anime?.episodios.map(({ number, detectedAt }) => [number, detectedAt]);

test("al reintentar se lo dice al Sitio", async () => {
  const { world, detail } = setUp();
  await detail.open(enJkanime("karin"));
  await detail.open(enJkanime("karin"), { isRetry: true });
  expect(world.reads.map(({ isRetry }) => isRetry)).toEqual([undefined, true]);
});

test("un Anime sin guardar se lee completo, se muestra y se sube", async () => {
  const { world, detail } = setUp();

  await detail.open(enJkanime("karin"));

  expect(world.reads).toMatchObject([{ known: null }]);
  expect(world.uploads).toEqual([{ ...leido, episodios: episodios(1, 2, 6.5) }]);
  // Se ve en cuanto se lee; las fechas llegan después, porque las pone la API.
  expect(world.details.map(({ reading }) => reading)).toEqual(["read", "read"]);
  expect(world.details.map(listOf)).toEqual([
    [
      [1, null],
      [2, null],
      [6.5, null],
    ],
    [
      [1, now],
      [2, now],
      [6.5, now],
    ],
  ]);
});

test("mientras lee un Anime sin guardar, cuenta sus datos y por dónde va", async () => {
  const { world, detail } = setUp();
  const progress = { ...leido, generos: ["Drama"], read: 16, total: 40 };
  world.read = async ({ onProgress }) => {
    onProgress?.(progress);
    return { status: "unresponsive" };
  };

  await detail.open(enJkanime("karin"));

  expect(world.details).toEqual([
    {
      ficha: enJkanime("karin"),
      anime: null,
      progress,
      reading: "pending",
      generos: null,
      relacionados: null,
    },
    {
      ficha: enJkanime("karin"),
      ...{
        anime: null,
        progress: null,
        reading: "unresponsive",
        generos: null,
        relacionados: null,
      },
    },
  ]);
});

test("un Anime guardado se ve enseguida, y solo se piden y se suben los Episodios que faltan", async () => {
  const { world, detail } = setUp({ saved: [1, 2] });
  const reading = Promise.withResolvers<SitioReading<AnimeLeido>>();
  world.read = () => reading.promise;

  const opened = detail.open(enJkanime("karin"));
  await new Promise((resolve) => setImmediate(resolve));
  expect(world.details).toMatchObject([{ reading: "pending", anime: { title: "Karin" } }]);
  expect(world.reads).toMatchObject([{ known: { count: 2, last: 2 } }]);

  reading.resolve({ status: "read", value: animeLeido({ ...leido, episodios: episodios(3) }) });
  await opened;
  expect(world.uploads.map((upload) => upload.episodios)).toEqual([episodios(3)]);
  expect(world.details.at(-1)?.reading).toBe("read");
  expect(listOf(world.details.at(-1) as AnimeDetail)).toEqual([
    [1, longAgo],
    [2, longAgo],
    [3, now],
  ]);
});

test("si hubo que leer la lista completa, no vuelve a subir lo guardado", async () => {
  const { world, detail } = setUp({ saved: [1, 2] });

  await detail.open(enJkanime("karin"));

  expect(world.uploads.map((upload) => upload.episodios)).toEqual([episodios(6.5)]);
});

/** Una lectura que dice lo mismo que lo guardado, salvo esos cambios. */
const igual = (changes: Partial<FichaUpload> = {}): SitioReading<AnimeLeido> => ({
  status: "read",
  value: animeLeido({
    ...{ ...leido, expected: null, episodios: [], listed: { count: 2, last: 2 } },
    ...changes,
  }),
});
const siguiente = { number: 3, at: "2026-12-30T15:00:00.000Z" };

test.each<[string, Partial<FichaUpload>]>([
  ["todo igual", {}],
  ["espacios que la API quita", { title: " Karin ", description: "Una vampira. " }],
  ["sin imagen ni descripción", { imageUrl: null, description: null }],
  ["sin saber cuál es el siguiente", { expected: undefined }],
])("si nada cambió no sube nada: %s", async (_name, changes) => {
  const { world, detail } = setUp({ saved: [1, 2] });
  world.read = async () => igual(changes);

  await detail.open(enJkanime("karin"));

  expect(world.details.at(-1)).toMatchObject({ reading: "read", anime: { complete: true } });
  expect(world.uploads).toEqual([]);
});

test.each<[string, Partial<FichaUpload>]>([
  ["el título", { title: "Karin (TV)" }],
  ["la imagen", { imageUrl: "https://cdn.jkdesa.com/assets/images/animes/image/karin.jpg" }],
  ["la descripción", { description: "Otra." }],
  ["el tipo", { tipo: "series" }],
  ["el estado", { estado: "finished" }],
  ["el siguiente Episodio", { expected: siguiente }],
  ["un Episodio nuevo", { episodios: episodios(3), listed: { count: 3, last: 3 } }],
  ["la lista, más corta", { listed: { count: 1, last: 1 } }],
])("si cambió algo lo sube: %s", async (_name, changes) => {
  const { world, detail } = setUp({ saved: [1, 2] });
  world.read = async () => igual(changes);

  await detail.open(enJkanime("karin"));

  expect(world.uploads).toHaveLength(1);
});

test("el mismo siguiente Episodio no se sube otra vez, y que ya no se espere ninguno, sí", async () => {
  const { world, detail } = setUp({ saved: [1, 2] });
  world.expected = siguiente;
  world.read = async () => igual({ expected: { ...siguiente } });
  await detail.open(enJkanime("karin"));
  expect(world.uploads).toEqual([]);

  world.read = async () => igual();
  await detail.open(enJkanime("karin"));
  expect(world.uploads).toMatchObject([{ expected: null }]);
});

test("si la API no dice cuál es el siguiente Episodio, sube el que se leyó", async () => {
  const { world, detail } = setUp({ saved: [1, 2] });
  world.expected = undefined;
  world.read = async () => igual({ expected: siguiente });

  await detail.open(enJkanime("karin"));

  expect(world.uploads).toMatchObject([{ expected: siguiente }]);
});

test("uno sin Episodios se sube siempre: puede haber pasado a ser un Anime nuevo", async () => {
  const { world, detail } = setUp({ saved: [] });
  world.read = async () => igual({ listed: { count: 0, last: null } });

  await detail.open(enJkanime("karin"));

  expect(world.uploads).toHaveLength(1);
});

test("una lectura sin imagen ni descripción conserva las guardadas", async () => {
  const { world, detail } = setUp({ saved: [1] });
  world.read = async () => ({
    status: "read",
    value: animeLeido({ ...leido, description: null, episodios: [] }),
  });

  await detail.open(enJkanime("karin"));

  expect(world.details.at(-1)?.anime?.description).toBe("Una vampira.");
});

test.each(["finished", null] as const)(
  "si lo leído dice que su estado es %s, es el que se ve",
  async (estado) => {
    const { world, detail } = setUp({ saved: [1] });
    world.estado = "airing";
    world.read = async () => ({
      status: "read",
      value: animeLeido({ ...leido, estado, episodios: [] }),
    });

    await detail.open(enJkanime("karin"));

    expect(world.details.at(-1)?.anime?.estado).toBe(estado);
  },
);

test("el tipo guardado se ve enseguida, y después el que dice su Sitio", async () => {
  const { world, detail } = setUp({ saved: [1] });
  world.tipo = "series";
  world.read = async () => ({
    status: "read",
    value: animeLeido({ ...leido, tipo: "ona", episodios: [] }),
  });

  await detail.open(enJkanime("karin"));

  expect(world.details.map(({ anime }) => anime?.tipo)).toEqual(["series", "ona"]);
});

test.each(["unresponsive", "changed"] as const)(
  "si jkanime falla (%s), se conserva lo guardado y no se sube nada",
  async (status) => {
    const { world, detail } = setUp({ saved: [1, 2] });
    world.read = async () => ({ status });

    await detail.open(enJkanime("karin"));

    expect(world.details.at(-1)).toMatchObject({ reading: status, anime: { title: "Karin" } });
    expect(world.uploads).toEqual([]);
  },
);

test("si jkanime no tiene el Anime, lo dice sin tratarlo como un fallo", async () => {
  const { world, detail } = setUp();
  world.read = async () => ({ status: "read", value: null });

  await detail.open(enJkanime("karin"));

  expect(world.details).toEqual([
    {
      ficha: enJkanime("karin"),
      ...{ anime: null, progress: null, reading: "missing", generos: null, relacionados: null },
    },
  ]);
});

test("sin conexión con la API, se lee y se muestra igual", async () => {
  const { world, detail } = setUp();
  world.offline = true;

  await detail.open(enJkanime("karin"));

  expect(world.reads).toMatchObject([{ known: null }]);
  expect(listOf(world.details.at(-1) as AnimeDetail)).toHaveLength(3);
  expect(world.details.at(-1)?.reading).toBe("read");
});

test("cerrar cancela la lectura y no avisa nada más", async () => {
  const { world, detail } = setUp();
  world.read = ({ signal }) =>
    new Promise((resolve) =>
      signal.addEventListener("abort", () => resolve({ status: "cancelled" })),
    );

  const opened = detail.open(enJkanime("karin"));
  await new Promise((resolve) => setImmediate(resolve));
  detail.close();
  await opened;

  expect(world.details).toEqual([]);
  expect(world.uploads).toEqual([]);
});

test("cerrar antes de saber qué hay guardado no llega a visitar jkanime", async () => {
  const { world, detail } = setUp();

  const opened = detail.open(enJkanime("karin"));
  detail.close();
  await opened;

  expect(world.reads).toEqual([]);
});

test("lo ya leído se termina de subir aunque se cierre, y reabrir espera a que esté", async () => {
  const { world, detail } = setUp();

  const first = detail.open(enJkanime("karin"));
  await expect.poll(() => world.details.length).toBeGreaterThan(0);
  detail.close();
  await detail.open(enJkanime("karin"));
  await first;

  expect(world.uploads[0]?.episodios).toHaveLength(3);
  expect(world.reads[1]).toMatchObject({ known: { count: 3, last: 6.5 } });
});

test.each(["../me", "", null])("no acepta el slug %j", async (slug) => {
  const { world, detail } = setUp();

  await expect(detail.open(enJkanime(slug as string))).rejects.toThrow();
  expect(world.reads).toEqual([]);
});

test("si jkanime tiene menos Episodios que el Catálogo, se le pide a partir de su propia lista", async () => {
  const { world, detail } = setUp({ saved: [1, 2, 3] });
  world.listed = { count: 2, last: 3 };

  await detail.open(enJkanime("karin"));

  expect(world.reads).toMatchObject([{ known: { count: 2, last: 3 } }]);
});

/** Lo que otra lectura, como la Revisión, sube al Catálogo. */
const saveElsewhere = (world: ReturnType<typeof setUp>["world"], number: number) =>
  world.saved.set(number, now);

test("si la Revisión guarda Episodios del detalle abierto, los muestra", async () => {
  const { world, detail } = setUp({ saved: [1, 2, 6.5] });
  await detail.open(enJkanime("karin"));
  saveElsewhere(world, 7);
  const shown = world.details.length;

  await detail.refresh(enJkanime("bleach"));
  expect(world.details).toHaveLength(shown);
  await detail.refresh(enJkanime("karin"));

  expect(world.details).toHaveLength(shown + 1);
  expect(world.details.at(-1)?.reading).toBe("read");
  expect(listOf(world.details.at(-1) as AnimeDetail)?.map(([number]) => number)).toEqual([
    1, 2, 6.5, 7,
  ]);

  detail.close();
  await detail.refresh(enJkanime("karin"));
  expect(world.details).toHaveLength(shown + 1);
});

test("si los guarda mientras el detalle se está leyendo, no se pierden aunque la lectura falle", async () => {
  const { world, detail } = setUp({ saved: [1, 2] });
  const reading = Promise.withResolvers<SitioReading<AnimeLeido>>();
  world.read = () => reading.promise;
  const opened = detail.open(enJkanime("karin"));
  await new Promise((resolve) => setImmediate(resolve));
  saveElsewhere(world, 3);

  await detail.refresh(enJkanime("karin"));
  expect(world.details.at(-1)).toMatchObject({ reading: "pending" });
  reading.resolve({ status: "unresponsive" });
  await opened;

  expect(world.details.at(-1)?.reading).toBe("unresponsive");
  expect(listOf(world.details.at(-1) as AnimeDetail)).toHaveLength(3);
});

/** Un Anime que solo se conoce por los Últimos agregados: un Episodio, y nadie leyó su lista. */
function setUpFromUltimos() {
  const test = setUp({ saved: [12] });
  test.world.listed = null;
  test.world.metadata = { title: "Karin", imageUrl: null, description: null };
  return test;
}

test("de un Anime conocido por los Últimos agregados dice que su lista no está completa", async () => {
  const { world, detail } = setUpFromUltimos();
  const progress = { ...leido, generos: [], read: 16, total: 40 };
  world.read = async ({ onProgress }) => {
    onProgress?.(progress);
    return { status: "unresponsive" };
  };

  await detail.open(enJkanime("karin"));

  // Se lee desde el principio, y se cuenta por dónde va como si no hubiera nada.
  expect(world.reads).toMatchObject([{ known: null }]);
  expect(world.details).toMatchObject([
    { reading: "pending", progress: null, anime: { complete: false } },
    { reading: "pending", progress, anime: { complete: false } },
    { reading: "unresponsive", progress: null, anime: { complete: false } },
  ]);
  expect(listOf(world.details.at(-1) as AnimeDetail)).toEqual([[12, longAgo]]);
});

test("al leer su lista ya está completa, y el Episodio que se conocía conserva su fecha", async () => {
  const { world, detail } = setUpFromUltimos();
  world.read = async () => ({
    status: "read",
    value: animeLeido({
      ...leido,
      episodios: episodios(11, 12),
      listed: { count: 2, last: 12 },
    }),
  });

  await detail.open(enJkanime("karin"));

  expect(world.uploads.map((upload) => upload.episodios)).toEqual([episodios(11)]);
  expect(world.details.at(-1)).toMatchObject({ reading: "read", anime: { complete: true } });
  expect(listOf(world.details.at(-1) as AnimeDetail)).toEqual([
    [11, now],
    [12, longAgo],
  ]);
});

test("lo guardado en otra parte no reemplaza una lista ya leída por otra incompleta", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { world, detail } = setUp();
  world.offline = true;
  await detail.open(enJkanime("karin"));
  world.offline = false;
  world.metadata = metadata;
  saveElsewhere(world, 12);

  await detail.refresh(enJkanime("karin"));

  expect(world.details.at(-1)).toMatchObject({ reading: "read", anime: { complete: true } });
  expect(listOf(world.details.at(-1) as AnimeDetail)).toHaveLength(3);
});

const relacionado = (slug: string, startDate: string | null, own?: Partial<RelacionadoLeido>) => ({
  ...{ sitio: "animeav1" as const, slug, title: `Karin ${slug}`, imageUrl: null },
  ...{ relacion: null, isPrecuela: false, startDate, ...own },
});

/** Un Anime de AnimeAV1 cuya página trae esos relacionados. */
function setUpRelacionados(...animes: RelacionadoLeido[]) {
  const test = setUp();
  test.world.read = async () => ({
    status: "read",
    value: {
      ficha: { ...leido, tipo: "series", episodios: episodios(1) },
      generos: ["Drama", "Misterio"],
      relacionados: { startDate: "2010-01-01", animes },
    },
  });
  const open = (slug = "karin") => test.detail.open({ sitio: "animeav1", slug });
  const last = () => test.world.details.at(-1)?.relacionados;
  return { ...test, open, last };
}
const encontrado = (slug: string, tipo: AnimeEncontrado["tipo"]): AnimeEncontrado => ({
  ...{ sitio: "animeav1", slug, title: slug, imageUrl: null },
  ...(tipo !== undefined && { tipo }),
});

test("muestra sus géneros al terminar de leerlo, y no los sube", async () => {
  const { world, open } = setUpRelacionados();

  await open();

  expect(world.details.at(-1)?.generos).toEqual(["Drama", "Misterio"]);
  expect(JSON.stringify(world.uploads)).not.toContain("Misterio");
});

test("al volver a abrirlo sus géneros ya están, y los de otro no", async () => {
  const { world, detail, open } = setUpRelacionados();
  await open();
  world.details.length = 0;

  await open();
  expect(world.details[0]?.generos).toEqual(["Drama", "Misterio"]);

  world.read = async () => ({ status: "unresponsive" });
  await detail.open(enJkanime("karin"));
  expect(world.details.at(-1)?.generos).toBeNull();
});

test("muestra sus relacionados al terminar de leerlo, y no los sube", async () => {
  const { world, open } = setUpRelacionados(
    relacionado("dos", "2012-01-01", { tipo: "movie" }),
    relacionado("cero", "2008-01-01", { tipo: "ova", relacion: "Precuela", isPrecuela: true }),
  );

  await open();

  expect(world.details[0]?.relacionados).toMatchObject({
    anteriores: [{ slug: "cero", year: 2008, relacion: "Precuela", tipo: "ova" }],
    abierto: { year: 2010, tipo: "series" },
    posteriores: [{ slug: "dos", year: 2012 }],
  });
  expect(JSON.stringify(world.uploads)).not.toContain("cero");
  // Siguen ahí cuando la API pone las fechas de los Episodios.
  expect(world.details.at(-1)?.anime?.episodios[0]?.detectedAt).toBe(now);
  expect(world.details.at(-1)?.relacionados).toEqual(world.details[0]?.relacionados);
  expect(world.searches).toEqual([]);
});

test("busca de una vez el tipo de los que no lo dicen, sin que lo demás lo espere", async () => {
  const { world, open, last } = setUpRelacionados(
    relacionado("uno", "2012-01-01"),
    relacionado("dos", "2013-01-01"),
    relacionado("tres", "2014-01-01"),
  );
  const search = Promise.withResolvers<SitioReading<AnimeEncontrado[]>>();
  world.search = () => search.promise;

  const opened = open();
  await expect.poll(() => world.details.at(-1)?.anime?.episodios[0]?.detectedAt).toBe(now);
  expect(world.details.at(-1)?.reading).toBe("read");
  expect(last()?.posteriores).toHaveLength(3);
  expect(world.searches).toEqual(["animeav1: Karin"]);

  search.resolve({
    status: "read",
    value: [encontrado("dos", "movie"), encontrado("uno", "ova"), encontrado("otro", "ona")],
  });
  await opened;
  expect(last()?.posteriores.map(({ slug, tipo }) => [slug, tipo])).toEqual([
    ["uno", "ova"],
    ["dos", "movie"],
    ["tres", null],
  ]);
  expect(world.details.at(-1)?.anime?.episodios[0]?.detectedAt).toBe(now);
});

test("al volver a uno no busca otra vez los tipos que ya buscó", async () => {
  const { world, open, last } = setUpRelacionados(
    relacionado("uno", "2012-01-01"),
    relacionado("dos", "2013-01-01"),
  );
  world.search = async () => ({ status: "read", value: [encontrado("uno", "ova")] });

  await open();
  await open();

  expect(world.searches).toHaveLength(1);
  expect(last()?.posteriores.map(({ tipo }) => tipo)).toEqual(["ova", null]);
});

test.each(["unresponsive", "changed", "verification"] as const)(
  "si no se pueden buscar los tipos (%s), los relacionados se ven sin él y no hay ningún fallo",
  async (status) => {
    const { world, open, last } = setUpRelacionados(relacionado("uno", "2012-01-01"));
    world.search = async () => ({ status });

    await open();

    expect(world.details.at(-1)?.reading).toBe("read");
    expect(last()?.posteriores).toMatchObject([{ slug: "uno", year: 2012 }]);
  },
);

test("al cerrar mientras busca los tipos, no avisa nada más", async () => {
  const { world, detail, open } = setUpRelacionados(relacionado("uno", "2012-01-01"));
  const search = Promise.withResolvers<SitioReading<AnimeEncontrado[]>>();
  world.search = () => search.promise;
  const opened = open();
  await expect.poll(() => world.details.at(-1)?.anime?.episodios[0]?.detectedAt).toBe(now);
  const shown = world.details.length;

  detail.close();
  search.resolve({ status: "read", value: [encontrado("uno", "ova")] });
  await opened;

  expect(world.details).toHaveLength(shown);
});

test("si la lectura falla no hay relacionados", async () => {
  const { world, open, last } = setUpRelacionados(relacionado("uno", "2012-01-01"));
  world.read = async () => ({ status: "unresponsive" });

  await open();

  expect(last()).toBeNull();
});
