import type { Anime, AnimeUpload } from "@rice-anime/shared";
import { expect, test, vi } from "vitest";
import type { AnimeDetail, JkanimeReading } from "../shared/jkanime.ts";
import { createAnimeDetail } from "./anime-detail.ts";
import type { AnimeReader } from "./jkanime/anime.ts";

const longAgo = "2026-01-01T00:00:00.000Z";
const now = "2026-12-23T10:00:00.000Z";
const metadata = { title: "Karin", imageUrl: null, description: "Una vampira." };
const episodios = (...numbers: number[]) => numbers.map((number) => ({ number }));

type ReadOptions = Parameters<AnimeReader["read"]>[1];

/** Un Catálogo y un lector falsos. Lo guardado se comporta como en la API. */
function setUp({ saved }: { saved?: number[] } = {}) {
  const world = {
    saved: new Map<number, string>(saved?.map((number) => [number, longAgo])),
    metadata: (saved ? metadata : null) as Omit<AnimeUpload, "episodios"> | null,
    listed: saved ? { count: saved.length, last: saved.at(-1) ?? null } : null,
    offline: false,
    uploads: [] as AnimeUpload[],
    /** Lo que se le pidió al lector. */
    reads: [] as ReadOptions[],
    read: async (_options: ReadOptions): Promise<JkanimeReading<AnimeUpload | null>> => ({
      status: "read",
      value: { ...metadata, episodios: episodios(1, 2, 6.5), listed: { count: 3, last: 6.5 } },
    }),
    details: [] as AnimeDetail[],
    /** Los Animes con Episodios nuevos ya guardados. */
    grown: [] as string[],
  };
  const checkOnline = () => {
    if (world.offline) throw new Error("Sin conexión");
  };
  const detail = createAnimeDetail({
    catalogo: {
      getAnime: async (slug): Promise<Anime | null> => {
        checkOnline();
        if (!world.metadata) return null;
        const list = episodios(...[...world.saved.keys()].sort((a, b) => a - b));
        return {
          slug,
          ...world.metadata,
          updatedAt: now,
          listed: world.listed,
          episodios: list.map((episodio) => ({
            ...episodio,
            url: `https://jkanime.net/karin/${episodio.number}/`,
            special: !Number.isInteger(episodio.number),
            detectedAt: world.saved.get(episodio.number) ?? now,
          })),
        };
      },
      saveAnime: async (_slug, { episodios: uploaded, listed, ...rest }) => {
        checkOnline();
        world.uploads.push({ ...rest, episodios: uploaded });
        world.listed = listed ?? world.listed;
        world.metadata = metadata;
        for (const { number } of uploaded) {
          if (!world.saved.has(number)) world.saved.set(number, now);
        }
      },
    },
    reader: {
      read: (_slug, options) => {
        world.reads.push(options);
        return world.read(options);
      },
    },
    onChange: (state) => world.details.push(state),
    onEpisodiosSaved: (slug) => world.grown.push(slug),
  });
  return { world, detail };
}

const listOf = ({ anime }: AnimeDetail) =>
  anime?.episodios.map(({ number, special, detectedAt }) => [number, special, detectedAt]);

test("un Anime sin guardar se lee completo, se muestra y se sube", async () => {
  const { world, detail } = setUp();

  await detail.open("karin");

  expect(world.reads).toMatchObject([{ known: null }]);
  expect(world.uploads).toEqual([{ ...metadata, episodios: episodios(1, 2, 6.5) }]);
  // Se ve en cuanto se lee; las fechas llegan después, porque las pone la API.
  expect(world.details.map(({ reading }) => reading)).toEqual(["read", "read"]);
  expect(world.details[0]?.anime?.episodios[2]?.url).toBe("https://jkanime.net/karin/6.5/");
  expect(world.details.map(listOf)).toEqual([
    [
      [1, false, null],
      [2, false, null],
      [6.5, true, null],
    ],
    [
      [1, false, now],
      [2, false, now],
      [6.5, true, now],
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

  await detail.open("karin");

  expect(world.details).toEqual([
    { slug: "karin", anime: null, progress, reading: "pending" },
    { slug: "karin", anime: null, progress: null, reading: "unresponsive" },
  ]);
});

test("un Anime guardado se ve enseguida, y solo se piden y se suben los Episodios que faltan", async () => {
  const { world, detail } = setUp({ saved: [1, 2] });
  const reading = Promise.withResolvers<JkanimeReading<AnimeUpload>>();
  world.read = () => reading.promise;

  const opened = detail.open("karin");
  await new Promise((resolve) => setImmediate(resolve));
  expect(world.details).toMatchObject([{ reading: "pending", anime: { title: "Karin" } }]);
  expect(world.reads).toMatchObject([{ known: { count: 2, last: 2 } }]);

  reading.resolve({ status: "read", value: { ...metadata, episodios: episodios(3) } });
  await opened;
  expect(world.uploads.map((upload) => upload.episodios)).toEqual([episodios(3)]);
  expect(world.details.at(-1)?.reading).toBe("read");
  expect(listOf(world.details.at(-1) as AnimeDetail)).toEqual([
    [1, false, longAgo],
    [2, false, longAgo],
    [3, false, now],
  ]);
});

test("si hubo que leer la lista completa, no vuelve a subir lo guardado", async () => {
  const { world, detail } = setUp({ saved: [1, 2] });

  await detail.open("karin");

  expect(world.uploads.map((upload) => upload.episodios)).toEqual([episodios(6.5)]);
});

test("una lectura sin imagen ni descripción conserva las guardadas", async () => {
  const { world, detail } = setUp({ saved: [1] });
  world.read = async () => ({
    status: "read",
    value: { title: "Karin", imageUrl: null, description: null, episodios: [] },
  });

  await detail.open("karin");

  expect(world.details.at(-1)?.anime?.description).toBe("Una vampira.");
});

test.each(["unresponsive", "changed"] as const)(
  "si jkanime falla (%s), se conserva lo guardado y no se sube nada",
  async (status) => {
    const { world, detail } = setUp({ saved: [1, 2] });
    world.read = async () => ({ status });

    await detail.open("karin");

    expect(world.details.at(-1)).toMatchObject({ reading: status, anime: { title: "Karin" } });
    expect(world.uploads).toEqual([]);
  },
);

test("si jkanime no tiene el Anime, lo dice sin tratarlo como un fallo", async () => {
  const { world, detail } = setUp();
  world.read = async () => ({ status: "read", value: null });

  await detail.open("karin");

  expect(world.details).toEqual([
    { slug: "karin", anime: null, progress: null, reading: "missing" },
  ]);
});

test("sin conexión con la API, se lee y se muestra igual", async () => {
  const { world, detail } = setUp();
  world.offline = true;

  await detail.open("karin");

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

  const opened = detail.open("karin");
  await new Promise((resolve) => setImmediate(resolve));
  detail.close();
  await opened;

  expect(world.details).toEqual([]);
  expect(world.uploads).toEqual([]);
});

test("cerrar antes de saber qué hay guardado no llega a visitar jkanime", async () => {
  const { world, detail } = setUp();

  const opened = detail.open("karin");
  detail.close();
  await opened;

  expect(world.reads).toEqual([]);
});

test("lo ya leído se termina de subir aunque se cierre, y reabrir espera a que esté", async () => {
  const { world, detail } = setUp();

  const first = detail.open("karin");
  await expect.poll(() => world.details.length).toBeGreaterThan(0);
  detail.close();
  await detail.open("karin");
  await first;

  expect(world.uploads[0]?.episodios).toHaveLength(3);
  expect(world.reads[1]).toMatchObject({ known: { count: 3, last: 6.5 } });
});

test.each(["../me", "", null])("no acepta el slug %j", async (slug) => {
  const { world, detail } = setUp();

  await expect(detail.open(slug as string)).rejects.toThrow();
  expect(world.reads).toEqual([]);
});

test("avisa cuando se guardan Episodios nuevos, y solo entonces", async () => {
  const { world, detail } = setUp({ saved: [1, 2] });

  await detail.open("karin");
  expect(world.grown).toEqual(["karin"]);
  // La segunda vez no hay nada nuevo.
  await detail.open("karin");

  expect(world.grown).toEqual(["karin"]);
});

test("asegurarse de que está guardado espera a la subida en curso", async () => {
  const { world, detail } = setUp();
  const opened = detail.open("karin");
  await expect.poll(() => world.details.length).toBeGreaterThan(0);

  await detail.ensureSaved("karin");

  expect(world.uploads).toHaveLength(1);
  await opened;
});

test("si la subida había fallado, la repite; y si vuelve a fallar, lo dice", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { world, detail } = setUp();
  world.offline = true;
  await detail.open("karin");
  expect(world.grown).toEqual([]);

  await expect(detail.ensureSaved("karin")).rejects.toThrow();
  world.offline = false;
  await detail.ensureSaved("karin");
  await detail.ensureSaved("karin");

  expect(world.uploads.map((upload) => upload.episodios)).toEqual([episodios(1, 2, 6.5)]);
});

test("si jkanime tiene menos Episodios que el Catálogo, se le pide a partir de su propia lista", async () => {
  const { world, detail } = setUp({ saved: [1, 2, 3] });
  world.listed = { count: 2, last: 3 };

  await detail.open("karin");

  expect(world.reads).toMatchObject([{ known: { count: 2, last: 3 } }]);
});

/** Lo que otra lectura, como la Revisión, sube al Catálogo. */
const saveElsewhere = (world: ReturnType<typeof setUp>["world"], number: number) =>
  world.saved.set(number, now);

test("si la Revisión guarda Episodios del detalle abierto, los muestra", async () => {
  const { world, detail } = setUp({ saved: [1, 2, 6.5] });
  await detail.open("karin");
  saveElsewhere(world, 7);
  const shown = world.details.length;

  await detail.refresh("bleach");
  expect(world.details).toHaveLength(shown);
  await detail.refresh("karin");

  expect(world.details).toHaveLength(shown + 1);
  expect(world.details.at(-1)?.reading).toBe("read");
  expect(listOf(world.details.at(-1) as AnimeDetail)?.map(([number]) => number)).toEqual([
    1, 2, 6.5, 7,
  ]);

  detail.close();
  await detail.refresh("karin");
  expect(world.details).toHaveLength(shown + 1);
});

test("si los guarda mientras el detalle se está leyendo, no se pierden aunque la lectura falle", async () => {
  const { world, detail } = setUp({ saved: [1, 2] });
  const reading = Promise.withResolvers<JkanimeReading<AnimeUpload>>();
  world.read = () => reading.promise;
  const opened = detail.open("karin");
  await new Promise((resolve) => setImmediate(resolve));
  saveElsewhere(world, 3);

  await detail.refresh("karin");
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

  await detail.open("karin");

  // Se lee desde el principio, y se cuenta por dónde va como si no hubiera nada.
  expect(world.reads).toMatchObject([{ known: null }]);
  expect(world.details).toMatchObject([
    { reading: "pending", progress: null, anime: { complete: false } },
    { reading: "pending", progress, anime: { complete: false } },
    { reading: "unresponsive", progress: null, anime: { complete: false } },
  ]);
  expect(listOf(world.details.at(-1) as AnimeDetail)).toEqual([[12, false, longAgo]]);
});

test("al leer su lista ya está completa, y el Episodio que se conocía conserva su fecha", async () => {
  const { world, detail } = setUpFromUltimos();
  world.read = async () => ({
    status: "read",
    value: { ...metadata, episodios: episodios(11, 12), listed: { count: 2, last: 12 } },
  });

  await detail.open("karin");

  expect(world.uploads.map((upload) => upload.episodios)).toEqual([episodios(11)]);
  expect(world.details.at(-1)).toMatchObject({ reading: "read", anime: { complete: true } });
  expect(listOf(world.details.at(-1) as AnimeDetail)).toEqual([
    [11, false, now],
    [12, false, longAgo],
  ]);
});

test("lo guardado en otra parte no reemplaza una lista ya leída por otra incompleta", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { world, detail } = setUp();
  world.offline = true;
  await detail.open("karin");
  world.offline = false;
  world.metadata = metadata;
  saveElsewhere(world, 12);

  await detail.refresh("karin");

  expect(world.details.at(-1)).toMatchObject({ reading: "read", anime: { complete: true } });
  expect(listOf(world.details.at(-1) as AnimeDetail)).toHaveLength(3);
});
