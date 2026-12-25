import { type EstadoDeAnime, type Ficha, type FichaUpload, fichaUpload } from "@rice-anime/shared";
import { expect, test, vi } from "vitest";
import type { AnimeDetail, SitioReading } from "../shared/sitios.ts";
import { createAnimeDetail } from "./anime-detail.ts";
import { createCatalogo } from "./catalogo.ts";
import type { SitioReader } from "./sitios/sitio-reader.ts";
import { enJkanime } from "./testing.ts";

const longAgo = "2026-01-01T00:00:00.000Z";
const now = "2026-12-23T10:00:00.000Z";
const metadata = { title: "Karin", imageUrl: null, description: "Una vampira." };
const episodios = (...numbers: number[]) => numbers.map((number) => ({ number }));

type ReadOptions = Parameters<SitioReader["readAnime"]>[1];

/** Una API y un lector de jkanime falsos, con el Catálogo de verdad entre ellos. */
function setUp({ saved }: { saved?: number[] } = {}) {
  const world = {
    saved: new Map<number, string>(saved?.map((number) => [number, longAgo])),
    metadata: (saved ? metadata : null) as Pick<Ficha, keyof typeof metadata> | null,
    estado: undefined as EstadoDeAnime | undefined,
    listed: saved ? { count: saved.length, last: saved.at(-1) ?? null } : null,
    offline: false,
    uploads: [] as FichaUpload[],
    /** Lo que se le pidió al lector. */
    reads: [] as ReadOptions[],
    read: async (_options: ReadOptions): Promise<SitioReading<FichaUpload | null>> => ({
      status: "read",
      value: { ...metadata, episodios: episodios(1, 2, 6.5), listed: { count: 3, last: 6.5 } },
    }),
    details: [] as AnimeDetail[],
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
      estado: world.estado,
      updatedAt: now,
      listed: world.listed,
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
    },
    onChange: (state) => world.details.push(state),
  });
  return { world, detail };
}

const listOf = ({ anime }: AnimeDetail) =>
  anime?.episodios.map(({ number, detectedAt }) => [number, detectedAt]);

test("un Anime sin guardar se lee completo, se muestra y se sube", async () => {
  const { world, detail } = setUp();

  await detail.open(enJkanime("karin"));

  expect(world.reads).toMatchObject([{ known: null }]);
  expect(world.uploads).toEqual([{ ...metadata, episodios: episodios(1, 2, 6.5) }]);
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
  const progress = { ...metadata, read: 16, total: 40 };
  world.read = async ({ onProgress }) => {
    onProgress?.(progress);
    return { status: "unresponsive" };
  };

  await detail.open(enJkanime("karin"));

  expect(world.details).toEqual([
    { ficha: enJkanime("karin"), anime: null, progress, reading: "pending" },
    { ficha: enJkanime("karin"), anime: null, progress: null, reading: "unresponsive" },
  ]);
});

test("un Anime guardado se ve enseguida, y solo se piden y se suben los Episodios que faltan", async () => {
  const { world, detail } = setUp({ saved: [1, 2] });
  const reading = Promise.withResolvers<SitioReading<FichaUpload>>();
  world.read = () => reading.promise;

  const opened = detail.open(enJkanime("karin"));
  await new Promise((resolve) => setImmediate(resolve));
  expect(world.details).toMatchObject([{ reading: "pending", anime: { title: "Karin" } }]);
  expect(world.reads).toMatchObject([{ known: { count: 2, last: 2 } }]);

  reading.resolve({ status: "read", value: { ...metadata, episodios: episodios(3) } });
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

test("una lectura sin imagen ni descripción conserva las guardadas", async () => {
  const { world, detail } = setUp({ saved: [1] });
  world.read = async () => ({
    status: "read",
    value: { title: "Karin", imageUrl: null, description: null, episodios: [] },
  });

  await detail.open(enJkanime("karin"));

  expect(world.details.at(-1)?.anime?.description).toBe("Una vampira.");
});

test.each([
  ["finished", "finished"],
  [undefined, "airing"],
  [null, undefined],
] as const)("si lo leído dice que su estado es %s, se ve %s", async (estado, shown) => {
  const { world, detail } = setUp({ saved: [1] });
  world.estado = "airing";
  world.read = async () => ({ status: "read", value: { ...metadata, estado, episodios: [] } });

  await detail.open(enJkanime("karin"));

  expect(world.details.at(-1)?.anime?.estado ?? undefined).toBe(shown);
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
    { ficha: enJkanime("karin"), anime: null, progress: null, reading: "missing" },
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
  const reading = Promise.withResolvers<SitioReading<FichaUpload>>();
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
  const progress = { ...metadata, read: 16, total: 40 };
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
    value: { ...metadata, episodios: episodios(11, 12), listed: { count: 2, last: 12 } },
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
