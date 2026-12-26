import { expect, test, vi } from "vitest";
import type { WaitCause } from "../../shared/descargas.ts";
import { DiskError } from "../file-guard.ts";
import { TransientEnlaceError } from "./servidor-http.ts";
import {
  downloading,
  enCola,
  enlace,
  fakeApi,
  files,
  finalFile,
  folder,
  GB,
  karin,
  MB,
  prepareDescargas,
  type SetUp,
  serveResumable,
  serveVideo,
  setUp,
  stagesOf,
  video,
} from "./testing-descargas.ts";
import { bytesOf } from "./tramos.ts";
import type { Transport } from "./transporte.ts";

prepareDescargas();

type NoSpace = Extract<WaitCause, { name: "no-space" }>;

function open(url: string, more: Partial<SetUp> = {}) {
  const api = more.api ?? karin();
  const opened = setUp({ enlaces: { Uno: enlace(url) }, ...more, api });
  const { descargas } = opened;
  return {
    ...opened,
    api,
    start: () => descargas.sessionChecked(downloading),
    /** Espera a que la cola quede parada por eso. */
    waitsFor: (cause: Partial<NoSpace>) =>
      vi.waitFor(() =>
        expect(descargas.getState().current?.stage).toMatchObject({
          name: "waiting",
          cause: { name: "no-space", path: folder, ...cause },
        }),
      ),
  };
}

test("con menos de 10 GB libres la cola espera, avisa una vez y dice cuánto falta; con 10 GB sigue sola", async () => {
  const servidor = await serveResumable();
  const { descargas, tested, notified, api, pages, start, waitsFor } = open(servidor.url);
  tested.freeBytes = 7 * GB;
  start();
  await waitsFor({ rule: "minimum", missingBytes: 3 * GB });
  // Libera algo, pero le falta un byte.
  tested.freeBytes = 10 * GB - 1;
  descargas.resume();
  await waitsFor({ rule: "minimum", missingBytes: 1 });
  expect(notified).toEqual(["Espera: no-space"]);
  expect(api.reports).toEqual([]);
  expect(pages).toEqual([]);
  expect(await files()).toEqual([]);

  tested.freeBytes = 10 * GB;
  await vi.waitFor(() => expect(api.reports).toMatchObject([{ attempts: 1 }]));
  expect(await finalFile()).toEqual(servidor.bytes);
  expect(notified).toEqual(["Espera: no-space", "Karin, Episodio 1"]);
});

test.each([
  ["Volver a descargar", { isAgain: true, isRequested: true, readyAt: null }],
  ["Descargar también aquí", { isAgain: false, isRequested: true, readyAt: null }],
])("tampoco empieza lo que se pidió con «%s»", async (_button, asked) => {
  const api = fakeApi({ ...enCola("karin", "Karin"), episodios: [{ number: 1, ...asked }] });
  const { tested, pages, start, waitsFor } = open(await serveVideo(), { api });
  tested.freeBytes = 9 * GB;
  start();
  await waitsFor({ rule: "minimum", missingBytes: GB });
  expect(pages).toEqual([]);

  tested.freeBytes = 10 * GB;
  await vi.waitFor(() => expect(api.reports).toMatchObject([{ result: "completed" }]));
});

test("la que ya está bajando termina aunque quede menos, y la siguiente espera", async () => {
  const servidor = await serveResumable();
  const api = fakeApi(enCola("karin", "Karin", 1, 2));
  const { tested, descargas, start, waitsFor } = open(servidor.url, { api });
  tested.freeBytes = 10 * GB;
  const { resolve } = tested;
  tested.resolve = async (one) => {
    tested.freeBytes = 4 * GB;
    return resolve(one);
  };
  start();
  await waitsFor({ rule: "minimum", missingBytes: 6 * GB });

  expect(api.reports).toMatchObject([{ number: 1, result: "completed", attempts: 1 }]);
  expect(await finalFile()).toEqual(servidor.bytes);
  expect(descargas.getState().current).toMatchObject({ number: 2 });
});

test("si se corta con menos de 10 GB, su reintento espera, sin gastarse, y sigue desde donde iba", async () => {
  const servidor = await serveResumable();
  servidor.cutAfter = 2 * MB;
  const { tested, states, api, start, waitsFor } = open(servidor.url);
  const { resolve } = tested;
  tested.resolve = async (one) => {
    tested.freeBytes = 9 * GB;
    return resolve(one);
  };
  start();
  await waitsFor({ rule: "minimum", missingBytes: GB });
  expect(stagesOf(states, "waiting").at(-1)?.saved).toEqual({
    receivedBytes: 2 * MB,
    totalBytes: 3 * MB,
  });

  servidor.cutAfter = null;
  tested.resolve = resolve;
  tested.freeBytes = 10 * GB;
  await vi.waitFor(() => expect(api.reports).toMatchObject([{ result: "completed", attempts: 2 }]));
  expect(servidor.ranges).toEqual([undefined, `bytes=${MB}-`]);
  expect(await finalFile()).toEqual(servidor.bytes);
});

/** Un Servidor cuyo video dice pesar 12 GB, y del que solo llega el comienzo. */
function openHuge(onWritten: (time: number) => void = () => {}) {
  const totalBytes = 12 * GB;
  const identity = { totalBytes, etag: null, lastModified: null, extension: "mp4" };
  /** Cuánto había a medias cada vez. */
  const lefts: number[] = [];
  const hls: Transport = async (_enlace, { openFile, left }) => {
    const file = left ? await left.open() : await openFile(totalBytes, identity);
    const start = left ? bytesOf(left.tramos) : 0;
    lefts.push(start);
    try {
      await file.write(video(MB), start);
      onWritten(lefts.length);
      return { file, sizeBytes: start + MB, extension: "mp4" };
    } catch (error) {
      await file.close();
      throw error;
    }
  };
  const opened = open("", { hls });
  opened.tested.resolve = async () => enlace("https://uno.example/v.m3u8", { kind: "hls" });
  return { ...opened, lefts };
}

test("con más de 10 GB, el video además tiene que caber", async () => {
  const { tested, notified, api, start, waitsFor } = openHuge();
  tested.freeBytes = 11 * GB;
  start();
  await waitsFor({ rule: "video", missingBytes: GB });
  expect(notified).toEqual(["Espera: no-space"]);

  tested.freeBytes = 12 * GB;
  await vi.waitFor(() => expect(api.reports).toMatchObject([{ result: "completed", attempts: 1 }]));
});

test("para seguir una a medias solo hace falta el espacio que le falta", async () => {
  const { tested, notified, api, lefts, start } = openHuge((time) => {
    if (time > 1) return;
    tested.freeBytes = 12 * GB - MB;
    throw new TransientEnlaceError("Se cortó");
  });
  tested.freeBytes = 12 * GB;
  start();
  await vi.waitFor(() => expect(api.reports).toMatchObject([{ result: "completed", attempts: 2 }]));
  expect(lefts).toEqual([0, MB]);
  expect(notified).toEqual(["Karin, Episodio 1"]);
});

test("si el disco se llena a la mitad, la cola espera a que quepa lo que falta", async () => {
  const { tested, notified, api, start, waitsFor } = openHuge((time) => {
    if (time > 1) return;
    tested.freeBytes = 0;
    throw new DiskError("no-space", "el MP4");
  });
  tested.freeBytes = 12 * GB;
  start();
  await waitsFor({ missingBytes: 12 * GB });
  tested.freeBytes = 12 * GB;
  await vi.waitFor(() => expect(api.reports).toMatchObject([{ result: "completed", attempts: 1 }]));
  expect(notified).toEqual(["Espera: no-space", "Karin, Episodio 1"]);
});

test("si el sistema no dice cuánto queda, baja igual, y si se llena espera sin decir cuánto falta", async () => {
  const { tested, api, states, start } = openHuge((time) => {
    if (time === 1) throw new DiskError("no-space", "el MP4");
  });
  tested.freeBytes = null;
  start();
  await vi.waitFor(() => expect(api.reports).toMatchObject([{ result: "completed", attempts: 1 }]));
  expect(stagesOf(states, "waiting").map(({ cause }) => cause)).toEqual([
    { name: "no-space", path: folder, rule: "video", missingBytes: null },
  ]);
});
