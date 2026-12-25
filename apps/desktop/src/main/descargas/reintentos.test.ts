import { appendFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, test, vi } from "vitest";
import { DiskError } from "../file-guard.ts";
import type { Servidor } from "../sitios/adapter.ts";
import { enJkanime, signedIn } from "../testing.ts";
import { TransientEnlaceError } from "./servidor-http.ts";
import {
  downloading,
  enCola,
  enlace,
  fakeApi,
  files,
  finalFile,
  folder,
  karin,
  MB,
  prepareDescargas,
  randomVideo,
  type SetUp,
  serve,
  serveResumable,
  serveVideo,
  setUp,
  stagesOf,
  video,
} from "./testing-descargas.ts";

prepareDescargas();

describe("los reintentos y la reanudación", () => {
  test("si se corta, dice por qué y cuándo reintenta, y sigue desde donde se quedó", async () => {
    const servidor = await serveResumable();
    servidor.cutAfter = 2 * MB;
    const { sync, states, notified, descargas } = setUp({
      api: karin(),
      enlaces: { Uno: enlace(servidor.url) },
      retryMs: [50, 50, 50],
    });
    await sync();

    expect(await finalFile()).toEqual(servidor.bytes);
    // Vuelve a pedir el último mega, para comprobar que es el mismo video.
    expect(servidor.ranges).toEqual([undefined, `bytes=${MB}-`]);
    expect(stagesOf(states, "retrying")).toEqual([
      {
        name: "retrying",
        fallo: {
          reason: "network",
          servidores: 1,
          path: null,
          saved: { receivedBytes: 2 * MB, totalBytes: 3 * MB },
        },
        retry: 1,
        retries: 3,
        at: expect.stringMatching(/^20.*Z$/),
      },
    ]);
    expect(stagesOf(states, "downloading").at(-1)?.resumed).toEqual({
      fromBytes: 2 * MB,
      sinceClose: false,
    });
    expect(notified).toEqual(["Karin, Episodio 1"]);
    expect(descargas.getState().terminadas).toMatchObject([{ last: null }]);
  });

  test("al reabrir la app sigue desde donde quedó, con el mismo Servidor", async () => {
    const servidor = await serveResumable();
    servidor.cutAfter = 2 * MB;
    servidor.stalls = true;
    const enlaces = { Uno: enlace(await serveVideo()), Dos: enlace(servidor.url) };
    const before = setUp({ api: karin(), enlaces, stallMs: 5000 });
    before.tested.resolve = async ({ name }) => (name === "Dos" ? enlaces.Dos : null);
    before.descargas.sessionChecked(downloading);
    await vi.waitFor(() =>
      expect(before.descargas.getState().current?.stage).toMatchObject({ receivedBytes: 2 * MB }),
    );
    await before.descargas.stop();
    // Una Sincronización que llega tarde no la vuelve a empezar.
    await before.descargas.reload();
    expect(before.descargas.getState().current).toBeNull();
    expect(before.tried).toEqual(["Uno", "Dos"]);
    before.descargas.dispose();

    servidor.cutAfter = null;
    const api = karin();
    const after = setUp({ api, enlaces });
    await after.sync();

    expect(after.tried).toEqual(["Dos"]);
    expect(servidor.ranges.at(-1)).toBe(`bytes=${MB}-`);
    expect(await finalFile()).toEqual(servidor.bytes);
    expect(await files("Karin")).toEqual(["01.mp4"]);
    const tries = stagesOf(after.states, "resolving").flatMap(({ servidor }) => servidor ?? []);
    expect(tries[0]).toEqual({ position: 1, total: 2 });
    expect(stagesOf(after.states, "downloading")[0]).toMatchObject({
      totalBytes: 3 * MB,
      resumed: { fromBytes: 2 * MB, sinceClose: true },
    });
    await vi.waitFor(() =>
      expect(api.reports).toMatchObject([{ result: "completed", sizeBytes: 3 * MB }]),
    );
  });

  test.each<[string, (servidor: Awaited<ReturnType<typeof serveResumable>>) => void]>([
    ["pesa distinto", (servidor) => Object.assign(servidor, { bytes: randomVideo(4 * MB) })],
    ["tiene otro ETag", (servidor) => Object.assign(servidor, { etag: '"dos"' })],
    [
      "pesa igual y no trae ETag, pero no es el mismo",
      (servidor) => Object.assign(servidor, { bytes: randomVideo(), etag: null }),
    ],
    [
      "llega entero, porque el Servidor ya no deja seguir",
      (servidor) => {
        servidor.ignoresRange = true;
      },
    ],
  ])("si el video %s, empieza de nuevo sin mezclarlos", async (_case, change) => {
    const servidor = await serveResumable();
    servidor.cutAfter = 2 * MB;
    const { sync, tested, states } = setUp({
      api: karin(),
      enlaces: { Uno: enlace(servidor.url) },
    });
    const { resolve } = tested;
    tested.resolve = async (...args) => {
      if (servidor.ranges.length > 0) {
        change(servidor);
        servidor.cutAfter = null;
      }
      return resolve(...args);
    };
    await sync();

    expect(await finalFile()).toEqual(servidor.bytes);
    expect(stagesOf(states, "downloading").at(-1)?.resumed).toBeNull();
  });

  test("no sigue un parcial que cambió fuera de la app, o que se estropeó al apagarse la PC", async () => {
    const servidor = await serveResumable();
    servidor.cutAfter = MB;
    const { sync, tested } = setUp({ api: karin(), enlaces: { Uno: enlace(servidor.url) } });
    const { resolve } = tested;
    tested.resolve = async (...args) => {
      if (servidor.ranges.length > 0) {
        await appendFile(join(folder, "Karin", "01.part"), Buffer.alloc(1000));
        servidor.cutAfter = null;
      }
      return resolve(...args);
    };
    await sync();

    expect(await finalFile()).toEqual(servidor.bytes);
  });

  test("si su Servidor ya no da enlace, prueba los demás desde cero", async () => {
    const servidor = await serveResumable();
    servidor.cutAfter = 2 * MB;
    const other = randomVideo(2 * MB);
    const enlaces = {
      Uno: enlace(servidor.url),
      Dos: enlace(await serve((_request, response) => response.end(other))),
    };
    const { sync, tested, tried } = setUp({ api: karin(), enlaces });
    tested.resolve = async ({ name }) => {
      if (name === "Uno") return servidor.ranges.length === 0 ? enlaces.Uno : null;
      return enlaces.Dos;
    };
    await sync();

    expect(tried).toEqual(["Uno", "Uno", "Dos"]);
    expect(await finalFile()).toEqual(other);
  });

  test("tras 4 intentos queda fallida, se registra, avisa y dice desde dónde seguirá", async () => {
    const servidor = await serveResumable();
    const { sync, states, notified, descargas, api, tested } = open(servidor.url);
    // La primera vez baja un mega; las demás, jkanime no contesta.
    servidor.cutAfter = MB;
    const { page } = tested;
    tested.page = async () =>
      servidor.ranges.length === 0 ? page() : ({ status: "unresponsive" } as const);
    await sync();

    const saved = { receivedBytes: MB, totalBytes: 3 * MB };
    expect(stagesOf(states, "retrying").map(({ retry, fallo }) => [retry, fallo.reason])).toEqual([
      [1, "network"],
      [2, "sitio-unresponsive"],
      [3, "sitio-unresponsive"],
    ]);
    expect(descargas.getState()).toMatchObject({
      current: null,
      cola: [],
      terminadas: [
        { number: 1, last: { attempts: 4, fallo: { reason: "sitio-unresponsive", saved } } },
      ],
    });
    expect(notified).toEqual(["Falló Karin, Episodio 1: sitio-unresponsive"]);
    await vi.waitFor(() =>
      expect(api.reports).toMatchObject([
        { result: "failed", reason: "sitio-unresponsive", attempts: 4 },
      ]),
    );
  });

  /** La Descarga de un Episodio, con un solo Servidor. */
  function open(url: string, more: Partial<SetUp> = {}) {
    const api = karin();
    return { ...setUp({ api, enlaces: { Uno: enlace(url) }, ...more }), api };
  }

  test("una fallida sigue a la vista al reabrir la app, y vuelve cuando la API dice que toca", async () => {
    const { descargas, sync, tested } = open(await serveVideo());
    tested.resolve = async () => null;
    await sync();
    await vi.waitFor(() => expect(descargas.getState().cola).toEqual([]));
    descargas.dispose();

    const api = fakeApi();
    const after = setUp({ api, enlaces: { Uno: enlace(await serveVideo()) } });
    await after.sync();
    expect(after.descargas.getState().terminadas).toMatchObject([
      { number: 1, last: { status: "failed" } },
    ]);

    // Se completó una Revisión.
    api.cola = [enCola("karin", "Karin", 1)];
    await after.descargas.reload();
    expect(after.descargas.getState().terminadas).toEqual([]);
    await vi.waitFor(() => expect(api.reports).toMatchObject([{ result: "completed" }]));
    expect(after.descargas.getState()).toMatchObject({ terminadas: [{ number: 1, last: null }] });
  });

  test("Reintentar la pide a la API y la baja enseguida; sin conexión no puede", async () => {
    const { descargas, sync, tested, api } = open(await serveVideo());
    const { resolve } = tested;
    tested.resolve = async () => null;
    api.failing = true;
    await sync();
    // La API todavía no sabe que falló.
    expect(await descargas.ask({ ...enJkanime("karin"), number: 1 }, "retry")).toBe(false);
    expect(descargas.getState().terminadas).toMatchObject([{ last: { status: "failed" } }]);

    api.failing = false;
    tested.resolve = resolve;
    expect(await descargas.ask({ ...enJkanime("karin"), number: 1 }, "retry")).toBe(true);
    expect(api.solicitudes).toEqual([
      { sitio: "jkanime", slug: "karin", number: 1, kind: "retry" },
    ]);
    await vi.waitFor(() =>
      expect(api.reports).toMatchObject([{ result: "failed" }, { result: "completed" }]),
    );
    expect(await files("Karin")).toEqual(["01.mp4"]);
    await expect(descargas.ask({ ...enJkanime("../karin"), number: 1 }, "retry")).rejects.toThrow();
  });

  test("Descargar también aquí y los que faltan bajan, en orden, aunque esta PC no descargue sola", async () => {
    const api = fakeApi();
    api.faltan = [2, 10];
    const { descargas, pages, tested } = setUp({
      api,
      enlaces: { Uno: enlace(await serveVideo()) },
    });
    descargas.sessionChecked(signedIn());
    expect(await descargas.ask({ ...enJkanime("karin"), number: 1 }, "download")).toBe(true);
    await vi.waitFor(() => expect(api.reports).toHaveLength(1));

    // Lo leído todavía no está en el Catálogo: la API pediría menos de los que se ven.
    const { ensureSaved } = tested;
    tested.ensureSaved = async () => {
      throw new Error("Sin guardar");
    };
    expect(await descargas.askFaltan(enJkanime("karin"))).toBe(false);
    tested.ensureSaved = ensureSaved;
    expect(await descargas.askFaltan(enJkanime("karin"))).toBe(true);
    await vi.waitFor(() => expect(api.reports).toHaveLength(3));

    expect(pages).toEqual(["karin/1", "karin/2", "karin/10"]);
    expect(await files("Karin")).toEqual(["01.mp4", "02.mp4", "10.mp4"]);
    await expect(descargas.askFaltan(enJkanime("../karin"))).rejects.toThrow();
  });

  test("no pide los que faltan si la API no sabe aún que alguno ya bajó aquí", async () => {
    const { descargas, sync, api } = open(await serveVideo());
    api.failing = true;
    await sync();
    expect(await descargas.askFaltan(enJkanime("karin"))).toBe(false);

    api.failing = false;
    expect(await descargas.askFaltan(enJkanime("karin"))).toBe(true);
  });

  test("Cancelar detiene la que está en curso, conserva lo que bajó y no vuelve sola", async () => {
    const servidor = await serveResumable();
    servidor.cutAfter = 2 * MB;
    servidor.stalls = true;
    const { descargas, sync, notified, pages, api } = open(servidor.url, { stallMs: 5000 });
    descargas.sessionChecked(downloading);
    await vi.waitFor(() =>
      expect(descargas.getState().current?.stage).toMatchObject({ receivedBytes: 2 * MB }),
    );
    // La de otro Episodio no se toca.
    descargas.cancel({ ...enJkanime("karin"), number: 2 });
    expect(descargas.getState().current).not.toBeNull();
    descargas.cancel({ ...enJkanime("karin"), number: 1 });
    await vi.waitFor(() => expect(api.reports).toMatchObject([{ result: "cancelled" }]));

    expect(descargas.getState()).toMatchObject({
      current: null,
      cola: [],
      terminadas: [{ slug: "karin", number: 1, exitosa: null, last: { status: "cancelled" } }],
    });
    expect(notified).toEqual([]);
    expect(await files("Karin")).toEqual(["01.part"]);
    await sync();
    expect(pages).toEqual(["karin/1"]);

    servidor.cutAfter = null;
    expect(await descargas.ask({ ...enJkanime("karin"), number: 1 }, "retry")).toBe(true);
    await vi.waitFor(() => expect(api.reports).toHaveLength(2));
    expect(await finalFile()).toEqual(servidor.bytes);
    expect(descargas.getState().terminadas).toMatchObject([{ last: null }]);
  });

  test("también se cancela mientras espera un reintento, y sin conexión con la API", async () => {
    const { descargas, sync, tested, pages, api } = open("", { retryMs: [60_000] });
    tested.resolve = async () => null;
    api.failing = true;
    descargas.sessionChecked(downloading);
    await vi.waitFor(() => expect(descargas.getState().current?.stage.name).toBe("retrying"));
    // Una Sincronización no adelanta el reintento.
    descargas.sessionChecked(downloading);
    await descargas.synced();
    expect(pages).toHaveLength(1);
    descargas.cancel({ ...enJkanime("karin"), number: 1 });
    await sync();

    expect(descargas.getState()).toMatchObject({
      cola: [],
      terminadas: [{ last: { status: "cancelled" } }],
    });
    api.failing = false;
    await sync();
    await vi.waitFor(() =>
      expect(api.reports).toMatchObject([{ result: "cancelled", reason: null, attempts: 1 }]),
    );
    expect(pages).toHaveLength(1);
  });

  test("sin espacio la cola espera, avisa una vez y dice cuánto falta; sigue sola al liberarlo", async () => {
    const servidor = await serveResumable();
    const { descargas, tested, notified, api } = open(servidor.url);
    tested.freeBytes = MB;
    descargas.sessionChecked(downloading);
    const waiting = (missingBytes: number) =>
      vi.waitFor(() =>
        expect(descargas.getState().current?.stage).toMatchObject({
          name: "waiting",
          cause: { name: "no-space", path: folder, missingBytes },
        }),
      );
    await waiting(2 * MB);
    // Libera algo, pero no alcanza.
    tested.freeBytes = 2 * MB;
    descargas.resume();
    await waiting(MB);
    expect(notified).toEqual(["Espera: no-space"]);
    expect(api.reports).toEqual([]);
    expect(await files()).toEqual([]);

    tested.freeBytes = 3 * MB;
    await vi.waitFor(() => expect(api.reports).toMatchObject([{ attempts: 1 }]));
    expect(await finalFile()).toEqual(servidor.bytes);
  });

  test("para seguir una a medias solo hace falta el espacio que le falta", async () => {
    const servidor = await serveResumable();
    servidor.cutAfter = 2 * MB;
    const { sync, tested, notified } = open(servidor.url);
    const { page } = tested;
    tested.page = async () => {
      if (servidor.ranges.length > 0) tested.freeBytes = MB;
      return page();
    };
    // Lo libre se mira al empezar cada intento.
    tested.freeBytes = 3 * MB;
    tested.resolve = async () => {
      if (servidor.ranges.length > 0) servidor.cutAfter = null;
      return enlace(servidor.url);
    };
    await sync();

    expect(notified).toEqual(["Karin, Episodio 1"]);
    expect(await finalFile()).toEqual(servidor.bytes);
  });

  test("con dos Servidores del mismo nombre, sigue con el suyo; si ya no está, empieza de cero", async () => {
    const [first, second] = ["https://a.example/", "https://b.example/"];
    const servidores = [first, second].map((playerUrl) => ({ name: "VOE", playerUrl }));
    const other = await serveResumable();
    const own = await serveResumable();
    own.stalls = true;
    /** El primero no da enlace hasta que se pide el segundo. */
    const start = () => {
      const opened = setUp({ api: karin(), servidores });
      opened.tested.resolve = async ({ playerUrl }) => {
        if (playerUrl === second) return enlace(own.url);
        return own.ranges.length > 0 ? enlace(other.url) : null;
      };
      return opened;
    };
    /** La app se cierra con el segundo a medias. */
    const leaveHalfway = async () => {
      own.cutAfter = 2 * MB;
      const { descargas } = start();
      descargas.sessionChecked(downloading);
      await vi.waitFor(() =>
        expect(descargas.getState().current?.stage).toMatchObject({ receivedBytes: 2 * MB }),
      );
      descargas.dispose();
      own.cutAfter = null;
    };
    await leaveHalfway();
    await start().sync();
    expect(own.ranges).toEqual([undefined, `bytes=${MB}-`]);
    expect(other.ranges).toEqual([]);
    expect(await finalFile()).toEqual(own.bytes);

    // Otra vez a medias, y ahora jkanime solo da el otro.
    await rm(join(folder, "Karin", "01.mp4"));
    own.ranges.length = 0;
    await leaveHalfway();
    const last = start();
    const { value } = (await last.tested.page()) as { value: Servidor[] };
    last.tested.page = async () => ({ status: "read", value: value.slice(0, 1) });
    await last.sync();
    expect(other.ranges).toEqual([undefined]);
    expect(await finalFile()).toEqual(other.bytes);
  });

  test("sigue con el mismo Servidor aunque el Sitio escriba su nombre con otras mayúsculas", async () => {
    const servidor = await serveResumable();
    servidor.stalls = true;
    servidor.cutAfter = 2 * MB;
    const start = (name: string) => {
      const opened = setUp({
        api: karin(),
        servidores: [{ name, playerUrl: "https://a.example/" }],
      });
      opened.tested.resolve = async () => enlace(servidor.url);
      return opened;
    };
    const { descargas } = start("VOE");
    descargas.sessionChecked(downloading);
    await vi.waitFor(() =>
      expect(descargas.getState().current?.stage).toMatchObject({ receivedBytes: 2 * MB }),
    );
    descargas.dispose();
    servidor.cutAfter = null;

    await start("Voe").sync();

    expect(servidor.ranges).toEqual([undefined, `bytes=${MB}-`]);
    expect(await finalFile()).toEqual(servidor.bytes);
  });

  test("una lista HLS cortada se reintenta de cero, y sin espacio la cola espera", async () => {
    const problems = [new TransientEnlaceError("Se cortó"), new DiskError("no-space", "el MP4")];
    const { descargas, states, notified, api, tested } = open("", {
      hls: async (_enlace, { openFile, onProgress }) => {
        const file = await openFile(null);
        await file.write(video(1000));
        onProgress(1000, null);
        const problem = problems.shift();
        if (problem) {
          await file.close();
          throw problem;
        }
        return { file, sizeBytes: 1000, extension: "mp4" };
      },
    });
    tested.resolve = async () => enlace("https://uno.example/v.m3u8", { kind: "hls" });
    tested.freeBytes = 10 * MB;
    descargas.sessionChecked(downloading);
    await vi.waitFor(() =>
      expect(descargas.getState().current?.stage).toEqual({
        name: "waiting",
        cause: { name: "no-space", path: folder, missingBytes: null },
        saved: null,
      }),
    );
    expect(stagesOf(states, "retrying").map(({ fallo }) => fallo)).toEqual([
      { reason: "network", servidores: 1, path: null, saved: null },
    ]);
    tested.freeBytes = 1024 * MB;

    await vi.waitFor(() =>
      expect(api.reports).toMatchObject([{ result: "completed", attempts: 2, sizeBytes: 1000 }]),
    );
    expect(await finalFile()).toEqual(video(1000));
    expect(notified).toEqual(["Espera: no-space", "Karin, Episodio 1"]);
  });
});
