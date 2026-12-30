import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { AnimeEnCola, FichaRef } from "@rice-anime/shared";
import { expect, test, vi } from "vitest";
import { enJkanime } from "../testing.ts";
import {
  dir,
  enCola,
  enlace,
  fakeApi,
  files,
  folder,
  prepareDescargas,
  serveVideo,
  setUp,
  video,
} from "./testing-descargas.ts";

/*
 * Karin tenía dos Fichas, y el Usuario quita la de jkanime porque era de otro Anime. Lo que ya bajó de ella
 * está en la carpeta de Karin, así que sigue siendo suyo.
 */

prepareDescargas();

const jk = enJkanime("karin");
const av1: FichaRef = { sitio: "animeav1", slug: "chibi-vampire" };
const title = "Chibi Vampire";
const readJson = async (name: string) => JSON.parse(await readFile(join(dir, name), "utf8"));

/** Lo que dice la API antes y después de quitarla. */
const juntas = { fichas: [av1, jk], title };
const quitada = () => ({
  fichas: [av1],
  title,
  anteriores: [{ ...jk, removedAt: new Date().toISOString() }],
});
/** Lo que toca de Karin en AnimeAV1. */
const enAnimeav1 = (...episodios: number[]): AnimeEnCola => ({
  ...enCola("karin", title, ...episodios),
  ...av1,
  fichas: [av1],
});

/** Bajan bien el 1 y el 2 de jkanime, y se quita esa Ficha. */
async function bajarYQuitar() {
  const api = fakeApi({ ...enCola("karin", title, 1, 2), fichas: [av1, jk] });
  const tested = setUp({
    ...{ api, enlaces: { Uno: enlace(await serveVideo()) } },
    // Solo está en jkanime: si no, bajaría de AnimeAV1.
    porSitio: { jkanime: ["Uno"] },
  });
  await tested.sync();
  await vi.waitFor(() => expect(api.reports).toHaveLength(2));
  const antes = juntas;
  tested.descargas.learn([antes]);
  const despues = quitada();
  tested.descargas.learn([despues]);
  api.anteriores = despues.anteriores;
  return { api, ...tested, despues };
}

test("lo que bajó de la Ficha que se quitó sigue siendo del Anime, y se dice de cuál salió", async () => {
  const { descargas } = await bajarYQuitar();

  expect(descargas.getState().terminadas).toMatchObject([
    { ...av1, number: 2, title, exitosa: { quitada: jk, problem: null } },
    { ...av1, number: 1, title, exitosa: { quitada: jk, problem: null } },
  ]);
});

test("lo que falló por el Sitio de la Ficha que se quitó sigue siendo por ese, aunque no se guardara cuál", async () => {
  const api = fakeApi();
  api.registradas = [
    {
      ...{ ...jk, number: 1, result: "failed", reason: "sitio-unresponsive", attempts: 4 },
      ...{ sizeBytes: null, finishedAt: "2026-12-20T20:00:00.000Z" },
    },
  ];
  const { descargas } = setUp({ api });
  await descargas.checkAnime(jk, title);
  descargas.learn([juntas]);
  descargas.learn([quitada()]);

  const sitios = [{ sitio: "jkanime", found: "unresponsive", servidores: 0 }];
  expect(descargas.getState().terminadas).toMatchObject([
    { ...av1, number: 1, last: { fallo: { reason: "sitio-unresponsive", sitios } } },
  ]);
});

test("los archivos se buscan en la carpeta del Anime, y la Ficha que se quitó ya no la usa", async () => {
  const { api, descargas, sync } = await bajarYQuitar();
  expect(await readJson("carpetas.json")).toEqual({ "animeav1/chibi-vampire": title });

  // Es de otro Anime que ahora se sigue aparte: tiene su propia carpeta.
  api.cola = [enCola("karin", "Karin", 1)];
  await sync();
  expect(await files()).toEqual([title, "Karin"]);
  expect(await files("Karin")).toEqual(["01.mp4"]);

  await writeFile(join(folder, title, "02.mp4"), video(100));
  await descargas.checkAnime(av1, title);
  expect(
    descargas
      .getState()
      .terminadas.map(({ slug, number, exitosa }) => [
        ...[slug, number, exitosa?.problem, exitosa?.quitada],
      ]),
  ).toEqual([
    ["karin", 1, null, null],
    ["chibi-vampire", 2, "changed", jk],
    ["chibi-vampire", 1, null, jk],
  ]);
});

test("volver a descargarlos se pide a la API de una vez, y ya no se ofrece", async () => {
  const { api, descargas } = await bajarYQuitar();

  expect(await descargas.redownloadQuitadas(av1, [1, 2])).toBe(true);

  expect(api.sueltos).toEqual([[1, 2]]);
  expect(api.solicitudes).toEqual([]);
  api.cola = [];
  await descargas.reload();
  expect(descargas.getState().terminadas.map(({ exitosa }) => exitosa?.quitada)).toEqual([
    null,
    null,
  ]);
});

test("si la API no conoce alguno, ese se sigue ofreciendo, y se dice que no se pudo", async () => {
  const { api, descargas } = await bajarYQuitar();
  api.unknown = [2];

  expect(await descargas.redownloadQuitadas(av1, [1, 2])).toBe(false);

  api.cola = [];
  await descargas.reload();
  const quitadas = descargas
    .getState()
    .terminadas.map(({ number, exitosa }) => [number, exitosa?.quitada] as const);
  expect(Object.fromEntries(quitadas)).toEqual({ 1: null, 2: jk });
});

test("si la API no responde, se siguen ofreciendo", async () => {
  const { api, descargas } = await bajarYQuitar();
  api.failing = true;

  expect(await descargas.redownloadQuitadas(av1, [1])).toBe(false);

  expect(descargas.getState().terminadas[1]).toMatchObject({ exitosa: { quitada: jk } });
});

test("si el Usuario los deja así, no se ofrecen más, tampoco al abrir otra vez la app", async () => {
  const { api, descargas, despues } = await bajarYQuitar();

  descargas.keepQuitadas(av1);

  expect(api.solicitudes).toEqual([]);
  expect(api.sueltos).toEqual([]);
  expect(descargas.getState().terminadas).toMatchObject([
    { number: 2, exitosa: { quitada: null } },
    { number: 1, exitosa: { quitada: null } },
  ]);
  const { descargas: reabierta } = setUp({ api });
  reabierta.learn([despues]);
  expect(reabierta.getState().terminadas).toMatchObject([
    { ...av1, number: 2, exitosa: { quitada: null } },
    { ...av1, number: 1, exitosa: { quitada: null } },
  ]);
});

test("si el Usuario lo deja así mientras se le cuenta a la API, no se le cuenta otra vez", async () => {
  const api = fakeApi({ ...enCola("karin", title, 1), fichas: [av1, jk] });
  const { request } = api;
  const held = Promise.withResolvers<void>();
  api.request = async (path, init) => {
    if (path === "/descargas/terminadas") await held.promise;
    return request(path, init);
  };
  const { descargas, sync } = setUp({ api, enlaces: { Uno: enlace(await serveVideo()) } });
  await sync();
  // Ya no toca en ninguna de las dos.
  api.cola = [];
  await descargas.reload();
  descargas.learn([juntas]);
  descargas.learn([quitada()]);

  descargas.keepQuitadas(av1);
  expect(descargas.getState().terminadas).toMatchObject([
    { number: 1, exitosa: { quitada: null } },
  ]);
  held.resolve();
  await vi.waitFor(() => expect(api.envios).toEqual([1]));
  await sync();

  expect(api.envios).toEqual([1]);
});

test("lo que terminó y la API no sabe tampoco se repite desde la Ficha que queda", async () => {
  const api = fakeApi({ ...enCola("karin", title, 1), fichas: [av1, jk] });
  const { request } = api;
  api.request = async (path, init) => {
    if (init?.method === "POST") throw new Error("Sin conexión");
    return request(path, init);
  };
  const { sync, pages } = setUp({ api, enlaces: { Uno: enlace(await serveVideo()) } });
  await sync();
  const before = ["chibi-vampire/1", "karin/1"];
  expect(pages).toEqual(before);

  api.cola = [{ ...enAnimeav1(1, 2), anteriores: quitada().anteriores }];
  await sync();

  expect(pages).toEqual([...before, "chibi-vampire/2"]);
});
