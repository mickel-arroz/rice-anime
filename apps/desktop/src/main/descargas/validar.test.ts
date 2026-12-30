import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  type AnimeEnCola,
  type DescargaRegistrada,
  type FichaRef,
  type FichasDeAnime,
  sitiosConocidos,
} from "@rice-anime/shared";
import { expect, test, vi } from "vitest";
import type { Validacion } from "../../shared/validar.ts";
import { enJkanime } from "../testing.ts";
import {
  dir,
  downloading,
  enCola,
  enlace,
  fakeApi,
  files,
  folder,
  pedido,
  prepareDescargas,
  serveVideo,
  setUp,
  video,
} from "./testing-descargas.ts";

/* "Validar" un Anime: encuentra en su carpeta los Episodios que ya estaban, y no descarga nada. */

prepareDescargas();

const jk = enJkanime("karin");
const av1: FichaRef = { sitio: "animeav1", slug: "chibi-vampire" };
const upTo = (last: number, first = 1) =>
  Array.from({ length: last - first + 1 }, (_, index) => first + index);

/** Lo que la API dice de Karin, con esas Fichas y los Episodios de todas. */
function catalogo(
  numbers: number[],
  titles: [FichaRef, string][] = [[jk, "Karin"]],
): FichasDeAnime {
  const detectedAt = "2026-12-24T20:00:00.000Z";
  return {
    sitios: sitiosConocidos.map(({ id }) => {
      const found = titles.find(([{ sitio }]) => sitio === id);
      if (!found) return { sitio: id, estado: "missing", ficha: null };
      const [{ slug }, title] = found;
      return {
        ...{ sitio: id, estado: "paired" },
        ficha: { slug, title, imageUrl: null, isListed: true, episodios: null },
      };
    }),
    episodios: numbers.map((number) => ({ number, detectedAt })),
    estado: undefined,
  };
}
const lasDos: [FichaRef, string][] = [
  [av1, "Chibi Vampire"],
  [jk, "Karin"],
];

/** Pone videos en una carpeta de la Carpeta raíz. */
async function putVideos(carpeta: string, names: string[], size?: number) {
  await mkdir(join(folder, carpeta), { recursive: true });
  for (const name of names) await writeFile(join(folder, carpeta, name), video(size));
}
const fileNames = (numbers: number[]) =>
  numbers.map((number) => `${String(number).padStart(2, "0")}.mp4`);

type Descargas = ReturnType<typeof setUp>["descargas"];
/** Nadie elige otra Carpeta raíz. */
const { signal } = new AbortController();
const validar = (descargas: Descargas, anime: FichasDeAnime, startEpisodio = 1) =>
  descargas.validar(anime, { title: "Karin", startEpisodio }, signal);
const done = (
  nuevos: number[],
  enCarpeta: number,
  faltan: number[] | null,
  enCola: number[] = [],
): Validacion => ({ status: "done", nuevos, enCarpeta, faltan, enCola });
/** Lo que está bien descargado, de menor a mayor. */
const descargados = (descargas: Descargas) =>
  descargas
    .getState()
    .terminadas.filter(({ exitosa, last }) => exitosa?.problem === null && !last)
    .map(({ number }) => number)
    .toSorted((a, b) => a - b);

/** Con la Descarga de otro Anime a la mitad, y detrás de ella lo que se diga: así nada más se mueve. */
async function openBusy(...cola: AnimeEnCola[]) {
  const api = fakeApi(enCola("bleach", "Bleach", 1), ...cola);
  const setup = setUp({ api });
  setup.tested.page = () => new Promise(() => {});
  setup.descargas.sessionChecked(downloading);
  await setup.descargas.synced();
  await vi.waitFor(() => expect(setup.pages).toEqual(["bleach/1"]));
  return { ...setup, api };
}

test("al reinstalar, los 26 que ya estaban quedan como descargados, en una sola petición", async () => {
  await putVideos("Karin", fileNames(upTo(26)));
  const api = fakeApi();
  const { descargas, sync, pages, notified } = setUp({ api });
  await sync();

  expect(await validar(descargas, catalogo(upTo(28)))).toEqual(done(upTo(26), 26, [27, 28]));

  expect(descargados(descargas)).toEqual(upTo(26));
  const [last] = descargas.getState().terminadas;
  const path = join(folder, "Karin", "26.mp4");
  expect(last).toMatchObject({ ...jk, number: 26, exitosa: { path, alreadyOnDisk: true } });
  await vi.waitFor(() => expect(api.envios).toEqual([26]));
  expect(api.reports.map(({ number }) => number)).toEqual(upTo(26));
  expect(api.reports[0]).toMatchObject({
    ...{ ...jk, number: 1, result: "completed", reason: "already-on-disk" },
    ...{ videoServer: null, sizeBytes: 5000 },
  });
  // Ni visita ningún Sitio, ni avisa de cada uno, ni toca la carpeta.
  expect(pages).toEqual([]);
  expect(notified).toEqual([]);
  expect(await files("Karin")).toEqual(fileNames(upTo(26)));
});

test("repetirlo no registra nada otra vez, y encuentra lo que se añadió", async () => {
  await putVideos("Karin", fileNames([1, 2]));
  const api = fakeApi();
  const { descargas, sync } = setUp({ api });
  await sync();
  await validar(descargas, catalogo(upTo(4)));
  await vi.waitFor(() => expect(api.reports).toHaveLength(2));
  expect(await validar(descargas, catalogo(upTo(4)))).toEqual(done([], 2, [3, 4]));

  await putVideos("Karin", fileNames([3]));
  // Dos a la vez: solo una lo registra, sea cual sea.
  const juntas = await Promise.all([
    validar(descargas, catalogo(upTo(4))),
    validar(descargas, catalogo(upTo(4))),
  ]);

  expect(juntas).toContainEqual(done([3], 3, [4]));
  expect(juntas).toContainEqual(done([], 3, [4]));
  await vi.waitFor(() => expect(api.envios).toEqual([2, 1]));
});

test("reconoce los nombres que ya reconoce al descargar; uno dudoso o vacío no cuenta", async () => {
  await putVideos("Karin", [
    "01.mp4",
    "Karin - Episodio 2.mkv",
    "Karin 03 [1080p].mp4",
    "Bleach 4.mp4",
  ]);
  await putVideos("Karin", ["7.5.mp4", "99.mp4", "06.txt"]);
  await writeFile(join(folder, "Karin", "05.mp4"), "");
  await writeFile(join(folder, "Karin", "08.part"), video());
  const { descargas, sync } = setUp({ api: fakeApi() });
  await sync();

  // El 7.5 es especial, y el 1, anterior al inicio. El 99 no está en el Catálogo.
  const anime = catalogo([...upTo(7), 7.5, 8]);
  expect(await validar(descargas, anime, 2)).toEqual(done([1, 2, 7.5], 3, upTo(8, 3)));
  expect(descargados(descargas)).toEqual([1, 2, 7.5]);
});

test("sin carpeta del Anime no encuentra ninguno, y no crea nada", async () => {
  await putVideos("Bleach", ["01.mp4"]);
  const { descargas, sync } = setUp({ api: fakeApi() });
  await sync();

  expect(await validar(descargas, catalogo([1, 2]))).toEqual(done([], 0, [1, 2]));
  expect(await files()).toEqual(["Bleach"]);
});

test("encuentra la carpeta con el título de la otra Ficha, y lo siguiente se baja en ella", async () => {
  await putVideos("Karin", fileNames([1, 2]));
  const api = fakeApi();
  const { descargas, sync } = setUp({ api, enlaces: { Uno: enlace(await serveVideo()) } });
  await sync();

  const anime = catalogo([1, 2, 3], lasDos);
  expect(await validar(descargas, anime)).toEqual(done([1, 2], 2, [3]));

  api.cola = [
    { ...enCola("karin", "Chibi Vampire", 3), ...av1, fichas: [av1, jk], title: "Chibi Vampire" },
  ];
  await sync();
  expect(await files()).toEqual(["Karin"]);
  expect(await files("Karin")).toEqual(fileNames([1, 2, 3]));
});

test("si ya tiene una carpeta con videos sigue en ella, y encuentra también los de la otra", async () => {
  await putVideos("Karin", fileNames([1, 2]));
  const api = fakeApi({ ...enCola("chibi-vampire", "Chibi Vampire", 3), ...av1, fichas: [av1] });
  const { descargas, sync } = setUp({ api, enlaces: { Uno: enlace(await serveVideo()) } });
  await sync();
  expect(await files()).toEqual(["Chibi Vampire", "Karin"]);

  const anime = catalogo([1, 2, 3], lasDos);
  expect(await validar(descargas, anime)).toEqual(done([1, 2], 3, []));
  // Siguen estando después de comprobar los archivos, también al volver a abrir la app.
  await descargas.checkAnime(av1, "Chibi Vampire");
  expect(descargados(descargas)).toEqual([1, 2, 3]);
  await vi.waitFor(() => expect(api.reports).toHaveLength(3));
  descargas.dispose();
  const reopened = setUp({ api }).descargas;
  await reopened.checkAnime(av1, "Chibi Vampire");
  expect(descargados(reopened)).toEqual([1, 2, 3]);
});

test("una carpeta vacía que ya usaba no le quita el sitio a la que tiene los videos", async () => {
  await mkdir(join(folder, "Chibi Vampire"));
  await writeFile(
    join(dir, "carpetas.json"),
    JSON.stringify({ "animeav1/chibi-vampire": "Chibi Vampire" }),
  );
  await putVideos("Karin", fileNames([1]));
  const { descargas, sync } = setUp({ api: fakeApi() });
  await sync();

  expect(await validar(descargas, catalogo([1, 2], lasDos))).toEqual(done([1], 1, [2]));
  expect(JSON.parse(await readFile(join(dir, "carpetas.json"), "utf8"))).toEqual({
    "animeav1/chibi-vampire": "Karin",
    "jkanime/karin": "Karin",
  });
});

test("no toma la carpeta que usa otro Anime", async () => {
  await putVideos("Karin", fileNames([1]));
  await writeFile(join(dir, "carpetas.json"), JSON.stringify({ "jkanime/karin-tv": "Karin" }));
  const { descargas, sync } = setUp({ api: fakeApi() });
  await sync();

  expect(await validar(descargas, catalogo([1]))).toEqual(done([], 0, [1]));
});

test("uno en cola sale de ella; la que está en curso no se toca", async () => {
  const { descargas, api } = await openBusy(enCola("karin", "Karin", 2, 3));
  await putVideos("Karin", fileNames([1, 2]));
  await putVideos("Bleach", ["01.mp4"]);

  expect(await validar(descargas, catalogo([1, 2, 3]))).toEqual(done([1, 2], 2, [], [3]));
  expect(descargas.getState()).toMatchObject({
    current: { slug: "bleach", number: 1 },
    cola: [{ slug: "karin", episodios: [{ number: 3 }] }],
  });
  await vi.waitFor(() => expect(api.reports).toHaveLength(2));

  const bleach = catalogo([1], [[enJkanime("bleach"), "Bleach"]]);
  expect(await validar(descargas, bleach)).toEqual(done([], 1, []));
  expect(descargas.getState().current).toMatchObject({ slug: "bleach", number: 1 });
  expect(api.reports).toHaveLength(2);
});

test("uno que falló, uno cancelado y uno que te espera pasan a descargados", async () => {
  const api = fakeApi(enCola("karin", "Karin", 1, 2, 3, 4));
  const { descargas, tested } = setUp({ api, servidores: [{ name: "Uno" }], retryMs: [] });
  tested.passVerification = () => new Promise(() => {});
  const cancelled = Promise.withResolvers<void>();
  tested.page = async ({ number }) => {
    if (number === 3) return { status: "verification" };
    if (number === 2) await cancelled.promise;
    if (number === 4) await new Promise(() => {});
    return { status: "read", value: [] };
  };
  descargas.sessionChecked(downloading);
  const { getState } = descargas;
  await vi.waitFor(() => expect(getState().current?.number).toBe(2));
  descargas.cancel({ ...jk, number: 2 });
  cancelled.resolve();
  await vi.waitFor(() => expect(getState().current?.number).toBe(4));
  // Ya miró la carpeta: si no, encontraría el video que se pone después.
  await vi.waitFor(() => expect(tested.pages).toContain("karin/4"));
  expect(getState().apartados).toMatchObject([{ number: 3 }]);
  expect(getState().terminadas).toMatchObject([
    { number: 2, last: { status: "cancelled" } },
    { number: 1, last: { status: "failed" } },
  ]);

  await putVideos("Karin", fileNames([1, 2, 3, 4]));
  expect(await validar(descargas, catalogo([1, 2, 3, 4]))).toEqual(done([1, 2, 3], 4, []));

  expect(descargados(descargas)).toEqual([1, 2, 3]);
  expect(getState()).toMatchObject({ apartados: [], current: { number: 4 } });
});

test("lo que ya bajó no se registra otra vez, aunque aquí se perdiera; solo se sabe dónde está", async () => {
  await putVideos("Karin", fileNames([1]));
  const api = fakeApi();
  const registrada: DescargaRegistrada = {
    ...{ ...jk, number: 1, result: "completed", reason: null, videoServer: "Uno", attempts: 1 },
    ...{ sizeBytes: 5000, finishedAt: "2026-12-24T20:00:00.000Z" },
  };
  api.registradas = [registrada];
  const { descargas, sync } = setUp({ api });
  await sync();

  expect(await validar(descargas, catalogo([1, 2]))).toEqual(done([], 1, [2]));
  const path = join(folder, "Karin", "01.mp4");
  expect(descargas.getState().terminadas).toMatchObject([
    { number: 1, exitosa: { path, alreadyOnDisk: false, finishedAt: registrada.finishedAt } },
  ]);
  expect(api.reports).toEqual([]);
});

for (const [result, size] of [
  ["failed", 5000],
  ["failed", 6000],
  ["cancelled", 6000],
] as const) {
  test(`uno que ya bajó, con otra Descarga después (${result}) y su video de ${size} bytes en la carpeta, queda como descargado también en la API`, async () => {
    await putVideos("Karin", fileNames([1]), size);
    const api = fakeApi();
    const comun = { ...jk, number: 1, videoServer: "Uno", attempts: 1 };
    const finishedAt = "2026-12-24T20:00:00.000Z";
    api.registradas = [
      { ...comun, result: "completed", reason: null, sizeBytes: 5000, finishedAt },
      {
        ...{ ...comun, result, reason: result === "failed" ? "no-link" : null, sizeBytes: null },
        finishedAt: "2026-12-25T20:00:00.000Z",
      },
    ];
    const { descargas, sync } = setUp({ api });
    await sync();
    await descargas.checkAnime(jk, "Karin");
    const { ultimas } = descargas.getState();
    expect(ultimas).toEqual([{ ...jk, finishedAt }]);

    expect(await validar(descargas, catalogo([1, 2]))).toEqual(done([1], 1, [2]));
    expect(descargados(descargas)).toEqual([1]);
    await vi.waitFor(() => expect(api.reports).toHaveLength(1));
    expect(api.reports[0]).toMatchObject({
      ...{ ...jk, number: 1, result: "completed", reason: "already-on-disk", sizeBytes: size },
    });
    // No es una Descarga nueva: su Anime no sube en "Más reciente", y se sigue sabiendo de dónde salió.
    expect(descargas.getState().ultimas).toEqual(ultimas);
    expect(descargas.getState().terminadas).toMatchObject([
      { exitosa: { alreadyOnDisk: false, origen: { videoServer: "Uno" }, finishedAt } },
    ]);

    expect(await validar(descargas, catalogo([1, 2]))).toEqual(done([], 1, [2]));
    expect(api.reports).toHaveLength(1);
  });
}

test("los que nunca bajaron y los que hay que recuperar se cuentan a la API en una sola petición", async () => {
  await putVideos("Karin", fileNames(upTo(4)));
  const api = fakeApi();
  const comun = { ...jk, number: 3, videoServer: null, attempts: 1 };
  api.registradas = [
    {
      ...{ ...comun, result: "completed", reason: null, sizeBytes: 5000 },
      finishedAt: "2026-12-24T20:00:00.000Z",
    },
    {
      ...{ ...comun, result: "cancelled", reason: null, sizeBytes: null },
      finishedAt: "2026-12-25T20:00:00.000Z",
    },
  ];
  const { descargas, sync } = setUp({ api });
  await sync();

  expect(await validar(descargas, catalogo(upTo(5)))).toEqual(done(upTo(4), 4, [5]));
  await vi.waitFor(() => expect(api.reports).toHaveLength(4));
  expect(api.envios).toEqual([4]);
});

test("uno de una Ficha que se quitó sigue esperando lo que diga el Usuario, aunque después fallara otra", async () => {
  await putVideos("Karin", fileNames([1]));
  const api = fakeApi();
  const comun = { ...jk, number: 1, videoServer: null, attempts: 1 };
  api.registradas = [
    {
      ...{ ...comun, result: "completed", reason: null, sizeBytes: 5000 },
      finishedAt: "2026-12-24T20:00:00.000Z",
    },
    {
      ...{ ...comun, result: "failed", reason: "no-link", sizeBytes: null },
      finishedAt: "2026-12-25T20:00:00.000Z",
    },
  ];
  const { descargas, sync } = setUp({ api });
  await sync();
  await descargas.checkAnime(jk, "Karin");
  descargas.learn([{ fichas: [av1, jk], title: "Karin" }]);
  const removedAt = new Date().toISOString();
  descargas.learn([{ fichas: [av1], title: "Karin", anteriores: [{ ...jk, removedAt }] }]);
  const antes = descargas.getState().terminadas;
  expect(antes).toMatchObject([{ exitosa: { quitada: jk }, last: { status: "failed" } }]);

  api.registradas = [];
  expect(await validar(descargas, catalogo([1], [[av1, "Karin"]]))).toEqual(done([], 1, []));
  expect(descargas.getState().terminadas).toEqual(antes);
  expect(api.reports).toEqual([]);
});

test("si se pidió volver a descargarlo sigue en la cola, aunque la anterior fallara y su video esté", async () => {
  await putVideos("Karin", fileNames([1]));
  const { descargas, api } = await openBusy(pedido("karin", "Karin", 1));
  const comun = { ...jk, number: 1, videoServer: null, attempts: 1 };
  api.registradas = [
    {
      ...{ ...comun, result: "completed", reason: null, sizeBytes: 5000 },
      finishedAt: "2026-12-24T20:00:00.000Z",
    },
    {
      ...{ ...comun, result: "failed", reason: "no-link", sizeBytes: null },
      finishedAt: "2026-12-25T20:00:00.000Z",
    },
  ];
  expect(await validar(descargas, catalogo([1]))).toEqual(done([], 1, []));
  expect(descargas.getState().cola).toMatchObject([{ slug: "karin", episodios: [{ number: 1 }] }]);
  expect(api.reports).toEqual([]);
});

test("si la API no responde al registrarlos, se envían después, todos juntos", async () => {
  await putVideos("Karin", fileNames(upTo(3)));
  const api = fakeApi();
  const { descargas, sync } = setUp({ api });
  await sync();
  api.failingReports = true;

  expect(await validar(descargas, catalogo(upTo(3)))).toEqual(done(upTo(3), 3, []));
  expect(descargados(descargas)).toEqual(upTo(3));
  expect(api.reports).toEqual([]);

  // También si la app se cierra antes.
  descargas.dispose();
  api.failingReports = false;
  const reopened = setUp({ api });
  await reopened.sync();
  await vi.waitFor(() => expect(api.envios).toEqual([3]));
  await reopened.sync();
  expect(api.envios).toEqual([3]);
});

test("una que la API no conoce no detiene a las demás, y se vuelve a enviar", async () => {
  await putVideos("Karin", fileNames(upTo(3)));
  const api = fakeApi();
  const { descargas, sync } = setUp({ api });
  await sync();
  api.unknown = [2];
  await validar(descargas, catalogo(upTo(3)));
  await vi.waitFor(() => expect(api.reports.map(({ number }) => number)).toEqual([1, 3]));

  api.unknown = [];
  await sync();
  await vi.waitFor(() => expect(api.reports.map(({ number }) => number)).toEqual([1, 3, 2]));
});

test("una que no cumple el contrato no detiene a las que se envían con ella", async () => {
  const api = fakeApi(enCola("karin", "Karin", 6));
  api.failingReports = true;
  // La API no acepta un nombre tan largo.
  const servidor = "Uno".repeat(20);
  const enlaces = { [servidor]: enlace(await serveVideo()) };
  const { descargas, sync } = setUp({ api, enlaces });
  await sync();
  api.failingReports = false;
  const others = upTo(9).filter((number) => number !== 6);
  await putVideos("Karin", fileNames(others));
  await validar(descargas, catalogo(upTo(9)));

  await vi.waitFor(() => expect(api.reports.map(({ number }) => number)).toEqual(others));
  expect(descargados(descargas)).toEqual(upTo(9));
  // Tampoco se repite: aquí ya bajó.
  await sync();
  expect(api.envios).toEqual([8]);
  expect(api.rejectedReports).toBe(0);
});

test.each([400, 401, 500])("con un error %i no se insiste con cada una", async (status) => {
  await putVideos("Karin", fileNames(upTo(4)));
  const api = fakeApi();
  const { descargas, sync } = setUp({ api });
  await sync();
  api.reportsStatus = status;
  await validar(descargas, catalogo(upTo(4)));
  await vi.waitFor(() => expect(api.rejectedReports).toBe(1));
  await new Promise(setImmediate);
  expect(api.rejectedReports).toBe(1);
  expect(api.reports).toEqual([]);
});

test("sin Carpeta raíz, o si no se puede leer, lo dice y no cambia nada", async () => {
  await putVideos("Karin", fileNames([1]));
  const { descargas, sync, tested } = setUp({ api: fakeApi() });
  await sync();
  tested.isPlugged = false;
  expect(await validar(descargas, catalogo([1]))).toEqual({
    ...{ status: "no-folder", path: folder, problem: "missing" },
  });

  tested.isPlugged = true;
  // Desaparece entre que se abre y que se lee.
  tested.onRootOpened = () => rename(folder, join(dir, "otra"));
  expect(await validar(descargas, catalogo([1]))).toEqual({ status: "unreadable", path: folder });
  expect(descargas.getState().terminadas).toEqual([]);
});

test("si se elige otra Carpeta raíz mientras busca, no guarda nada de la anterior", async () => {
  await putVideos("Karin", fileNames([1]));
  const carpetas = JSON.stringify({ "jkanime/bleach": "Bleach" });
  await writeFile(join(dir, "carpetas.json"), carpetas);
  const api = fakeApi();
  const { descargas, sync, tested } = setUp({ api });
  await sync();
  const carpeta = new AbortController();
  tested.onRootOpened = async () => carpeta.abort();

  const seguido = { title: "Karin", startEpisodio: 1 };
  expect(await descargas.validar(catalogo([1]), seguido, carpeta.signal)).toEqual({
    status: "failed",
  });
  expect(descargas.getState().terminadas).toEqual([]);
  expect(api.reports).toEqual([]);
  // Tampoco dónde estaban: lo siguiente no tiene por qué ir ahí.
  expect(await readFile(join(dir, "carpetas.json"), "utf8")).toBe(carpetas);
});

test("si no se sabe qué registró la API, o qué está en cola, no lo inventa", async () => {
  await putVideos("Karin", fileNames([1]));
  const api = fakeApi();
  api.failing = true;
  const { descargas } = setUp({ api });
  expect(await validar(descargas, catalogo([1, 2]))).toEqual({ status: "failed" });

  api.failing = false;
  expect(await validar(descargas, catalogo([1, 2]))).toEqual(done([1], 1, null));
});

test("los que solo tiene en un Sitio apagado se encuentran en la carpeta, y no cuentan como que faltan", async () => {
  await putVideos("Karin", fileNames([3]));
  const { descargas, sync } = setUp({ api: fakeApi() });
  await sync();

  const anime = { ...catalogo(upTo(4)), noDisponibles: [3, 4] };
  expect(await validar(descargas, anime)).toEqual(done([3], 1, [1, 2]));
});
