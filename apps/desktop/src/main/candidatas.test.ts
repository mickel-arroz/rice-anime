import type { Ficha, FichaRef, FichaUpload } from "@rice-anime/shared";
import { expect, test, vi } from "vitest";
import type { AnimeEncontrado, SitioReading } from "../shared/sitios.ts";
import { createCandidatas } from "./candidatas.ts";
import type { AnimeLeido } from "./sitios/adapter.ts";
import { animeLeido, enJkanime } from "./testing.ts";

const ficha = enJkanime("karin");
const metadata = { title: "Karin", imageUrl: null, description: null };
const longAgo = "2026-01-01T00:00:00.000Z";
const leida = (...numbers: number[]): FichaUpload => ({
  ...{ ...metadata, tipo: null, estado: null },
  episodios: numbers.map((number) => ({ number })),
  listed: { count: numbers.length, last: numbers.at(-1) ?? null },
});
const guardada = (complete: boolean, ...numbers: number[]): Ficha => ({
  ...{ ...ficha, ...metadata, updatedAt: longAgo },
  listed: complete ? { count: numbers.length, last: numbers.at(-1) ?? null } : null,
  episodios: numbers.map((number) => ({ number, detectedAt: longAgo })),
});

function setUp(saved: Ficha | null = null) {
  const world = {
    reading: {
      status: "read",
      value: animeLeido(leida(1, 2, 3)),
    } as SitioReading<AnimeLeido | null>,
    results: { status: "read", value: [] } as SitioReading<AnimeEncontrado[]>,
    uploads: [] as [FichaRef, FichaUpload][],
    signals: [] as AbortSignal[],
    searched: [] as string[],
    /** Si cada lectura es un reintento. */
    retries: [] as (boolean | undefined)[],
    hold: Promise.resolve(),
  };
  const read = async <T>(signal: AbortSignal, value: () => T): Promise<T> => {
    world.signals.push(signal);
    await world.hold;
    return value();
  };
  const candidatas = createCandidatas({
    sitios: {
      readBusqueda: (sitio, text, { signal, isRetry }) => {
        world.retries.push(isRetry);
        world.searched.push(`${sitio}: ${text}`);
        return read(signal, () => world.results);
      },
      readAnime: (_ficha, { signal, isRetry }) => {
        world.retries.push(isRetry);
        return read(signal, () => world.reading);
      },
    },
    catalogo: {
      getFicha: async () => saved,
      saveFicha: async (ficha, upload) => void world.uploads.push([ficha, upload]),
    },
  });
  return { world, candidatas };
}

const numbersOf = (reading: Awaited<ReturnType<ReturnType<typeof createCandidatas>["read"]>>) =>
  reading.status === "read" && reading.value?.episodios.map(({ number }) => number);

test("al leer una candidata se sube al Catálogo, y se dice qué Episodios tiene", async () => {
  const { world, candidatas } = setUp(guardada(false, 1));

  expect(numbersOf(await candidatas.read(ficha))).toEqual([1, 2, 3]);

  expect(world.uploads).toEqual([[ficha, { ...leida(2, 3), listed: { count: 3, last: 3 } }]]);
});

test("si la candidata ya está igual en el Catálogo, no se sube", async () => {
  const { world, candidatas } = setUp(guardada(true, 1, 2, 3));

  expect(numbersOf(await candidatas.read(ficha))).toEqual([1, 2, 3]);

  expect(world.uploads).toEqual([]);
});

test("si su Sitio no responde, sirve la lista completa que ya hay en el Catálogo", async () => {
  const known = setUp(guardada(true, 1, 2));
  known.world.reading = { status: "unresponsive" };
  expect(numbersOf(await known.candidatas.read(ficha))).toEqual([1, 2]);

  const partial = setUp(guardada(false, 2));
  partial.world.reading = { status: "unresponsive" };
  expect(await partial.candidatas.read(ficha)).toEqual({ status: "unresponsive" });
});

test("leer otra candidata, o buscar otra vez, deja de leer la anterior", async () => {
  const { world, candidatas } = setUp();
  world.hold = new Promise(() => {});
  candidatas.read(ficha);
  await vi.waitFor(() => expect(world.signals).toHaveLength(1));
  candidatas.read(enJkanime("karin-tv"));
  await vi.waitFor(() => expect(world.signals).toHaveLength(2));
  expect(world.signals.map(({ aborted }) => aborted)).toEqual([true, false]);

  candidatas.search("jkanime", "karin");
  expect(world.searched).toEqual(["jkanime: karin"]);
  expect(world.signals.map(({ aborted }) => aborted)).toEqual([true, true, false]);

  candidatas.cancel();
  expect(world.signals.map(({ aborted }) => aborted)).toEqual([true, true, true]);
});

test("dice al Sitio si es un reintento, al buscar y al leer", async () => {
  const { world, candidatas } = setUp();
  await candidatas.search("jkanime", "karin");
  await candidatas.search("jkanime", "karin", { isRetry: true });
  await candidatas.read(ficha);
  await candidatas.read(ficha, { isRetry: true });
  expect(world.retries).toEqual([undefined, true, undefined, true]);
});
