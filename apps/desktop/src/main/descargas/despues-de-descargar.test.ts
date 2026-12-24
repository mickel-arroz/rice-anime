import { appendFile, mkdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { DescargaRegistrada } from "@rice-anime/shared";
import { describe, expect, test, vi } from "vitest";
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
  serveVideo,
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
      const { exitosas } = await descargas.getAnime("karin", "Karin");
      return exitosas.toSorted((a, b) => a.number - b.number).map(({ problem }) => problem);
    };
    /** Pide volver a descargar el 1, y espera a que termine. */
    const redownload = async () => {
      const { length } = api.reports;
      expect(await descargas.ask("karin", 1, "redownload")).toBe(true);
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
    expect(descargas.getState().exitosas).toMatchObject([
      { number: 2, path: karinFile("Karin - Episodio 2.mp4") },
      { number: 1, path: karinFile("01.mp4") },
    ]);
  });

  test("cada Sincronización señala lo borrado y lo cambiado, y no lo baja solo", async () => {
    const { sync, descargas, api, servidor, pages } = await openDownloaded();
    await rm(karinFile("01.mp4"));
    await appendFile(karinFile("02.mp4"), "más");
    await sync();

    const seen = () =>
      descargas.getState().exitosas.map(({ number, problem }) => [number, problem]);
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
      expect(descargas.getState().exitosas).toMatchObject([
        { number: 2, problem: null },
        { number: 1, problem: "missing", path: karinFile("01.mp4") },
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
    expect(descargas.getState()).toMatchObject({ cola: [], exitosas: [{ number: 1 }, {}] });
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
    expect(descargas.getState().fallidas).toMatchObject([
      { number: 1, fallo: { reason: "no-link" } },
    ]);
  });

  test("si la nueva falla, la exitosa sigue registrada y su archivo se sigue comprobando", async () => {
    const { tested, redownload, descargas } = await openDownloaded();
    const { resolve } = tested;
    tested.resolve = async () => null;
    await redownload();

    const both = { exitosas: [{ number: 1, problem: null }], fallidas: [{ number: 1 }] };
    const shown = await descargas.getAnime("karin", "Karin");
    expect({
      ...shown,
      exitosas: shown.exitosas.filter(({ number }) => number === 1),
    }).toMatchObject(both);
    await rm(karinFile("01.mp4"));
    const { exitosas } = await descargas.getAnime("karin", "Karin");
    expect(exitosas).toContainEqual(expect.objectContaining({ number: 1, problem: "missing" }));

    // Si después sale bien, manda la nueva y la fallida ya no cuenta.
    tested.resolve = resolve;
    await redownload();
    const after = await descargas.getAnime("karin", "Karin");
    expect(after.fallidas).toEqual([]);
    expect(after.exitosas.map(({ number }) => number).toSorted()).toEqual([1, 2]);
  });

  test("Volver a descargar no toca uno que la app no creó, y lo explica", async () => {
    const { servidor, redownload, descargas } = await openDownloaded();
    await rm(karinFile("01.mp4"));
    await writeFile(karinFile("Episodio 1.mkv"), "del Usuario");
    await redownload();

    expect(await files("Karin")).toEqual(["02.mp4", "Episodio 1.mkv"]);
    expect(servidor.downloads).toBe(2);
    expect(descargas.getState().fallidas).toMatchObject([
      { number: 1, attempts: 1, fallo: { reason: "foreign-file", path: "Episodio 1.mkv" } },
    ]);
  });

  test("si se perdió el registro de esta PC, lo completa con el de la API y busca sus archivos", async () => {
    await mkdir(join(folder, "Karin"));
    await writeFile(karinFile("01.mp4"), video(1000));
    const registrada = (number: number, result: DescargaRegistrada["result"]) => ({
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
    await descargas.getAnime("karin", "Karin");

    await vi.waitFor(async () =>
      expect(await descargas.getAnime("karin", "Karin")).toMatchObject({
        exitosas: [
          { number: 2, path: null, problem: "missing" },
          { number: 1, path: karinFile("01.mp4"), problem: null },
        ],
        fallidas: [
          { number: 1, fallo: { reason: "network" } },
          { number: 3, fallo: { reason: "network" } },
        ],
      }),
    );
    expect(api.reports).toEqual([]);
  });

  test("a la vista van los últimos de cada Anime y todo lo que falta; el resto, en su Detalle", async () => {
    const numbers = Array.from({ length: 30 }, (_, index) => index + 1);
    const api = fakeApi(enCola("karin", "Karin", ...numbers));
    const { sync, descargas } = setUp({ api, enlaces: { Uno: enlace(await serveVideo()) } });
    await sync();
    await rm(karinFile("03.mp4"));
    const { exitosas } = await descargas.getAnime("karin", "Karin");

    expect(exitosas).toHaveLength(30);
    const shown = descargas.getState().exitosas;
    expect(shown.length).toBeLessThan(20);
    expect(shown).toContainEqual(expect.objectContaining({ number: 3, problem: "missing" }));
    expect(shown).toContainEqual(expect.objectContaining({ number: 30, problem: null }));
  });
});
