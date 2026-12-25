import { describe, expect, test, vi } from "vitest";
import { enJkanime } from "../testing.ts";
import { type EnlaceDirecto, VerificationNeededError } from "./enlaces.ts";
import { TransientEnlaceError } from "./servidor-http.ts";
import {
  downloading,
  enCola,
  enlace,
  fakeApi,
  files,
  finalFile,
  karin,
  MB,
  prepareDescargas,
  type SetUp,
  serve,
  serveResumable,
  serveVideo,
  setUp,
  stagesOf,
  video,
} from "./testing-descargas.ts";

prepareDescargas();

describe("la mejor calidad, aunque falle", () => {
  /** Mp4upload en 1080p, que contesta lo que diga el test, y VOE en 480p. */
  async function openBoth(answer: (request: number) => number | null, more: Partial<SetUp> = {}) {
    let requests = 0;
    const best = await serve((_request, response) => {
      const status = answer(++requests);
      if (status !== null) response.statusCode = status;
      response.end(video(6000));
    });
    const api = karin();
    const enlaces = { Mp4upload: enlace(best), VOE: enlace(await serveVideo(4000)) };
    const heights = { Mp4upload: 1080, VOE: 480 };
    return { ...setUp({ api, enlaces, heights, ...more }), api, enlaces };
  }

  test.each([503, 429, 408])("con un %i pasajero espera y repite con el mismo", async (status) => {
    const { sync, api, states } = await openBoth((request) => (request === 1 ? status : null));
    await sync();

    expect(await finalFile()).toEqual(video(6000));
    expect(stagesOf(states, "retrying")).toMatchObject([{ fallo: { reason: "network" } }]);
    await vi.waitFor(() =>
      expect(api.reports).toMatchObject([{ videoServer: "Mp4upload", attempts: 2 }]),
    );
  });

  test("si ya no se puede medir, sigue siendo el mejor", async () => {
    const heights: Record<string, number> = { Mp4upload: 1080, VOE: 480 };
    const { sync, api } = await openBoth(
      (request) => {
        delete heights.Mp4upload;
        return request === 1 ? 503 : null;
      },
      { heights },
    );
    await sync();
    await vi.waitFor(() => expect(api.reports).toMatchObject([{ videoServer: "Mp4upload" }]));
  });

  test("baja a la siguiente cuando se agotan los intentos", async () => {
    const { sync, api } = await openBoth(() => 503);
    await sync();
    await vi.waitFor(() =>
      expect(api.reports).toMatchObject([
        { result: "completed", videoServer: "VOE", attempts: 4, sizeBytes: 4000 },
      ]),
    );
  });

  test("y enseguida si el fallo es definitivo", async () => {
    const { sync, api } = await openBoth(() => 404);
    await sync();
    await vi.waitFor(() =>
      expect(api.reports).toMatchObject([{ videoServer: "VOE", attempts: 1 }]),
    );
  });

  test("un Servidor que por ahora no contesta también se espera: podría ser el mejor", async () => {
    const { sync, api, tested, enlaces } = await openBoth(() => null);
    let tries = 0;
    tested.resolve = async ({ name }) => {
      if (name === "Mp4upload" && ++tries === 1) throw new TransientEnlaceError("Respondió 502");
      return enlaces[name as keyof typeof enlaces];
    };
    await sync();
    await vi.waitFor(() =>
      expect(api.reports).toMatchObject([{ videoServer: "Mp4upload", attempts: 2 }]),
    );
  });

  test("uno cuyo sitio ya no existe no se espera", async () => {
    const { sync, api, tested, enlaces } = await openBoth(() => null);
    tested.resolve = async ({ name }) => {
      if (name === "VOE") return enlaces.VOE;
      throw new TransientEnlaceError("No existe", { isHostMissing: true });
    };
    await sync();
    await vi.waitFor(() =>
      expect(api.reports).toMatchObject([{ videoServer: "VOE", attempts: 1 }]),
    );
  });

  test("un fallo pasajero al seguir una a medias no tira lo que ya bajó", async () => {
    const servidor = await serveResumable();
    servidor.cutAfter = 2 * MB;
    const enlaces = { Mp4upload: enlace(servidor.url), VOE: enlace(await serveVideo()) };
    const heights = { Mp4upload: 1080, VOE: 480 };
    const api = karin();
    const { sync, descargas } = setUp({ api, enlaces, heights });
    servidor.failsRange = Number.POSITIVE_INFINITY;
    await sync();

    // Ni siquiera al agotar los intentos: la próxima vez sigue.
    const saved = { receivedBytes: 2 * MB, totalBytes: 3 * MB };
    expect(descargas.getState().terminadas).toMatchObject([
      { last: { fallo: { reason: "network", saved } } },
    ]);
    expect(await files("Karin")).toEqual(["01.part"]);
    expect(servidor.ranges).toEqual([undefined, ...Array(3).fill(`bytes=${MB}-`)]);

    servidor.failsRange = 1;
    servidor.cutAfter = null;
    expect(await descargas.ask({ ...enJkanime("karin"), number: 1 }, "retry")).toBe(true);
    await vi.waitFor(() => expect(api.reports).toHaveLength(2));
    expect(await finalFile()).toEqual(servidor.bytes);
    expect(servidor.ranges.slice(4)).toEqual(Array(2).fill(`bytes=${MB}-`));
  });

  test("uno que siempre se corta no se queda con el Episodio: en la siguiente ronda se compara otra vez", async () => {
    const servidor = await serveResumable();
    servidor.cutAfter = 2 * MB;
    servidor.failsRange = Number.POSITIVE_INFINITY;
    const other = await serveResumable();
    const enlaces = { Mp4upload: enlace(servidor.url), VOE: enlace(other.url) };
    const api = karin();
    const first = setUp({ api, enlaces, heights: { Mp4upload: 1080, VOE: 480 } });
    await first.sync();
    expect(api.reports).toMatchObject([{ result: "failed" }]);
    expect(await files("Karin")).toEqual(["01.part"]);
    expect(other.ranges).toEqual([]);
    first.descargas.dispose();

    // También si la siguiente ronda es tras reabrir la app.
    api.cola = [enCola("karin", "Karin", 1)];
    const { sync, tried } = setUp({ api, enlaces, heights: { Mp4upload: 1080, VOE: 480 } });
    await sync();
    expect(tried.slice(0, 2)).toEqual(["Mp4upload", "VOE"]);
    // Primero insiste con el mejor, desde donde quedó.
    expect(servidor.ranges.slice(4)).toEqual(Array(4).fill(`bytes=${MB}-`));
    expect(other.ranges).toEqual([undefined]);
    expect(await finalFile()).toEqual(other.bytes);
    expect(await files("Karin")).toEqual(["01.mp4"]);
    await vi.waitFor(() =>
      expect(api.reports.at(-1)).toMatchObject({ result: "completed", videoServer: "VOE" }),
    );
  });

  test("si en la siguiente ronda otro es mejor, empieza con él desde cero", async () => {
    const servidor = await serveResumable();
    servidor.cutAfter = 2 * MB;
    servidor.failsRange = Number.POSITIVE_INFINITY;
    const better = await serveResumable();
    const enlaces: Record<string, EnlaceDirecto | null> = {
      Mp4upload: enlace(servidor.url),
      VOE: null,
    };
    const api = karin();
    const { sync, descargas } = setUp({ api, enlaces, heights: { Mp4upload: 480, VOE: 1080 } });
    await sync();
    expect(await files("Karin")).toEqual(["01.part"]);

    enlaces.VOE = enlace(better.url);
    expect(await descargas.ask({ ...enJkanime("karin"), number: 1 }, "retry")).toBe(true);
    await vi.waitFor(() => expect(api.reports).toHaveLength(2));
    expect(better.ranges).toEqual([undefined]);
    expect(await finalFile()).toEqual(better.bytes);
  });
});

describe("la verificación de los reproductores de jkanime", () => {
  const playerUrl = "https://jkanime.net/jkplayer/um";
  /** Desu, de jkanime, que la pide las veces que diga el test, y otro Servidor. */
  async function openPlayers(times: number, other: Record<string, EnlaceDirecto | null>) {
    const enlaces = { Desu: enlace(await serveVideo(6000)), ...other };
    const servidores = [
      { name: "Desu", tab: "1" },
      ...Object.keys(other).map((name) => ({ name })),
    ];
    const heights = { Desu: 1080, VOE: 480 };
    const api = karin();
    const setup = { ...setUp({ api, enlaces, servidores, heights }), api };
    const { resolve } = setup.tested;
    let asked = 0;
    setup.tested.resolve = async (servidor) => {
      if (servidor.tab && ++asked <= times) throw new VerificationNeededError(playerUrl);
      return resolve(servidor);
    };
    return setup;
  }

  test("se aparta, y al pasarla sigue con ellos sin gastar ningún intento", async () => {
    const { sync, tested, states, descargas, api } = await openPlayers(1, {
      VOE: enlace(await serveVideo()),
    });
    await sync();

    expect(tested.verified).toEqual([playerUrl]);
    expect(await finalFile()).toEqual(video(6000));
    const apartado = { number: 1, cause: { name: "verification", sitio: "jkanime" } };
    expect(states.filter(({ apartados }) => apartados.length > 0)).toMatchObject([
      { current: null, apartados: [apartado] },
    ]);
    expect(descargas.getState().terminadas).toMatchObject([{ last: null }]);
    await vi.waitFor(() => expect(api.reports).toMatchObject([{ attempts: 1 }]));
  });

  test("si la vuelven a pedir sigue sin ellos, y no la pide otra vez", async () => {
    const { sync, tested } = await openPlayers(100, { VOE: enlace(await serveVideo()) });
    await sync();
    expect(tested.verified).toEqual([playerUrl]);
    expect(await finalFile()).toEqual(video());
  });

  test("si después solo la vuelve a pedir uno, los demás reproductores siguen contando", async () => {
    const enlaces = { Desu: enlace(await serveVideo(6000)), VOE: enlace(await serveVideo()) };
    const servidores = [{ name: "Desu", tab: "1" }, { name: "Magi", tab: "2" }, { name: "VOE" }];
    const heights = { Desu: 1080, VOE: 480 };
    const { sync, tested } = setUp({ api: karin(), enlaces, servidores, heights });
    const { resolve } = tested;
    tested.resolve = async (servidor) => {
      if (servidor.name === "Magi") throw new VerificationNeededError(playerUrl);
      return resolve(servidor);
    };
    await sync();

    expect(tested.verified).toEqual([playerUrl]);
    expect(await finalFile()).toEqual(video(6000));
  });

  test("y si los demás no sirven, dice que fue por eso", async () => {
    const { sync, tested, descargas } = await openPlayers(100, { VOE: null });
    await sync();
    expect(tested.verified).toEqual([playerUrl]);
    expect(descargas.getState().terminadas).toMatchObject([
      { last: { attempts: 4, fallo: { reason: "sitio-verification" } } },
    ]);
  });
});

describe("sin internet", () => {
  test("la cola espera sin gastar nada ni notificar, y sigue sola cuando vuelve", async () => {
    const api = fakeApi(enCola("karin", "Karin", 1, 2, 3));
    const { descargas, tested, notified, pages } = setUp({
      api,
      enlaces: { Uno: enlace(await serveVideo()) },
    });
    const { page } = tested;
    tested.online = false;
    tested.page = async () => ({ status: "unresponsive" });
    descargas.sessionChecked(downloading);
    await vi.waitFor(() =>
      expect(descargas.getState().current).toMatchObject({
        number: 1,
        stage: { name: "waiting", cause: { name: "no-internet" }, saved: null },
      }),
    );
    const { internetChecks } = tested;
    await vi.waitFor(() =>
      expect(tested.internetChecks).toBeGreaterThanOrEqual(internetChecks + 3),
    );
    expect(pages).toEqual(["karin/1"]);
    expect(notified).toEqual([]);
    expect(descargas.getState().terminadas).toEqual([]);

    tested.page = page;
    tested.online = true;
    await vi.waitFor(() => expect(api.reports).toHaveLength(3), 5000);
    const completed = { result: "completed", attempts: 1 };
    expect(api.reports).toMatchObject([completed, completed, completed]);
  });

  test("si se desconecta el disco a la mitad, sigue diciendo cuánto llevaba", async () => {
    const servidor = await serveResumable();
    servidor.cutAfter = 2 * MB;
    const { descargas, tested, attemptsEnded } = setUp({
      api: karin(),
      enlaces: { Uno: enlace(servidor.url) },
    });
    const { resolve } = tested;
    tested.resolve = async (one) => {
      tested.isPlugged = false;
      return resolve(one);
    };
    descargas.sessionChecked(downloading);
    await attemptsEnded(1);
    expect(descargas.getState().current?.stage).toMatchObject({
      name: "waiting",
      cause: { name: "no-folder" },
      saved: { receivedBytes: 2 * MB, totalBytes: 3 * MB },
    });

    servidor.cutAfter = null;
    tested.isPlugged = true;
    tested.resolve = resolve;
    // Antes, el archivo puede estar reservado y vacío.
    await attemptsEnded(2);
    expect(await finalFile()).toEqual(servidor.bytes);
  });

  test("si se va a la mitad, espera con lo que ya bajó y sigue desde ahí", async () => {
    const servidor = await serveResumable();
    servidor.cutAfter = 2 * MB;
    const api = karin();
    const enlaces = { Mp4upload: enlace(servidor.url), VOE: enlace(await serveVideo()) };
    const { descargas, tested } = setUp({ api, enlaces, heights: { Mp4upload: 1080, VOE: 480 } });
    tested.online = false;
    descargas.sessionChecked(downloading);
    await vi.waitFor(() =>
      expect(descargas.getState().current?.stage).toEqual({
        name: "waiting",
        cause: { name: "no-internet" },
        saved: { receivedBytes: 2 * MB, totalBytes: 3 * MB },
      }),
    );
    servidor.cutAfter = null;
    tested.online = true;
    await vi.waitFor(() =>
      expect(api.reports).toMatchObject([{ videoServer: "Mp4upload", attempts: 1 }]),
    );
    expect(servidor.ranges).toEqual([undefined, `bytes=${MB}-`]);
  });

  test("tampoco baja a una calidad menor en el último intento", async () => {
    const enlaces = { Mp4upload: enlace("http://127.0.0.1:1/"), VOE: enlace(await serveVideo()) };
    const { descargas, tested } = setUp({ api: karin(), enlaces, retryMs: [] });
    tested.online = false;
    descargas.sessionChecked(downloading);
    await vi.waitFor(() =>
      expect(descargas.getState().current?.stage).toMatchObject({ cause: { name: "no-internet" } }),
    );
    expect(await files()).toEqual([]);
    descargas.stop();
  });
});
