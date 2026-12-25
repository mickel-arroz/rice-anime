import { mkdir, readFile, truncate, writeFile } from "node:fs/promises";
import { join } from "node:path";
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
  karin,
  MB,
  prepareDescargas,
  serveResumable,
  serveVideo,
  setUp,
  stagesOf,
  video,
} from "./testing-descargas.ts";

/*
 * Lo que F5 dejó en los archivos de la app, escrito aquí tal como lo guardaba: sin el Sitio, y con
 * motivos que nombraban a jkanime. Al actualizar no se puede perder nada.
 */

prepareDescargas();

const write = (name: string, data: unknown) => writeFile(join(dir, name), JSON.stringify(data));
const readJson = async (name: string) => JSON.parse(await readFile(join(dir, name), "utf8"));
const noConnection = () => {
  const api = fakeApi();
  api.failing = true;
  return Object.assign(api, {
    request: async (): Promise<Response> => {
      throw new Error("Sin conexión");
    },
  });
};

test("una Descarga que F5 dejó a medias sigue desde donde quedó, y en su carpeta", async () => {
  // La recuerda por su slug: por el nombre no se sabría que es la suya.
  await mkdir(join(folder, "La de la bruja"));
  await write("carpetas.json", { karin: "La de la bruja" });
  const servidor = await serveResumable();
  servidor.cutAfter = 2 * MB;
  servidor.stalls = true;
  const enlaces = { Uno: enlace(servidor.url) };
  const before = setUp({ api: karin(), enlaces, stallMs: 5000 });
  before.descargas.sessionChecked(downloading);
  await vi.waitFor(() =>
    expect(before.descargas.getState().current?.stage).toMatchObject({ receivedBytes: 2 * MB }),
  );
  await before.descargas.stop();
  before.descargas.dispose();
  expect(await files("La de la bruja")).toEqual(["01.part"]);
  // F5 lo escribía seguido: pesaba lo que llevaba.
  await truncate(join(folder, "La de la bruja", "01.part"), 2 * MB);
  await write("carpetas.json", { karin: "La de la bruja" });
  await write("a-medias.json", {
    "karin/1": {
      servidor: "Uno",
      playerUrl: "https://Uno.example/",
      totalBytes: 3 * MB,
      etag: '"uno"',
      lastModified: null,
      extension: "mp4",
      isExhausted: false,
    },
  });

  servidor.cutAfter = null;
  const after = setUp({ api: karin(), enlaces });
  await after.sync();

  expect(servidor.ranges).toEqual([undefined, `bytes=${MB}-`]);
  expect(stagesOf(after.states, "downloading")[0]).toMatchObject({
    resumed: { fromBytes: 2 * MB, sinceClose: true },
  });
  expect(await files()).toEqual(["La de la bruja"]);
  expect(await readFile(join(folder, "La de la bruja", "01.mp4"))).toEqual(servidor.bytes);
  expect(await readJson("a-medias.json")).toEqual({});
});

test("la carpeta de cada Anime sigue siendo la suya, y lo nuevo se suma", async () => {
  await mkdir(join(folder, "La de la bruja"));
  await mkdir(join(folder, "Bleach"));
  await write("carpetas.json", { karin: "La de la bruja", bleach: "Bleach" });
  const api = fakeApi(enCola("karin", "Karin", 1), enCola("toriko", "Toriko", 1));
  const { sync } = setUp({ api, enlaces: { Uno: enlace(await serveVideo()) } });
  await sync();

  expect(await files()).toEqual(["Bleach", "La de la bruja", "Toriko"]);
  expect(await files("La de la bruja")).toEqual(["01.mp4"]);
  expect(await readJson("carpetas.json")).toEqual({
    "jkanime/karin": "La de la bruja",
    "jkanime/bleach": "Bleach",
    "jkanime/toriko": "Toriko",
  });
});

test("sin conexión sigue con la cola que guardó F5", async () => {
  await write("cola-ana.json", [
    {
      slug: "karin",
      title: "Karin",
      startEpisodio: 1,
      episodios: [{ number: 1, isAgain: false, isRequested: false, readyAt: null }],
    },
  ]);
  const { sync } = setUp({
    api: noConnection(),
    enlaces: { Uno: enlace(await serveVideo()) },
  });
  await sync();

  expect(await readFile(join(folder, "Karin", "01.mp4"))).toEqual(video());
});

test("lo que terminó con F5 sigue a la vista, y lo que faltaba por registrar se registra", async () => {
  await mkdir(join(folder, "Karin"));
  await writeFile(join(folder, "Karin", "01.mp4"), video());
  const comun = { slug: "karin", title: "Karin", startEpisodio: 1, attempts: 1 };
  const hour = (time: string) => ({
    startedAt: `2026-12-24T${time}:00.000Z`,
    finishedAt: `2026-12-24T${time}:30.000Z`,
  });
  const fallo = { servidores: 2, path: null, saved: null };
  await write("descargas-ana.json", [
    {
      ...{ ...comun, ...hour("10:00"), number: 1, sent: true, status: "completed" },
      ...{ path: join(folder, "Karin", "01.mp4"), sizeBytes: 5000 },
      ...{ videoServer: "VOE", alreadyOnDisk: false },
    },
    {
      ...{ ...comun, ...hour("10:01"), number: 2, sent: false, status: "failed", attempts: 4 },
      ...{ fallo: { ...fallo, reason: "jkanime-unresponsive" }, videoServer: null },
    },
    {
      ...{ ...comun, ...hour("10:02"), number: 3, sent: false, status: "failed", attempts: 4 },
      ...{ fallo: { ...fallo, reason: "jkanime-changed" }, videoServer: null },
    },
    {
      ...{ ...comun, ...hour("10:03"), number: 4, sent: false, status: "failed", attempts: 4 },
      ...{ fallo: { ...fallo, reason: "jkanime-verification" }, videoServer: "VOE" },
    },
    { ...comun, ...hour("10:04"), number: 5, sent: true, status: "cancelled" },
  ]);
  const api = fakeApi();
  const { descargas, sync } = setUp({ api });
  await sync();
  await vi.waitFor(() => expect(api.reports).toHaveLength(3));

  const { sitio, slug } = enJkanime("karin");
  expect(api.reports).toMatchObject([
    { sitio, slug, number: 2, result: "failed", reason: "sitio-unresponsive" },
    { sitio, slug, number: 3, result: "failed", reason: "sitio-changed" },
    { sitio, slug, number: 4, result: "failed", reason: "sitio-verification" },
  ]);
  // F5 solo miraba jkanime.
  const por = (found: string) => ({ sitios: [{ sitio: "jkanime", found }] });
  expect(descargas.getState().terminadas).toMatchObject([
    { sitio, slug, number: 5, last: { status: "cancelled" } },
    {
      sitio,
      slug,
      number: 4,
      last: { fallo: { reason: "sitio-verification", ...por("verification") } },
    },
    { sitio, slug, number: 3, last: { fallo: { reason: "sitio-changed", ...por("changed") } } },
    {
      sitio,
      slug,
      number: 2,
      last: { fallo: { reason: "sitio-unresponsive", ...por("unresponsive") } },
    },
    { sitio, slug, number: 1, exitosa: { problem: null }, last: null },
  ]);
});
