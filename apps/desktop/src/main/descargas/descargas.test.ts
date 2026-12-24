import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AnimeEnCola, DescargaReport } from "@rice-anime/shared";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { DescargasState } from "../../shared/descargas.ts";
import type { JkanimeReading } from "../../shared/jkanime.ts";
import { createFileGuard } from "../file-guard.ts";
import type { Servidor } from "../jkanime/reader.ts";
import { signedIn } from "../testing.ts";
import { createCarpetas } from "./carpetas.ts";
import { createDescargar } from "./descargar.ts";
import { createDescargas } from "./descargas.ts";
import { type EnlaceDirecto, PlayerLostError } from "./enlaces.ts";
import { createFileTransport } from "./transporte.ts";

const downloading = signedIn({ downloadsSince: "2026-12-24T20:00:00.000Z" });

/** Un MP4 mínimo: lo que lo distingue son sus primeros bytes. */
const video = (size = 5000) => {
  const bytes = Buffer.alloc(size, 1);
  bytes.write("\0\0\0\x18ftypisom", 0, "latin1");
  return bytes;
};

const enCola = (slug: string, title: string, ...episodios: number[]): AnimeEnCola => ({
  slug,
  title,
  startEpisodio: 1,
  episodios,
});

let dir: string;
let folder: string;
let servers: Server[];
beforeEach(async () => {
  dir = await realpath(await mkdtemp(join(tmpdir(), "rice-anime-descargas-")));
  folder = join(dir, "Anime");
  await mkdir(folder);
  servers = [];
  for (const level of ["error", "warn"] as const) {
    vi.spyOn(console, level).mockImplementation(() => {});
  }
});
afterEach(async () => {
  for (const server of servers) {
    server.closeAllConnections();
    server.close();
  }
  vi.restoreAllMocks();
  await rm(dir, { recursive: true, force: true });
});

/** Un Servidor de video en esta computadora. */
async function serve(listener: RequestListener) {
  const server = createServer(listener).listen(0, "127.0.0.1");
  servers.push(server);
  await new Promise((resolve) => server.once("listening", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/video`;
}
const serveVideo = (size?: number) => serve((_request, response) => response.end(video(size)));

const enlace = (url: string, more: Partial<EnlaceDirecto> = {}): EnlaceDirecto => ({
  url,
  kind: "file",
  headers: {},
  ...more,
});

/** Una API falsa, que solo quita de la cola lo que se le registra. */
function fakeApi(...cola: AnimeEnCola[]) {
  const api = {
    cola,
    failing: false,
    reports: [] as DescargaReport[],
    request: async (path: string, init?: RequestInit) => {
      if (path !== "/descargas") throw new Error(path);
      if (init?.method !== "POST") return Response.json(api.cola);
      if (api.failing) throw new Error("Sin conexión");
      const report = JSON.parse(String(init.body)) as DescargaReport;
      api.reports.push(report);
      api.cola = api.cola
        .map((anime) => ({
          ...anime,
          episodios: anime.episodios.filter(
            (number) => anime.slug !== report.slug || number !== report.number,
          ),
        }))
        .filter(({ episodios }) => episodios.length > 0);
      return new Response(null, { status: 204 });
    },
  };
  return api;
}

interface SetUp {
  api: ReturnType<typeof fakeApi>;
  /** El enlace que da cada Servidor de video, por su nombre. */
  enlaces?: Record<string, EnlaceDirecto | null>;
  servidores?: Partial<Servidor>[];
  usuario?: string;
  stallMs?: number;
}

function setUp({ api, enlaces = {}, usuario = "ana", stallMs = 300, ...more }: SetUp) {
  const names: Partial<Servidor>[] =
    more.servidores ?? Object.keys(enlaces).map((name) => ({ name }));
  const servidores = names.map(({ name = "Uno", sizeBytes = null }) => ({
    name,
    playerUrl: `https://${name}.example/`,
    sizeBytes,
    tab: null,
  }));
  const guard = createFileGuard({
    platform: process.platform,
    // La temporal está en AppData: aquí, el del Usuario es otro.
    home: join(dir, "Ana"),
    env: {},
    createdFile: join(dir, "creados.json"),
  });
  const tested = {
    /** Páginas de Episodio que se leyeron. */
    pages: [] as string[],
    page: async (): Promise<JkanimeReading<Servidor[]>> => ({ status: "read", value: servidores }),
    resolve: async ({ name }: Servidor): Promise<EnlaceDirecto | null> => enlaces[name] ?? null,
    tried: [] as string[],
    notified: [] as string[],
    states: [] as DescargasState[],
  };
  const descargas = createDescargas({
    request: api.request,
    registroFile: join(dir, `descargas-${usuario}.json`),
    descargar: createDescargar({
      openRoot: async () => {
        const opened = await guard.openRoot(folder);
        return opened.ok ? opened.root : null;
      },
      carpetas: createCarpetas(join(dir, "carpetas.json")),
      readServidores: async ({ slug, number }) => {
        tested.pages.push(`${slug}/${number}`);
        return tested.page();
      },
      resolve: (_episodio, servidores) =>
        servidores.map((servidor) => {
          tested.tried.push(servidor.name);
          return tested.resolve(servidor);
        }),
      measure: async () => null,
      transports: { file: createFileTransport({ fetch, stallMs }) },
    }),
    notifyDownloaded: ({ title, number }) => tested.notified.push(`${title}, Episodio ${number}`),
    onChange: (state) => tested.states.push(state),
  });
  /** Hace una Sincronización y espera a que no quede nada por hacer. */
  const sync = async () => {
    descargas.sessionChecked(downloading);
    await descargas.synced();
    await vi.waitFor(() => expect(descargas.getState().current).toBeNull());
  };
  return { ...tested, tested, descargas, sync };
}

const files = async (...path: string[]) => (await readdir(join(folder, ...path))).sort();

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
      stage.name === "resolving" ? `resolving ${stage.servidor?.position ?? "-"}` : stage.name,
    );
    expect([...new Set(seen)]).toEqual(["resolving -", "resolving 1", "downloading", "verifying"]);
    expect(stages.find(({ name }) => name === "downloading")).toMatchObject({ totalBytes: 5000 });
    await vi.waitFor(() => expect(api.reports).toHaveLength(1));
    expect(api.reports[0]).toEqual({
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
    expect(descargas.getState().recent).toMatchObject([
      { slug: "re-zero", number: 7, path, alreadyOnDisk: false },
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
    expect(first?.cola?.map(({ slug, episodios }) => [slug, ...episodios])).toEqual([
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
        Caído: enlace("http://127.0.0.1:1/"),
        Anuncio: enlace(await serveVideo(200)),
        Bueno: enlace(good),
        Otro: enlace(good),
      },
      servidores: [
        "Sin enlace",
        "Lista",
        "Página",
        "Borrado",
        "Caído",
        "Anuncio",
        "Bueno",
        "Otro",
      ].map((name) => ({ name, sizeBytes: 5200 })),
    });
    await sync();

    expect(tried.at(-1)).toBe("Bueno");
    expect(tried).toHaveLength(7);
    const servidores = states.flatMap(({ current }) =>
      current?.stage.name === "resolving" ? (current.stage.servidor ?? []) : [],
    );
    expect(servidores).toContainEqual({ position: 3, total: 8 });
    expect(await files("Karin")).toEqual(["01.mp4"]);
    await vi.waitFor(() => expect(api.reports).toMatchObject([{ videoServer: "Bueno" }]));
  });

  test("si ninguno sirve no deja nada en el disco ni en el registro, y sigue con el siguiente", async () => {
    const api = fakeApi(enCola("karin", "Karin", 1, 2));
    const { sync, tested, pages } = setUp({ api, servidores: [{ name: "Uno" }] });
    const url = await serveVideo();
    tested.resolve = async () => (pages.at(-1) === "karin/2" ? enlace(url) : null);
    await sync();
    await sync();

    expect(await files("Karin")).toEqual(["02.mp4"]);
    await vi.waitFor(() => expect(api.reports).toMatchObject([{ number: 2 }]));
    // La que falló no se repite sin parar.
    expect(pages).toEqual(["karin/1", "karin/2"]);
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
    const { sync, notified, descargas } = setUp({ api, enlaces: { Uno: enlace(url) } });
    await sync();

    expect(await files("Karin")).toEqual(["01.part"]);
    expect(api.reports).toEqual([]);
    expect(notified).toEqual([]);
    expect(descargas.getState().cola).toMatchObject([{ episodios: [1] }]);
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
    expect(descargas.getState().recent).toMatchObject([{ number: 7, alreadyOnDisk: true }]);
  });

  test("no toca lo que la app no creó, aunque ocupe su nombre", async () => {
    await mkdir(join(folder, "Karin"));
    // Vacío, así que no cuenta como el Episodio.
    await writeFile(join(folder, "Karin", "07.mp4"), "");
    await writeFile(join(folder, "Karin", "08.part"), "del Usuario");
    const api = fakeApi(enCola("karin", "Karin", 7, 8));
    const { sync } = setUp({ api, enlaces: { Uno: enlace(await serveVideo()) } });
    await sync();

    expect(await readFile(join(folder, "Karin", "07.mp4"), "utf8")).toBe("");
    expect(await readFile(join(folder, "Karin", "08.part"), "utf8")).toBe("del Usuario");
    expect(api.reports).toEqual([]);
  });

  test("sin la Carpeta raíz la cola espera sin gastar nada, y sigue sola cuando vuelve", async () => {
    await rename(folder, join(dir, "desconectada"));
    const api = fakeApi(enCola("karin", "Karin", 1, 2));
    const { sync, descargas, pages } = setUp({ api, enlaces: { Uno: enlace(await serveVideo()) } });
    await sync();
    expect(pages).toEqual([]);
    expect(descargas.getState().cola).toMatchObject([{ episodios: [1, 2] }]);

    await rename(join(dir, "desconectada"), folder);
    descargas.resume();

    await vi.waitFor(() => expect(api.reports).toHaveLength(2));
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
    expect(after.descargas.getState().recent).toMatchObject([{ number: 1 }]);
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
    expect(beto.descargas.getState().recent).toHaveLength(1);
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
    const { descargas, isStopped, pages, api, states } = await startSlow();
    descargas.sessionChecked(signedIn());

    expect(descargas.getState()).toMatchObject({ cola: null, current: null });
    await isStopped();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(pages).toEqual(["karin/1"]);
    expect(api.reports).toEqual([]);
    expect(states.at(-1)).toMatchObject({ cola: null, current: null });
    expect(await files("Karin")).toEqual(["01.part"]);
  });

  test("si el video se detiene a la mitad, se dice todo lo que llegó", async () => {
    const url = await serve((_request, response) => {
      response.setHeader("content-length", 5000).write(video(1000));
      setTimeout(() => response.write(video(1000)), 50);
    });
    const api = fakeApi(enCola("karin", "Karin", 1));
    const { descargas } = setUp({ api, enlaces: { Uno: enlace(url) }, stallMs: 5000 });
    descargas.sessionChecked(downloading);

    await vi.waitFor(() =>
      expect(descargas.getState().current?.stage).toMatchObject({ receivedBytes: 2000 }),
    );
    descargas.stop();
  });

  test("al salir el Usuario se detiene, y no cuenta nada más", async () => {
    const { descargas, isStopped, pages, api, states } = await startSlow();
    descargas.dispose();
    const { length } = states;
    expect(states.at(-1)).toMatchObject({ cola: null, current: null, recent: [] });

    await isStopped();
    await new Promise((resolve) => setTimeout(resolve, 50));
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

  test.each([
    ["jkanime no responde", { page: async () => ({ status: "unresponsive" }) as const }],
    [
      "la app cierra la ventana del reproductor",
      { resolve: () => Promise.reject(new PlayerLostError()) },
    ],
  ])(
    "si %s la cola espera, y prueba otra vez en la siguiente Sincronización",
    async (_case, broken) => {
      const api = fakeApi(enCola("karin", "Karin", 1, 2));
      const { sync, tested, pages } = setUp({ api, enlaces: { Uno: enlace(await serveVideo()) } });
      const { page, resolve } = tested;
      Object.assign(tested, broken);
      await sync();
      expect(pages).toEqual(["karin/1"]);

      Object.assign(tested, { page, resolve });
      await sync();
      expect(pages).toEqual(["karin/1", "karin/1", "karin/2"]);
      expect(await files("Karin")).toEqual(["01.mp4", "02.mp4"]);
    },
  );

  test("mientras jkanime pide la verificación, espera en la página del Episodio", async () => {
    const api = fakeApi(enCola("karin", "Karin", 1));
    const { descargas, tested } = setUp({ api });
    const { promise } = Promise.withResolvers<never>();
    tested.page = () => promise;
    descargas.sessionChecked(downloading);

    await vi.waitFor(() =>
      expect(descargas.getState().current?.stage).toEqual({ name: "resolving", servidor: null }),
    );
    descargas.stop();
  });
});
