import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { AnimeEnCola, FichaRef } from "@rice-anime/shared";
import { expect, test, vi } from "vitest";
import { enJkanime } from "../testing.ts";
import {
  dir,
  downloading,
  enCola,
  enlace,
  fakeApi,
  files,
  folder,
  prepareDescargas,
  serveResumable,
  serveVideo,
  setUp,
  video,
} from "./testing-descargas.ts";

/*
 * Karin se seguía en jkanime y se emparejó con su Ficha de AnimeAV1, que tiene otro título. Desde entonces
 * le toca desde AnimeAV1, pero nada de lo de antes se pierde ni se repite.
 */

prepareDescargas();

const jk = enJkanime("karin");
const av1: FichaRef = { sitio: "animeav1", slug: "chibi-vampire" };
const fichas = [av1, jk];
const title = "Chibi Vampire";
/** Lo que toca de Karin, ya emparejado. */
const emparejado = (...episodios: number[]): AnimeEnCola => ({
  ...enCola("karin", title, ...episodios),
  ...av1,
  fichas,
});
const readJson = async (name: string) => JSON.parse(await readFile(join(dir, name), "utf8"));

test("los Episodios de la Ficha nueva van a la carpeta que el Anime ya tenía", async () => {
  const api = fakeApi(enCola("karin", "Karin", 1));
  const { sync } = setUp({ api, enlaces: { Uno: enlace(await serveVideo()) } });
  await sync();
  await vi.waitFor(() => expect(api.reports).toHaveLength(1));

  api.cola = [emparejado(2)];
  await sync();

  expect(await files()).toEqual(["Karin"]);
  expect(await files("Karin")).toEqual(["01.mp4", "02.mp4"]);
  expect(await readJson("carpetas.json")).toEqual({
    "jkanime/karin": "Karin",
    "animeav1/chibi-vampire": "Karin",
  });
});

test("si se borró esa carpeta, las dos Fichas usan la nueva", async () => {
  await writeFile(join(dir, "carpetas.json"), JSON.stringify({ "jkanime/karin": "Karin" }));
  const api = fakeApi(emparejado(2));
  const { sync } = setUp({ api, enlaces: { Uno: enlace(await serveVideo()) } });
  await sync();

  expect(await files()).toEqual([title]);
  expect(await readJson("carpetas.json")).toEqual({
    "jkanime/karin": title,
    "animeav1/chibi-vampire": title,
  });
});

test("un video que ya estaba con el título anterior no se vuelve a bajar", async () => {
  await mkdir(join(folder, "Karin"));
  await writeFile(join(folder, "Karin", "Karin - 02.mkv"), video());
  await writeFile(join(dir, "carpetas.json"), JSON.stringify({ "jkanime/karin": "Karin" }));
  const api = fakeApi(emparejado(2));
  const { sync, pages } = setUp({ api });
  await sync();

  expect(pages).toEqual([]);
  expect(api.reports).toMatchObject([{ ...av1, number: 2, reason: "already-on-disk" }]);
});

test("lo que terminó con la Ficha de antes y la API no sabe tampoco se repite", async () => {
  const api = fakeApi(enCola("karin", "Karin", 1, 2));
  // Las dos fallan, y la API todavía no lo sabe.
  const { request } = api;
  api.request = async (path, init) => {
    if (init?.method === "POST") throw new Error("Sin conexión");
    return request(path, init);
  };
  const { sync, pages, descargas } = setUp({ api, retryMs: [] });
  await sync();
  await vi.waitFor(() => expect(descargas.getState().terminadas).toHaveLength(2));
  expect(pages).toEqual(["karin/1", "karin/2"]);

  api.cola = [emparejado(1, 2, 3)];
  await sync();

  expect(pages).toEqual(["karin/1", "karin/2", "chibi-vampire/3", "karin/3"]);
  // Todo cuenta como del mismo Anime, con su título de ahora.
  const { emparejados, terminadas } = descargas.getState();
  expect(emparejados).toEqual([fichas]);
  expect(terminadas.map(({ title, number }) => [title, number])).toEqual([
    [title, 3],
    [title, 2],
    [title, 1],
  ]);
});

test("la que está bajando sigue desde donde iba, y termina una sola vez", async () => {
  const servidor = await serveResumable();
  servidor.cutAfter = servidor.bytes.length - 1000;
  const api = fakeApi(enCola("karin", "Karin", 1));
  const { tested, descargas, pages, states } = setUp({
    api,
    enlaces: { Uno: enlace(servidor.url) },
  });
  const held = Promise.withResolvers<void>();
  const { page } = tested;
  tested.page = async (episodio) => {
    await held.promise;
    return page(episodio);
  };
  descargas.sessionChecked(downloading);
  await vi.waitFor(() => expect(pages).toEqual(["karin/1"]));

  api.cola = [emparejado(1)];
  await descargas.reload();
  expect(descargas.getState().current).toMatchObject({ ...jk, number: 1 });
  expect(descargas.getState().cola).toEqual([]);
  servidor.cutAfter = null;
  held.resolve();
  await vi.waitFor(() => expect(api.reports).toHaveLength(1));
  api.cola = [];
  await vi.waitFor(() => expect(descargas.getState().current).toBeNull());

  expect(pages).toEqual(["karin/1"]);
  expect(api.reports).toMatchObject([{ ...jk, number: 1, result: "completed" }]);
  expect(states.some(({ current }) => current?.sitio === "animeav1")).toBe(false);
  expect(await files("Karin")).toEqual(["01.mp4"]);
});

test("la que está bajando se cancela también desde la otra Ficha", async () => {
  const api = fakeApi(enCola("karin", "Karin", 1));
  const { tested, descargas, pages } = setUp({ api });
  const held = Promise.withResolvers<void>();
  const { page } = tested;
  tested.page = async (episodio) => {
    await held.promise;
    return page(episodio);
  };
  descargas.sessionChecked(downloading);
  await vi.waitFor(() => expect(pages).toHaveLength(1));
  api.cola = [emparejado(1)];
  await descargas.reload();

  descargas.cancel({ ...av1, number: 2 });
  expect(api.reports).toEqual([]);
  descargas.cancel({ ...av1, number: 1 });
  held.resolve();

  await vi.waitFor(() => expect(api.reports).toMatchObject([{ number: 1, result: "cancelled" }]));
  expect(descargas.getState().terminadas).toMatchObject([
    { number: 1, title, last: { status: "cancelled" } },
  ]);
});

test("si después baja bien de la otra Ficha, el fallo de antes ya no cuenta", async () => {
  const api = fakeApi(enCola("karin", "Karin", 1));
  const { sync, tested, descargas } = setUp({
    api,
    enlaces: { MP4Upload: enlace(await serveVideo()) },
    retryMs: [],
  });
  const { resolve } = tested;
  tested.resolve = async () => null;
  await sync();
  await vi.waitFor(() => expect(api.reports).toMatchObject([{ ...jk, result: "failed" }]));

  tested.resolve = resolve;
  api.cola = [emparejado(1)];
  await sync();

  expect(descargas.getState().terminadas).toMatchObject([
    { ...av1, title, number: 1, exitosa: { problem: null }, last: null },
  ]);
});

test("al abrir el Anime se completa el historial con lo que registró la API de cada Ficha", async () => {
  const api = fakeApi();
  const comun = { attempts: 1, sizeBytes: null, finishedAt: "2026-12-20T20:00:00.000Z" };
  const { request } = api;
  api.request = async (path, init) =>
    path === "/descargas/animeav1/chibi-vampire"
      ? Response.json([
          { ...jk, ...comun, number: 1, result: "completed", reason: null },
          { ...av1, ...comun, number: 2, result: "cancelled", reason: null },
        ])
      : request(path, init);
  const { descargas } = setUp({ api });
  // No está en la cola: lo dice la lista de Seguimientos.
  descargas.learn([{ fichas, title }]);

  await descargas.checkAnime(av1, title);

  expect(descargas.getState().terminadas).toMatchObject([
    { ...av1, number: 2, last: { status: "cancelled" } },
    { ...jk, title, number: 1, exitosa: { problem: "missing" } },
  ]);
});

test("el primero que baja del Sitio de respaldo sigue en su sitio: las dos Fichas usan esa carpeta", async () => {
  const api = fakeApi(emparejado(1));
  const { sync, descargas } = setUp({
    api,
    porSitio: { jkanime: ["Desu"] },
    enlaces: { Desu: enlace(await serveVideo()) },
  });
  await sync();
  await vi.waitFor(() => expect(api.reports).toMatchObject([{ ...jk, result: "completed" }]));
  await descargas.checkAnime(av1, title);

  expect(await files(title)).toEqual(["01.mp4"]);
  // Se sabe dónde está, se pregunte por la Ficha que se pregunte.
  for (const ficha of fichas) {
    expect(descargas.pathOf({ ...ficha, number: 1 })).toBe(join(folder, title, "01.mp4"));
  }
  expect(descargas.pathOf({ ...av1, number: 2 })).toBeNull();
  expect(descargas.getState().terminadas).toMatchObject([{ exitosa: { problem: null } }]);
});

test("al reabrir la app se encuentra el video cuya carpeta solo se anotó para la otra Ficha", async () => {
  const api = fakeApi(emparejado(1));
  const { sync, descargas } = setUp({
    api,
    porSitio: { jkanime: ["Desu"] },
    enlaces: { Desu: enlace(await serveVideo()) },
  });
  await sync();
  await vi.waitFor(() => expect(api.reports).toHaveLength(1));
  descargas.dispose();
  // Con otro nombre, solo se reconoce en la carpeta de su Anime.
  await rename(join(folder, title, "01.mp4"), join(folder, title, "Episodio 1.mp4"));
  // Como la dejaba la versión anterior.
  await writeFile(
    join(dir, "carpetas.json"),
    JSON.stringify({ [`${av1.sitio}/${av1.slug}`]: title }),
  );

  api.cola = [];
  const reopened = setUp({ api });
  await reopened.sync();
  await vi.waitFor(() =>
    expect(reopened.descargas.getState().terminadas).toMatchObject([
      { exitosa: { problem: "missing" } },
    ]),
  );
  // La lista de Seguimientos dice que las dos son el mismo Anime.
  reopened.descargas.learn([{ fichas, title }]);

  await vi.waitFor(() =>
    expect(reopened.descargas.getState().terminadas).toMatchObject([
      { exitosa: { problem: null } },
    ]),
  );
});
