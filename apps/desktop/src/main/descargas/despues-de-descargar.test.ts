import { appendFile, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { DescargaRegistrada } from "@rice-anime/shared";
import { describe, expect, test, vi } from "vitest";
import { enJkanime } from "../testing.ts";
import {
  dir,
  downloading,
  enCola,
  enlace,
  fakeApi,
  files,
  finalFile,
  folder,
  prepareDescargas,
  serve,
  setUp,
  video,
} from "./testing-descargas.ts";

prepareDescargas();

describe("después de descargar", () => {
  /** Con los Episodios 1 y 2 de Karin ya descargados. */
  async function openDownloaded(size?: number) {
    const servidor = { size, downloads: 0 };
    const url = await serve((_request, response) => {
      servidor.downloads++;
      response.end(video(servidor.size));
    });
    const api = fakeApi(enCola("karin", "Karin", 1, 2));
    const setup = setUp({ api, enlaces: { Uno: enlace(url) } });
    await setup.sync();
    await vi.waitFor(() => expect(api.reports).toHaveLength(2));
    const { descargas } = setup;
    /** Hace una Sincronización y dice qué se sabe de cada archivo. */
    const problems = async () => {
      await descargas.checkAnime(enJkanime("karin"), "Karin");
      const { terminadas } = descargas.getState();
      return terminadas
        .toSorted((a, b) => a.number - b.number)
        .map(({ exitosa }) => exitosa?.problem);
    };
    /** Pide volver a descargar el 1, y espera a que termine. */
    const redownload = async () => {
      const { length } = api.reports;
      expect(await descargas.ask({ ...enJkanime("karin"), number: 1 }, "redownload")).toBe(true);
      await vi.waitFor(() => expect(api.reports).toHaveLength(length + 1), 5000);
    };
    return { ...setup, api, servidor, problems, redownload };
  }
  const karinFile = (name: string) => join(folder, "Karin", name);

  test("lo que sigue en su sitio está bien, aunque se le cambie el nombre o la app se reabra", async () => {
    const { problems, descargas } = await openDownloaded();
    expect(await problems()).toEqual([null, null]);
    await rename(karinFile("02.mp4"), karinFile("Karin - Episodio 2.mp4"));

    expect(await problems()).toEqual([null, null]);
    expect(descargas.getState().terminadas).toMatchObject([
      { number: 2, exitosa: { path: karinFile("Karin - Episodio 2.mp4") } },
      { number: 1, exitosa: { path: karinFile("01.mp4") } },
    ]);
  });

  test("cada Sincronización señala lo borrado y lo cambiado, y no lo baja solo", async () => {
    const { sync, descargas, api, servidor, pages } = await openDownloaded();
    await rm(karinFile("01.mp4"));
    await appendFile(karinFile("02.mp4"), "más");
    await sync();

    const seen = () =>
      descargas.getState().terminadas.map(({ number, exitosa }) => [number, exitosa?.problem]);
    await vi.waitFor(() =>
      expect(seen()).toEqual([
        [2, "changed"],
        [1, "missing"],
      ]),
    );
    expect(servidor.downloads).toBe(2);
    expect(pages).toHaveLength(2);
    expect(api.solicitudes).toEqual([]);

    // Si vuelve a estar, deja de señalarse.
    await writeFile(karinFile("01.mp4"), video());
    await sync();
    await vi.waitFor(() => expect(seen()).toContainEqual([1, null]));
  });

  test("lo que se movió a otra carpeta no está, y se comprueba también sin conexión", async () => {
    const { descargas, api, problems } = await openDownloaded();
    await mkdir(join(folder, "Vistos"));
    await rename(karinFile("01.mp4"), join(folder, "Vistos", "01.mp4"));
    api.failing = true;
    descargas.sessionChecked({ ...downloading, offline: true });

    await vi.waitFor(() =>
      expect(descargas.getState().terminadas).toMatchObject([
        { number: 2, exitosa: { problem: null } },
        { number: 1, exitosa: { problem: "missing", path: karinFile("01.mp4") } },
      ]),
    );
    await rm(join(folder, "Karin"), { recursive: true });
    expect(await problems()).toEqual(["missing", "missing"]);
  });

  test("con la Carpeta raíz desconectada no se dice nada que no se sepa", async () => {
    const { problems } = await openDownloaded();
    await rename(folder, join(dir, "desconectada"));

    expect(await problems()).toEqual([null, null]);
  });

  test("Volver a descargar baja otra vez lo que ya está, y reemplaza el archivo", async () => {
    const { servidor, problems, redownload, api, descargas } = await openDownloaded();
    servidor.size = 7000;
    await redownload();

    expect(servidor.downloads).toBe(3);
    expect(await finalFile()).toEqual(video(7000));
    expect(await files("Karin")).toEqual(["01.mp4", "02.mp4"]);
    expect(await problems()).toEqual([null, null]);
    expect(api.reports.at(-1)).toMatchObject({ number: 1, result: "completed", reason: null });
    expect(descargas.getState()).toMatchObject({
      cola: [],
      terminadas: [{ number: 1, last: null }, {}],
    });
  });

  test("mientras se vuelve a descargar, su última Descarga exitosa es la de antes, y al terminar la nueva", async () => {
    const { tested, descargas } = await openDownloaded();
    const { resolve } = tested;
    const { ultimas } = descargas.getState();
    // La del 2, que bajó después.
    const [dos] = descargas.getState().terminadas;
    expect(ultimas).toEqual([{ ...enJkanime("karin"), finishedAt: dos?.exitosa?.finishedAt }]);

    const { promise: released, resolve: release } = Promise.withResolvers<void>();
    tested.resolve = async (...wanted) => {
      await released;
      return resolve(...wanted);
    };
    await descargas.ask({ ...enJkanime("karin"), number: 2 }, "redownload");
    await vi.waitFor(() => expect(descargas.getState().current).toMatchObject({ number: 2 }));
    expect(descargas.getState().terminadas).toMatchObject([{ number: 1 }]);
    expect(descargas.getState().ultimas).toEqual(ultimas);

    release();
    await vi.waitFor(() => expect(descargas.getState().terminadas).toHaveLength(2));
    const [nueva] = descargas.getState().terminadas;
    expect(nueva?.exitosa?.finishedAt).not.toBe(dos?.exitosa?.finishedAt);
    expect(descargas.getState().ultimas).toEqual([
      { ...enJkanime("karin"), finishedAt: nueva?.exitosa?.finishedAt },
    ]);
  });

  test("Volver a descargar recupera uno que se borró", async () => {
    const { problems, redownload } = await openDownloaded();
    await rm(karinFile("01.mp4"));
    expect(await problems()).toEqual(["missing", null]);
    await redownload();

    expect(await problems()).toEqual([null, null]);
    expect(await finalFile()).toEqual(video());
  });

  test("si la nueva falla, el archivo que ya había sigue entero", async () => {
    const { tested, redownload, descargas } = await openDownloaded();
    tested.resolve = async () => null;
    await redownload();

    expect(await finalFile()).toEqual(video());
    expect(descargas.getState().terminadas).toMatchObject([
      { number: 1, exitosa: { problem: null }, last: { fallo: { reason: "no-link" } } },
      { number: 2 },
    ]);
  });

  test("si la nueva falla, la exitosa sigue registrada y su archivo se sigue comprobando", async () => {
    const { tested, redownload, descargas } = await openDownloaded();
    const { resolve } = tested;
    tested.resolve = async () => null;
    await redownload();

    await rm(karinFile("01.mp4"));
    await descargas.checkAnime(enJkanime("karin"), "Karin");
    expect(descargas.getState().terminadas).toMatchObject([
      { number: 1, exitosa: { problem: "missing" }, last: { status: "failed" } },
      { number: 2, exitosa: { problem: null }, last: null },
    ]);

    // Si después sale bien, manda la nueva y la fallida ya no cuenta.
    tested.resolve = resolve;
    await redownload();
    await descargas.checkAnime(enJkanime("karin"), "Karin");
    expect(descargas.getState().terminadas).toMatchObject([
      { number: 1, exitosa: { problem: null }, last: null },
      { number: 2 },
    ]);
  });

  test("Volver a descargar no toca uno que la app no creó, y lo explica", async () => {
    const { servidor, redownload, descargas } = await openDownloaded();
    await rm(karinFile("01.mp4"));
    await writeFile(karinFile("Episodio 1.mkv"), "del Usuario");
    await redownload();

    expect(await files("Karin")).toEqual(["02.mp4", "Episodio 1.mkv"]);
    expect(servidor.downloads).toBe(2);
    expect(descargas.getState().terminadas).toMatchObject([
      {
        number: 1,
        last: { attempts: 1, fallo: { reason: "foreign-file", path: "Episodio 1.mkv" } },
      },
      { number: 2 },
    ]);
    // Sin esperar a que otra cosa haga mirar el disco: la que bajó ya no está.
    await vi.waitFor(() =>
      expect(descargas.getState().terminadas[0]?.exitosa).toMatchObject({ problem: "changed" }),
    );
  });

  test("si se perdió el registro de esta PC, lo completa con el de la API y busca sus archivos", async () => {
    await mkdir(join(folder, "Karin"));
    await writeFile(karinFile("01.mp4"), video(1000));
    const registrada = (number: number, result: DescargaRegistrada["result"]) => ({
      ...enJkanime("karin"),
      ...{ number, result, reason: null, attempts: 1, sizeBytes: 1000 },
      finishedAt: "2026-12-20T20:00:00.000Z",
    });
    const api = fakeApi();
    api.registradas = [
      registrada(1, "completed"),
      registrada(2, "completed"),
      { ...registrada(3, "failed"), reason: "network", sizeBytes: null },
      {
        ...registrada(1, "failed"),
        ...{ reason: "network", sizeBytes: null, finishedAt: "2026-12-21T20:00:00.000Z" },
      },
    ];
    const { descargas } = setUp({ api });
    await descargas.checkAnime(enJkanime("karin"), "Karin");

    expect(descargas.getState().terminadas).toMatchObject([
      {
        number: 1,
        exitosa: { path: karinFile("01.mp4"), problem: null },
        last: { fallo: { reason: "network" } },
      },
      { number: 3, exitosa: null, last: { fallo: { reason: "network" } } },
      { number: 2, exitosa: { path: null, problem: "missing" }, last: null },
    ]);
    expect(api.reports).toEqual([]);
  });

  test("la API no dice qué dio cada Sitio: lo que falló por uno se le achaca al de su Ficha", async () => {
    const api = fakeApi();
    api.registradas = (["sitio-unresponsive", "network"] as const).map((reason, index) => ({
      ...enJkanime("karin"),
      ...{ number: index + 1, result: "failed", reason, attempts: 4, sizeBytes: null },
      finishedAt: `2026-12-2${index}T20:00:00.000Z`,
    }));
    const { descargas } = setUp({ api });
    await descargas.checkAnime(enJkanime("karin"), "Karin");

    const sitios = [{ sitio: "jkanime", found: "unresponsive", servidores: 0 }];
    expect(descargas.getState().terminadas).toMatchObject([
      { number: 2, last: { fallo: { reason: "network", sitios: [] } } },
      { number: 1, last: { fallo: { reason: "sitio-unresponsive", sitios } } },
    ]);
    // En el disco queda como llegó.
    expect(JSON.parse(await readFile(join(dir, "descargas-ana.json"), "utf8"))).toMatchObject([
      { fallo: { reason: "sitio-unresponsive", sitios: [] } },
      { fallo: { reason: "network", sitios: [] } },
    ]);
  });
});
