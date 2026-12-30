import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { AnimeEnCola } from "@rice-anime/shared";
import { expect, test, vi } from "vitest";
import {
  dir,
  downloading,
  enCola,
  enlace,
  fakeApi,
  files,
  folder,
  prepareDescargas,
  serveVideo,
  setUp,
} from "./testing-descargas.ts";

prepareDescargas();

const enAnimeAV1 = (...args: Parameters<typeof enCola>): AnimeEnCola => ({
  ...enCola(...args),
  sitio: "animeav1",
  fichas: [{ sitio: "animeav1", slug: args[0] }],
});
const readJson = async (name: string) => JSON.parse(await readFile(join(dir, name), "utf8"));

test("el mismo Episodio de dos Fichas con el mismo slug son dos Descargas, cada una en su carpeta", async () => {
  const api = fakeApi(enAnimeAV1("karin", "Karin", 1), enCola("karin", "Karin", 1));
  const { sync, descargas } = setUp({ api, enlaces: { Uno: enlace(await serveVideo()) } });
  await sync();
  await vi.waitFor(() => expect(api.reports).toHaveLength(2));

  expect(api.reports).toMatchObject([
    { sitio: "animeav1", slug: "karin", number: 1, result: "completed", reason: null },
    { sitio: "jkanime", slug: "karin", number: 1, result: "completed", reason: null },
  ]);
  expect(await files("Karin")).toEqual(["01.mp4"]);
  expect(await files("Karin (karin)")).toEqual(["01.mp4"]);
  expect(await readJson("carpetas.json")).toEqual({
    "animeav1/karin": "Karin",
    "jkanime/karin": "Karin (karin)",
  });
  expect(descargas.getState().terminadas).toHaveLength(2);
});

test("si también está ocupada la del slug, la carpeta dice el Sitio", async () => {
  await mkdir(join(folder, "Karin"));
  await mkdir(join(folder, "Karin (karin)"));
  const api = fakeApi(
    enCola("karin-2005", "Karin", 1),
    enCola("karin", "Karin", 1),
    enAnimeAV1("karin", "Karin", 1),
  );
  const { sync } = setUp({ api, enlaces: { Uno: enlace(await serveVideo()) } });
  await sync();

  expect(await files()).toEqual(["Karin", "Karin (karin)", "Karin (karin, AnimeAV1)"]);
  expect(await readJson("carpetas.json")).toEqual({
    "jkanime/karin-2005": "Karin",
    "jkanime/karin": "Karin (karin)",
    "animeav1/karin": "Karin (karin, AnimeAV1)",
  });
});

test("una que falla no cambia la del otro Sitio", async () => {
  const api = fakeApi(enAnimeAV1("karin", "Karin", 1), enCola("karin", "Karin", 1));
  const { sync, tested, descargas } = setUp({
    api,
    enlaces: { Uno: enlace(await serveVideo()) },
    retryMs: [],
  });
  const { resolve } = tested;
  tested.resolve = async (servidor) => (tested.tried.length > 1 ? resolve(servidor) : null);
  await sync();
  await vi.waitFor(() => expect(api.reports).toHaveLength(2));

  expect(descargas.getState().terminadas).toMatchObject([
    { sitio: "jkanime", number: 1, last: null },
    { sitio: "animeav1", number: 1, exitosa: null, last: { status: "failed" } },
  ]);
});

test("un Episodio solo doblado falla a la primera con su motivo, y la cola sigue", async () => {
  const api = fakeApi(enAnimeAV1("digimon-adventure", "Digimon Adventure", 1, 2));
  const { sync, tested, descargas } = setUp({ api, enlaces: { Uno: enlace(await serveVideo()) } });
  const { page } = tested;
  tested.page = async (episodio) =>
    episodio.number === 1 ? { status: "read", value: "dubbed-only" } : page(episodio);
  await sync();
  await vi.waitFor(() => expect(api.reports).toHaveLength(2));

  expect(api.reports).toMatchObject([
    { number: 1, result: "failed", reason: "dubbed-only", attempts: 1, videoServer: null },
    { number: 2, result: "completed", reason: null },
  ]);
  expect(tested.pages).toEqual(["digimon-adventure/1", "digimon-adventure/2"]);
  expect(descargas.getState().terminadas).toMatchObject([
    { number: 2, last: null },
    { number: 1, exitosa: null, last: { status: "failed", fallo: { reason: "dubbed-only" } } },
  ]);
});

test("solo espera la verificación el Episodio del Sitio que la tiene: el del libre falla, como si estuviera caído", async () => {
  const api = fakeApi(enAnimeAV1("karin", "Karin", 1), enCola("karin", "Karin", 1));
  const { descargas, tested } = setUp({ api });
  tested.page = async () => ({ status: "verification" });
  tested.passVerification = () => new Promise(() => {});
  descargas.sessionChecked(downloading);

  await vi.waitFor(() =>
    expect(descargas.getState().apartados.map(({ cause }) => cause)).toEqual([
      { name: "verification", sitio: "jkanime" },
    ]),
  );
  expect(tested.verifiedIn).toEqual(["jkanime"]);
  expect(api.reports).toMatchObject([
    { sitio: "animeav1", result: "failed", reason: "sitio-unresponsive" },
  ]);
});
