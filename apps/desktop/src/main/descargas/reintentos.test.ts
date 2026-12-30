import { appendFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, test, vi } from "vitest";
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

/** Los que se miraron: el Anime solo está en jkanime, con un Servidor. */
const sitios = [
  { sitio: "animeav1", found: "missing", servidores: 0 },
  { sitio: "jkanime", found: "servidores", servidores: 1 },
];

describe("los reintentos y la reanudación", () => {
  test("uno caído se reintenta una vez, y después se baja de los que sí funcionan", async () => {
    const api = karin();
    const { sync, tested, tried } = setUp({
      api,
      enlaces: { Mp4upload: null, VOE: null, Streamwish: enlace(await serveVideo()) },
    });
    const { resolve } = tested;
    tested.resolve = async (servidor, sitio) => {
      if (servidor.name === "Streamwish") return resolve(servidor, sitio);
      throw new TransientEnlaceError("No dio ningún video", { isSilent: true });
    };
    await sync();

    expect(tried).toEqual([
      ...["Mp4upload", "Mp4upload", "VOE", "Streamwish"],
      ...["Mp4upload", "VOE", "Streamwish"],
    ]);
    await vi.waitFor(() =>
      expect(api.reports).toMatchObject([{ result: "completed", videoServer: "Streamwish" }]),
    );
  });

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
          sitios,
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
    const tries = stagesOf(after.states, "resolving").flatMap(({ probando }) => probando ?? []);
    expect(tries[0]).toMatchObject({ sitio: "jkanime", servidores: ["Dos"] });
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

    // No se pueden medir: se prueban los dos antes de bajar el primero, y otra vez al reintentar.
    expect(tried).toEqual(["Uno", "Dos", "Uno", "Dos"]);
    expect(await finalFile()).toEqual(other);
  });

  test("agotados los reintentos queda fallida, se registra, avisa y dice desde dónde seguirá", async () => {
    const servidor = await serveResumable();
    const { sync, states, notified, descargas, api, tested } = open(servidor.url);
    // La primera vez baja un mega; las demás, jkanime no contesta.
    servidor.cutAfter = MB;
    const { page } = tested;
    tested.page = async (episodio) =>
      servidor.ranges.length === 0 ? page(episodio) : ({ status: "unresponsive" } as const);
    await sync();

    const saved = { receivedBytes: MB, totalBytes: 3 * MB };
    expect(stagesOf(states, "retrying").map(({ retry, fallo }) => [retry, fallo.reason])).toEqual([
      [1, "network"],
      // Los de la página de jkanime no son los del Servidor.
      [1, "sitio-unresponsive"],
      [2, "sitio-unresponsive"],
      [3, "sitio-unresponsive"],
    ]);
    expect(descargas.getState()).toMatchObject({
      current: null,
      cola: [],
      terminadas: [
        { number: 1, last: { attempts: 5, fallo: { reason: "sitio-unresponsive", saved } } },
      ],
    });
    expect(notified).toEqual(["Falló Karin, Episodio 1: sitio-unresponsive"]);
    await vi.waitFor(() =>
      expect(api.reports).toMatchObject([
        { result: "failed", reason: "sitio-unresponsive", attempts: 5 },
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

  test("los sueltos se piden juntos, con la Ficha ya en el Catálogo, y bajan en orden", async () => {
    const api = fakeApi();
    const { descargas, pages, tested } = setUp({
      api,
      enlaces: { Uno: enlace(await serveVideo()) },
    });
    descargas.sessionChecked(signedIn());
    const { ensureSaved } = tested;
    tested.ensureSaved = async () => {
      throw new Error("Sin guardar");
    };
    expect(await descargas.askSueltos(enJkanime("karin"), [2, 6.5])).toBe(false);
    expect(await descargas.ask({ ...enJkanime("karin"), number: 1 }, "download")).toBe(false);
    expect(api).toMatchObject({ sueltos: [], solicitudes: [] });

    tested.ensureSaved = ensureSaved;
    expect(await descargas.askSueltos(enJkanime("karin"), [2, 6.5])).toBe(true);
    expect(api.sueltos).toEqual([[2, 6.5]]);
    await vi.waitFor(() => expect(api.reports).toHaveLength(2));
    expect(pages).toEqual(["karin/2", "karin/6.5"]);
    await expect(descargas.askSueltos(enJkanime("../karin"), [1])).rejects.toThrow();
    await expect(descargas.askSueltos(enJkanime("karin"), [])).rejects.toThrow();
  });

  test("no pide sueltos si la API no sabe aún cómo terminó alguno de ellos, y sí los demás", async () => {
    const { descargas, sync, tested, api } = open(await serveVideo());
    tested.resolve = async () => null;
    api.failingReports = true;
    await sync();
    expect(await descargas.askSueltos(enJkanime("karin"), [1, 2])).toBe(false);
    expect(api.sueltos).toEqual([]);

    expect(await descargas.askSueltos(enJkanime("karin"), [2])).toBe(true);
    expect(api.sueltos).toEqual([[2]]);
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
      await descargas.stop();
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
    const { value } = (await last.tested.page({ ...enJkanime("karin"), number: 1 })) as {
      value: Servidor[];
    };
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
    await descargas.stop();
    descargas.dispose();
    servidor.cutAfter = null;

    await start("Voe").sync();

    expect(servidor.ranges).toEqual([undefined, `bytes=${MB}-`]);
    expect(await finalFile()).toEqual(servidor.bytes);
  });

  test("una lista HLS cortada se reintenta de cero", async () => {
    const problems = [new TransientEnlaceError("Se cortó")];
    const { sync, states, api, tested } = open("", {
      hls: async (_enlace, { openFile, onProgress }) => {
        const file = await openFile(null);
        await file.write(video(1000), 0);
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
    await sync();

    expect(stagesOf(states, "retrying").map(({ fallo }) => fallo)).toEqual([
      { reason: "network", sitios, path: null, saved: null },
    ]);
    await vi.waitFor(() =>
      expect(api.reports).toMatchObject([{ result: "completed", attempts: 2, sizeBytes: 1000 }]),
    );
    expect(await finalFile()).toEqual(video(1000));
  });
});
