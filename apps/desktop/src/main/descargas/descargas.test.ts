import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { AnimeEnCola } from "@rice-anime/shared";
import { describe, expect, test, vi } from "vitest";
import { enJkanime, signedIn } from "../testing.ts";
import { TransientEnlaceError } from "./servidor-http.ts";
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
  serve,
  serveVideo,
  setUp,
  video,
} from "./testing-descargas.ts";

prepareDescargas();

describe("una Descarga", () => {
  test("va de la cola a su archivo, pasando por cada etapa, y queda registrada", async () => {
    const api = fakeApi(enCola("re-zero", "Re:Zero", 7));
    const { sync, states, notified, descargas } = setUp({
      api,
      enlaces: { Mp4upload: enlace(await serveVideo()) },
    });
    await sync();

    const path = join(folder, "ReZero", "07.mp4");
    expect(await readFile(path)).toEqual(video());
    expect(await files("ReZero")).toEqual(["07.mp4"]);
    const stages = states.flatMap(({ current }) => current?.stage ?? []);
    const seen = stages.map((stage) =>
      stage.name === "resolving" ? `resolving ${stage.probando?.servidores ?? "-"}` : stage.name,
    );
    expect([...new Set(seen)]).toEqual([
      "resolving -",
      "resolving Mp4upload",
      "downloading",
      "verifying",
    ]);
    expect(stages.find(({ name }) => name === "downloading")).toMatchObject({ totalBytes: 5000 });
    await vi.waitFor(() => expect(api.reports).toHaveLength(1));
    expect(api.reports[0]).toEqual({
      sitio: "jkanime",
      slug: "re-zero",
      number: 7,
      result: "completed",
      reason: null,
      videoServer: "Mp4upload",
      attempts: 1,
      sizeBytes: 5000,
      startedAt: expect.stringMatching(/^20.*Z$/),
    });
    expect(notified).toEqual(["Re:Zero, Episodio 7"]);
    await vi.waitFor(() => expect(descargas.getState().cola).toEqual([]));
    expect(descargas.getState().terminadas).toMatchObject([
      { slug: "re-zero", number: 7, exitosa: { path, alreadyOnDisk: false }, last: null },
    ]);
  });

  test("baja de una en una, en el orden de la cola, y la que está en curso sale aparte", async () => {
    const api = fakeApi(enCola("bleach", "Bleach", 2, 3), enCola("karin", "Karin", 1));
    let active = 0;
    let most = 0;
    const url = await serve((_request, response) => {
      most = Math.max(most, ++active);
      setTimeout(() => response.end(video(), () => active--), 20);
    });
    const { sync, states, pages } = setUp({ api, enlaces: { Uno: enlace(url) } });
    await sync();

    expect(pages).toEqual(["bleach/2", "bleach/3", "karin/1"]);
    expect(most).toBe(1);
    expect(await files("Bleach")).toEqual(["02.mp4", "03.mp4"]);
    const first = states.find(({ current }) => current?.stage.name === "downloading");
    expect(first?.current).toMatchObject({ slug: "bleach", number: 2 });
    expect(
      first?.cola?.map(({ slug, episodios }) => [slug, ...episodios.map(({ number }) => number)]),
    ).toEqual([
      ["bleach", 3],
      ["karin", 1],
    ]);
  });

  test("pide el video con las cabeceras del reproductor, y no necesita que diga cuánto pesa", async () => {
    let headers: Record<string, unknown> = {};
    const url = await serve((request, response) => {
      headers = request.headers;
      // Sin `content-length`.
      response.write(video(2000));
      setTimeout(() => response.end(video(1000)), 10);
    });
    const api = fakeApi(enCola("karin", "Karin", 1));
    const { sync, states } = setUp({
      api,
      enlaces: { Uno: enlace(url, { headers: { Referer: "https://uno.example/" } }) },
    });
    await sync();

    expect(headers).toMatchObject({
      referer: "https://uno.example/",
      "accept-encoding": "identity",
    });
    const stages = states.flatMap(({ current }) => current?.stage ?? []);
    expect(stages.find(({ name }) => name === "downloading")).toMatchObject({ totalBytes: null });
    expect(await files("Karin")).toEqual(["01.mp4"]);
    await vi.waitFor(() => expect(api.reports).toMatchObject([{ sizeBytes: 3000 }]));
  });

  test("pasa al siguiente Servidor si uno no da un enlace, o el que da no es el video", async () => {
    const html = "<!DOCTYPE html><html><body>Archivo borrado</body></html>".padEnd(5000);
    const page = await serve((_request, response) => {
      response.setHeader("content-type", "video/mp4").end(html);
    });
    const gone = await serve((_request, response) => response.writeHead(404).end(video()));
    const good = await serveVideo();
    const api = fakeApi(enCola("karin", "Karin", 1));
    const { sync, tried, states } = setUp({
      api,
      enlaces: {
        "Sin enlace": null,
        Lista: enlace(good, { kind: "hls" }),
        Página: enlace(page),
        Borrado: enlace(gone),
        Anuncio: enlace(await serveVideo(200)),
        Bueno: enlace(await serveVideo()),
        Otro: enlace(good),
      },
      // Con menos, o sin medir, antes de bajar uno se probarían todos.
      heights: { Página: 720, Borrado: 720, Anuncio: 720, Bueno: 720 },
      servidores: ["Sin enlace", "Lista", "Página", "Borrado", "Anuncio", "Bueno", "Otro"].map(
        (name) => ({ name, sizeBytes: 5200 }),
      ),
    });
    await sync();

    expect(tried.at(-1)).toBe("Bueno");
    expect(tried).toHaveLength(6);
    const probando = states.flatMap(({ current }) =>
      current?.stage.name === "resolving" ? (current.stage.probando ?? []) : [],
    );
    expect(probando).toContainEqual({
      ...{ sitio: "jkanime", servidores: ["Página"], principal: null },
    });
    expect(await files("Karin")).toEqual(["01.mp4"]);
    await vi.waitFor(() => expect(api.reports).toMatchObject([{ videoServer: "Bueno" }]));
  });

  test("si ninguno sirve falla sin dejar nada en el disco, y sigue con el siguiente", async () => {
    const api = fakeApi(enCola("karin", "Karin", 1, 2));
    const { sync, tested, pages, descargas } = setUp({ api, servidores: [{ name: "Uno" }] });
    const url = await serveVideo();
    tested.resolve = async () => (pages.at(-1) === "karin/2" ? enlace(url) : null);
    await sync();
    await sync();

    expect(await files("Karin")).toEqual(["02.mp4"]);
    await vi.waitFor(() =>
      expect(api.reports).toMatchObject([
        { number: 1, result: "failed", reason: "no-link", videoServer: null, attempts: 4 },
        { number: 2, result: "completed" },
      ]),
    );
    // La que falló no se repite sin parar.
    expect(pages).toEqual(["karin/1", "karin/1", "karin/1", "karin/1", "karin/2"]);
    expect(descargas.getState().terminadas).toMatchObject([
      { number: 2, last: null },
      {
        number: 1,
        exitosa: null,
        last: {
          attempts: 4,
          fallo: { reason: "no-link", sitios: [{ servidores: 0 }, { servidores: 1 }] },
        },
      },
    ]);
  });

  test.each([
    ["se corta", (socket: { destroy(): void }) => setTimeout(() => socket.destroy(), 20)],
    ["deja de llegar", () => {}],
  ])("si el video %s a la mitad no queda como exitosa", async (_case, interrupt) => {
    const url = await serve((request, response) => {
      response.setHeader("content-length", 5000).write(video(2000));
      interrupt(request.socket);
    });
    const api = fakeApi(enCola("karin", "Karin", 1));
    const { sync, notified, descargas } = setUp({
      api,
      enlaces: { Uno: enlace(url) },
      stallMs: 300,
    });
    await sync();

    expect(await files("Karin")).toEqual(["01.part"]);
    await vi.waitFor(() =>
      expect(api.reports).toMatchObject([
        { result: "failed", reason: "network", videoServer: "Uno", attempts: 4, sizeBytes: null },
      ]),
    );
    expect(notified).toEqual(["Falló Karin, Episodio 1: network"]);
    // Ese Servidor no dice que deje seguir donde se quedó.
    expect(descargas.getState()).toMatchObject({
      cola: [],
      terminadas: [{ last: { status: "failed", fallo: { saved: null } } }],
    });
  });
});

describe("la carpeta y el disco", () => {
  /** Baja esos Episodios con todo a favor. */
  async function download(...cola: AnimeEnCola[]) {
    const api = fakeApi(...cola);
    const setup = setUp({ api, enlaces: { Uno: enlace(await serveVideo()) } });
    await setup.sync();
    await vi.waitFor(() => expect(setup.descargas.getState().cola).toEqual([]));
    return { ...setup, api };
  }

  test("usa la carpeta que ya hay de ese Anime, y no la de otro parecido", async () => {
    await mkdir(join(folder, "pokemon - los viajes"));
    await mkdir(join(folder, "Naruto Shippuden"));
    await download(enCola("pokemon", "Pokémon: Los Viajes", 1), enCola("naruto", "Naruto", 1));

    expect(await files()).toEqual(["Naruto", "Naruto Shippuden", "pokemon - los viajes"]);
    expect(await files("pokemon - los viajes")).toEqual(["01.mp4"]);
    expect(await files("Naruto")).toEqual(["01.mp4"]);
    expect(await files("Naruto Shippuden")).toEqual([]);
  });

  test("dos Animes con la misma clave no comparten carpeta, tampoco después de reabrir la app", async () => {
    await download(enCola("k-on", "K-On", 1), enCola("k-on-2", "K-On!", 1));
    expect(await files()).toEqual(["K-On", "K-On! (k-on-2)"]);

    await download(enCola("k-on", "K-On", 2), enCola("k-on-2", "K-On!", 2));
    expect(await files()).toEqual(["K-On", "K-On! (k-on-2)"]);
    expect(await files("K-On")).toEqual(["01.mp4", "02.mp4"]);
    expect(await files("K-On! (k-on-2)")).toEqual(["01.mp4", "02.mp4"]);
  });

  test("un título muy largo se corta, y su carpeta se reconoce aunque se pierda lo recordado", async () => {
    const title = "Tsuihou Sareta: ".repeat(15);
    await download(enCola("tsuihou", title, 1));
    const [name = ""] = await files();
    expect(name.length).toBeLessThanOrEqual(80);
    await rm(join(dir, "carpetas.json"));

    await download(enCola("tsuihou", title, 2));

    expect(await files()).toEqual([name]);
    expect(await files(name)).toEqual(["01.mp4", "02.mp4"]);
  });

  test("lo recordado manda: sigue usando su carpeta aunque jkanime cambie el título", async () => {
    await download(enCola("karin", "Karin", 1));
    await download(enCola("karin", "Karin, la vampiresa", 2));

    expect(await files()).toEqual(["Karin"]);
  });

  test("un Episodio que ya está no se baja: queda como exitosa sin abrir jkanime ni avisar", async () => {
    await mkdir(join(folder, "Karin"));
    await writeFile(join(folder, "Karin", "Karin - 07.mkv"), "un video");
    const { api, pages, notified, descargas } = await download(enCola("karin", "Karin", 7));

    expect(pages).toEqual([]);
    expect(notified).toEqual([]);
    expect(await files("Karin")).toEqual(["Karin - 07.mkv"]);
    expect(api.reports).toMatchObject([
      {
        number: 7,
        result: "completed",
        reason: "already-on-disk",
        videoServer: null,
        sizeBytes: 8,
      },
    ]);
    expect(descargas.getState().terminadas).toMatchObject([
      { number: 7, exitosa: { alreadyOnDisk: true } },
    ]);
  });

  test("no toca lo que la app no creó, aunque ocupe su nombre", async () => {
    await mkdir(join(folder, "Karin"));
    // Vacío, así que no cuenta como el Episodio.
    await writeFile(join(folder, "Karin", "07.mp4"), "");
    await writeFile(join(folder, "Karin", "08.part"), "del Usuario");
    const api = fakeApi(enCola("karin", "Karin", 7, 8));
    const { sync, descargas } = setUp({ api, enlaces: { Uno: enlace(await serveVideo()) } });
    await sync();

    expect(await readFile(join(folder, "Karin", "07.mp4"), "utf8")).toBe("");
    expect(await readFile(join(folder, "Karin", "08.part"), "utf8")).toBe("del Usuario");
    // Esperar no lo arregla: no gasta reintentos.
    const failed = { result: "failed", reason: "foreign-file", attempts: 1 };
    await vi.waitFor(() => expect(api.reports).toMatchObject([failed, failed]));
    expect(descargas.getState().terminadas).toMatchObject([
      { last: { fallo: { path: "08.part" } } },
      { last: { fallo: { path: "07.mp4" } } },
    ]);
  });

  test("sin la Carpeta raíz la cola espera sin gastar nada, avisa una vez y sigue sola cuando vuelve", async () => {
    await rename(folder, join(dir, "desconectada"));
    const api = fakeApi(enCola("karin", "Karin", 1, 2));
    const { descargas, tested, pages, notified } = setUp({
      api,
      enlaces: { Uno: enlace(await serveVideo()) },
    });
    descargas.sessionChecked(downloading);
    await vi.waitFor(() =>
      expect(descargas.getState().current).toMatchObject({
        number: 1,
        stage: { name: "waiting", cause: { name: "no-folder", path: folder, problem: "missing" } },
      }),
    );
    const { rootChecks } = tested;
    await vi.waitFor(() => expect(tested.rootChecks).toBeGreaterThanOrEqual(rootChecks + 3));
    descargas.resume();
    expect(pages).toEqual([]);
    expect(notified).toEqual(["Espera: no-folder"]);
    expect(descargas.getState().cola).toMatchObject([{ episodios: [{ number: 2 }] }]);

    await rename(join(dir, "desconectada"), folder);

    await vi.waitFor(() => expect(api.reports).toHaveLength(2));
    expect(api.reports).toMatchObject([
      { result: "completed", attempts: 1 },
      { result: "completed", attempts: 1 },
    ]);
    expect(notified).toHaveLength(3);
    expect(await files("Karin")).toEqual(["01.mp4", "02.mp4"]);
  });
});

describe("la cola", () => {
  test("una exitosa no vuelve en la siguiente Sincronización, aunque se borre el archivo", async () => {
    const api = fakeApi(enCola("karin", "Karin", 1));
    const { sync, pages } = setUp({ api, enlaces: { Uno: enlace(await serveVideo()) } });
    await sync();
    await vi.waitFor(() => expect(api.reports).toHaveLength(1));
    await rm(join(folder, "Karin", "01.mp4"));
    await sync();

    expect(pages).toHaveLength(1);
    expect(await files("Karin")).toEqual([]);
  });

  test("si la API no responde la guarda, no la repite, y la registra al reabrir la app", async () => {
    const api = fakeApi(enCola("karin", "Karin", 1));
    const enlaces = { Uno: enlace(await serveVideo()) };
    api.failing = true;
    const before = setUp({ api, enlaces });
    await before.sync();
    await rm(join(folder, "Karin", "01.mp4"));
    await before.sync();
    expect(before.pages).toHaveLength(1);
    expect(before.descargas.getState().cola).toEqual([]);
    before.descargas.dispose();

    api.failing = false;
    const after = setUp({ api, enlaces });
    await after.sync();

    await vi.waitFor(() => expect(api.reports).toMatchObject([{ slug: "karin", number: 1 }]));
    expect(after.pages).toEqual([]);
    expect(after.descargas.getState().terminadas).toMatchObject([{ number: 1, last: null }]);
  });

  test("lo que un Usuario dejó sin registrar no sale a nombre de otro", async () => {
    const deAna = fakeApi(enCola("karin", "Karin", 1));
    const enlaces = { Uno: enlace(await serveVideo()) };
    deAna.failing = true;
    const ana = setUp({ api: deAna, enlaces });
    await ana.sync();
    ana.descargas.dispose();

    const deBeto = fakeApi(enCola("bleach", "Bleach", 1));
    const beto = setUp({ api: deBeto, enlaces, usuario: "beto" });
    await beto.sync();

    await vi.waitFor(() => expect(deBeto.reports).toMatchObject([{ slug: "bleach" }]));
    expect(beto.descargas.getState().terminadas).toHaveLength(1);
  });

  /** Una Descarga que se queda a medias hasta que se la detenga. */
  async function startSlow() {
    let isClosed = false;
    const url = await serve((request, response) => {
      response.setHeader("content-length", 5000).write(video(2000));
      const drip = setInterval(() => response.write("1"), 50);
      request.socket.on("close", () => {
        clearInterval(drip);
        isClosed = true;
      });
    });
    const api = fakeApi(enCola("karin", "Karin", 1, 2));
    const setup = setUp({ api, enlaces: { Uno: enlace(url) } });
    setup.descargas.sessionChecked(downloading);
    await vi.waitFor(() =>
      expect(setup.descargas.getState().current?.stage.name).toBe("downloading"),
    );
    const isStopped = () => vi.waitFor(() => expect(isClosed).toBe(true));
    return { ...setup, api, isStopped };
  }

  test("desactivar la descarga detiene la que está en curso y no empieza más", async () => {
    const { descargas, isStopped, attemptsEnded, pages, api, states } = await startSlow();
    descargas.sessionChecked(signedIn());

    expect(descargas.getState()).toMatchObject({ cola: [], current: null });
    await isStopped();
    await attemptsEnded(1);
    expect(pages).toEqual(["karin/1"]);
    expect(api.reports).toEqual([]);
    expect(states.at(-1)).toMatchObject({ cola: [], current: null });
    expect(await files("Karin")).toEqual(["01.part"]);
  });

  test("activar o desactivar la descarga no detiene lo que se pidió a mano", async () => {
    const { descargas, api, pages, states } = await startSlow();
    const { episodios, ...karin } = enCola("karin", "Karin", 1, 2);
    api.cola = [
      { ...karin, episodios: episodios.map((one) => ({ ...one, isRequested: one.number === 1 })) },
    ];
    expect(descargas.getState().pedidos).toEqual([]);
    await descargas.reload();
    const { length } = states;
    for (const session of [signedIn(), downloading, signedIn()]) {
      descargas.sessionChecked(session);
      await descargas.synced();
    }

    expect(descargas.getState()).toMatchObject({
      ...{ cola: [], current: { number: 1 } },
      pedidos: [{ ...enJkanime("karin"), number: 1 }],
    });
    expect(states.slice(length).every(({ current }) => current?.number === 1)).toBe(true);
    expect(pages).toEqual(["karin/1"]);
    descargas.stop();
  });

  test("si su Anime deja de seguirse mientras baja, y falla, queda como una pedida sin seguirlo", async () => {
    const { promise, resolve } = Promise.withResolvers<void>();
    const url = await serve(async (_request, response) => {
      await promise;
      response.writeHead(404).end();
    });
    const api = fakeApi(enCola("karin", "Karin", 1));
    const { descargas } = setUp({ api, enlaces: { Uno: enlace(url) } });
    descargas.sessionChecked(downloading);
    await vi.waitFor(() => expect(descargas.getState().current?.number).toBe(1));

    // Se marcó como Visto: lo que estaba en la cola sigue en ella.
    api.cola = [{ ...pedido("karin", "Karin", 1), startEpisodio: null }];
    await descargas.reload();
    expect(descargas.getState().current?.number).toBe(1);
    resolve();

    await vi.waitFor(() =>
      expect(descargas.getState().terminadas).toMatchObject([
        { number: 1, startEpisodio: null, last: { status: "failed" } },
      ]),
    );
  });

  test("al salir el Usuario se detiene, y no cuenta nada más", async () => {
    const { descargas, isStopped, attemptsEnded, pages, api, states } = await startSlow();
    descargas.dispose();
    const { length } = states;
    expect(states.at(-1)).toMatchObject({ cola: null, current: null, terminadas: [] });

    await isStopped();
    await attemptsEnded(1);
    expect(states).toHaveLength(length);
    expect(pages).toEqual(["karin/1"]);
    expect(api.reports).toEqual([]);
  });

  test("sin conexión con la API la que está en curso sigue; si deja de tocar, se detiene", async () => {
    const { descargas, isStopped, api, pages } = await startSlow();
    descargas.sessionChecked({ ...downloading, offline: true });
    expect(descargas.getState().current).toMatchObject({ number: 1 });

    api.cola = [enCola("karin", "Karin", 2)];
    await descargas.reload();
    await isStopped();
    await vi.waitFor(() => expect(pages).toEqual(["karin/1", "karin/2"]));
    descargas.stop();
  });

  test("perder la ventana del reproductor es un fallo pasajero: vuelve a intentarlo", async () => {
    const api = fakeApi(enCola("karin", "Karin", 1));
    const { sync, tested, pages } = setUp({ api, enlaces: { Uno: enlace(await serveVideo()) } });
    const { resolve } = tested;
    tested.resolve = async () => {
      tested.resolve = resolve;
      throw new TransientEnlaceError("Se cerró el reproductor");
    };
    await sync();

    expect(pages).toEqual(["karin/1", "karin/1"]);
    expect(await files("Karin")).toEqual(["01.mp4"]);
    await vi.waitFor(() => expect(api.reports).toMatchObject([{ attempts: 2 }]));
  });

  test("mientras lee la página del Episodio, todavía no hay ningún Servidor", async () => {
    const api = fakeApi(enCola("karin", "Karin", 1));
    const { descargas, tested } = setUp({ api });
    const { promise } = Promise.withResolvers<never>();
    tested.page = () => promise;
    descargas.sessionChecked(downloading);

    await vi.waitFor(() =>
      expect(descargas.getState().current?.stage).toEqual({ name: "resolving", probando: null }),
    );
    descargas.stop();
  });
});

test("uno que acaba de salir espera en la cola, deja pasar a los demás y empieza solo", async () => {
  const [anime] = [enCola("karin", "Karin", 1, 2)];
  const readyAt = new Date(Date.now() + 1500).toISOString();
  const api = fakeApi({
    ...anime,
    episodios: anime.episodios.map((one) => (one.number === 1 ? { ...one, readyAt } : one)),
  });
  const { descargas, pages } = setUp({ api, enlaces: { Uno: enlace(await serveVideo()) } });
  descargas.sessionChecked(downloading);
  await vi.waitFor(() => expect(api.reports).toMatchObject([{ number: 2 }]));

  expect(pages).toEqual(["karin/2"]);
  expect(descargas.getState()).toMatchObject({
    current: null,
    cola: [{ episodios: [{ number: 1, readyAt }] }],
  });
  await vi.waitFor(() => expect(api.reports).toMatchObject([{ number: 2 }, { number: 1 }]), 5000);
  expect(Date.now()).toBeGreaterThanOrEqual(Date.parse(readyAt));
  await descargas.stop();
});
