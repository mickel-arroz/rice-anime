import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { enJkanime } from "../testing.ts";
import { dir, enCola, fakeApi, folder, prepareDescargas, setUp } from "./testing-descargas.ts";

prepareDescargas();

const titles = ["Karin", "Bleach", "Trigun"];
const slugOf = (title: string) => title.toLowerCase();

/** Con un Episodio de cada Anime ya registrado, y sin nada en marcha. */
async function openRegistered() {
  for (const title of titles) {
    await mkdir(join(folder, title));
    await writeFile(join(folder, title, "01.mp4"), "un video");
  }
  const setup = setUp({ api: fakeApi(...titles.map((one) => enCola(slugOf(one), one, 1))) });
  const { descargas, tested } = setup;
  await setup.sync();
  await vi.waitFor(() => expect(descargas.getState().terminadas).toHaveLength(titles.length));
  /** Espera a que se deje de mirar el disco. */
  const settled = async () => {
    let before: number;
    do {
      before = tested.rootChecks;
      await new Promise((resolve) => setTimeout(resolve, 60));
    } while (tested.rootChecks !== before);
  };
  await settled();
  tested.rootChecks = 0;
  /** Lo siguiente que abra la Carpeta raíz se queda ahí, hasta que se llame a lo que devuelve. */
  const holdNext = () => {
    const { promise, resolve } = Promise.withResolvers<void>();
    tested.onRootOpened = () => promise;
    return resolve;
  };
  const problemOf = (title: string) =>
    descargas.getState().terminadas.find((one) => one.title === title)?.exitosa?.problem;
  return { descargas, tested, settled, holdNext, problemOf };
}

test("si se pide comprobar todos muchas veces, hay una pasada a la vez y como mucho otra al terminar", async () => {
  const { descargas, tested, settled, holdNext } = await openRegistered();
  /** Espera a esas pasadas, que comprueban la Carpeta raíz una vez cada una, y a que no haya ninguna más. */
  const checked = async (passes: number) => {
    await vi.waitFor(() => expect(tested.rootChecks).toBe(passes), 10_000);
    await settled();
    expect(tested.rootChecks).toBe(passes);
  };
  const release = holdNext();
  for (let time = 0; time < 10; time++) descargas.resume();
  await settled();
  // Solo la primera, detenida en su primer Anime.
  expect(tested.rootChecks).toBe(1);

  release();
  await checked(2);

  // Después se puede volver a pedir.
  descargas.resume();
  await checked(3);
});

test("comprobar un solo Anime no espera a la pasada por todos", async () => {
  const { descargas, tested, holdNext, settled, problemOf } = await openRegistered();
  const release = holdNext();
  descargas.resume();
  // Hasta que la pasada esté detenida: si no, a veces se detendría la comprobación de abajo.
  await vi.waitFor(() => expect(tested.onRootOpened).toBeUndefined());
  await rm(join(folder, "Trigun", "01.mp4"));

  await descargas.checkAnime(enJkanime("trigun"), "Trigun");

  expect(problemOf("Trigun")).toBe("missing");
  release();
  await settled();
});

test("lo que se leyó antes del disco no sustituye a lo que se leyó después, aunque llegue más tarde", async () => {
  const { descargas, tested, holdNext, settled, problemOf } = await openRegistered();
  const other = join(dir, "Otra");
  await mkdir(other);
  // La pasada empieza en una Carpeta raíz sin videos, y el Usuario vuelve a la suya.
  tested.folder = other;
  const release = holdNext();
  descargas.resume();
  await settled();
  tested.folder = undefined;
  await descargas.checkAnime(enJkanime("karin"), "Karin");
  tested.states.length = 0;

  release();
  await settled();

  expect(problemOf("Karin")).toBeNull();
  const seen = tested.states.flatMap(({ terminadas }) => terminadas.map((one) => one.exitosa));
  expect(seen.filter((exitosa) => exitosa?.problem)).toEqual([]);
});

test("un cambio del espacio libre no comprueba los videos", async () => {
  const { descargas, tested, settled } = await openRegistered();
  descargas.retryWaiting();
  await settled();
  expect(tested.rootChecks).toBe(0);
});
