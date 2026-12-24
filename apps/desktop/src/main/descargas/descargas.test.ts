import { randomBytes } from "node:crypto";
import {
  appendFile,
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
import type {
  AnimeEnCola,
  DescargaRegistrada,
  DescargaReport,
  Solicitud,
} from "@rice-anime/shared";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { DescargaStage, DescargasState } from "../../shared/descargas.ts";
import type { JkanimeReading } from "../../shared/jkanime.ts";
import { createFileGuard, DiskError } from "../file-guard.ts";
import type { Servidor } from "../jkanime/reader.ts";
import { signedIn } from "../testing.ts";
import { createCarpetas } from "./carpetas.ts";
import { createComprobar } from "./comprobacion.ts";
import { createDescargar, type OpenedRoot } from "./descargar.ts";
import { createDescargas } from "./descargas.ts";
import { type EnlaceDirecto, PlayerLostError, VerificationNeededError } from "./enlaces.ts";
import { createParciales } from "./parciales.ts";
import { createFileTransport, TransientEnlaceError, type Transport } from "./transporte.ts";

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
  again: [],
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
  await rm(dir, { recursive: true, force: true, maxRetries: 5 });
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

/** Una API falsa, que solo quita de la cola lo que se le registra, y pone lo que se le pide. */
function fakeApi(...cola: AnimeEnCola[]) {
  const api = {
    cola,
    failing: false,
    reports: [] as DescargaReport[],
    /** Lo que se pidió con "Reintentar" o "Volver a descargar". */
    solicitudes: [] as Solicitud[],
    /** Lo que la API tiene registrado de cualquier Anime. */
    registradas: [] as DescargaRegistrada[],
    request: async (path: string, init?: RequestInit) => {
      if (path === "/descargas/solicitudes" && !api.failing) {
        const wanted = JSON.parse(String(init?.body)) as Solicitud;
        api.solicitudes.push(wanted);
        const { slug, number, kind } = wanted;
        const again = kind === "redownload" ? [number] : [];
        api.cola = [...api.cola, { ...enCola(slug, "Karin", number), again }];
        return new Response(null, { status: 204 });
      }
      if (path === "/descargas/karin" && !api.failing) return Response.json(api.registradas);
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
  /** Las alturas de los videos, por su Servidor. Los demás no se pueden medir. */
  heights?: Record<string, number>;
  /** Por defecto, de sobra: solo lo bajan los tests en los que deja de llegar. */
  stallMs?: number;
  /** Por defecto, casi no espera entre un intento y otro. */
  retryMs?: number[];
  hls?: Transport;
}

function setUp({
  api,
  enlaces = {},
  usuario = "ana",
  stallMs = 10_000,
  retryMs = [1, 1, 1],
  heights = {},
  ...more
}: SetUp) {
  const names: Partial<Servidor>[] =
    more.servidores ?? Object.keys(enlaces).map((name) => ({ name }));
  const servidores = names.map(({ name = "Uno", sizeBytes = null, playerUrl, tab = null }) => ({
    name,
    playerUrl: playerUrl ?? `https://${name}.example/`,
    sizeBytes,
    tab,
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
    /** Las notificaciones del sistema. */
    notified: [] as string[],
    /** El espacio libre, si no es el de verdad. */
    freeBytes: null as number | null,
    states: [] as DescargasState[],
    online: true,
    /** Las verificaciones que pasó el Usuario para ver los reproductores de jkanime. */
    verified: [] as string[],
  };
  const carpetas = createCarpetas(join(dir, "carpetas.json"));
  const openRoot = async (): Promise<OpenedRoot> => {
    const opened = await guard.openRoot(folder);
    if (!opened.ok) return { ...opened, path: folder };
    const { freeBytes } = tested;
    return { ok: true, root: freeBytes === null ? opened.root : { ...opened.root, freeBytes } };
  };
  const descargas = createDescargas({
    request: api.request,
    comprobar: createComprobar({ openRoot, carpetas }),
    registroFile: join(dir, `descargas-${usuario}.json`),
    colaFile: join(dir, `cola-${usuario}.json`),
    esperas: { retryMs, recheckMs: 20 },
    descargar: createDescargar({
      openRoot,
      carpetas,
      parciales: createParciales(join(dir, "a-medias.json")),
      readServidores: async ({ slug, number }) => {
        tested.pages.push(`${slug}/${number}`);
        return tested.page();
      },
      resolve: (_episodio, servidores) =>
        servidores.map((servidor) => {
          tested.tried.push(servidor.name);
          return tested.resolve(servidor);
        }),
      measure: async ({ url }) => {
        const name = Object.keys(enlaces).find((name) => enlaces[name]?.url === url) ?? "";
        const height = heights[name];
        const resolution = height ? { width: (height * 16) / 9, height } : null;
        return { resolution, durationSeconds: null };
      },
      hasInternet: async () => tested.online,
      passVerification: async (url) => {
        tested.verified.push(url);
      },
      transports: {
        file: createFileTransport({ fetch, stallMs }),
        ...(more.hls && { hls: more.hls }),
      },
    }),
    notifyDownloaded: ({ title, number }) => tested.notified.push(`${title}, Episodio ${number}`),
    notifyFailed: ({ title, number }, reason) =>
      tested.notified.push(`Falló ${title}, Episodio ${number}: ${reason}`),
    notifyWaiting: ({ name }) => tested.notified.push(`Espera: ${name}`),
    onChange: (state) => tested.states.push(state),
  });
  /** Hace una Sincronización y espera a que no quede nada por hacer. */
  const sync = async () => {
    descargas.sessionChecked(downloading);
    await descargas.synced();
    await vi.waitFor(() => expect(descargas.getState().current).toBeNull(), 5000);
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
    expect(descargas.getState().exitosas).toMatchObject([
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
        Anuncio: enlace(await serveVideo(200)),
        Bueno: enlace(good),
        Otro: enlace(good),
      },
      servidores: ["Sin enlace", "Lista", "Página", "Borrado", "Anuncio", "Bueno", "Otro"].map(
        (name) => ({ name, sizeBytes: 5200 }),
      ),
    });
    await sync();

    expect(tried.at(-1)).toBe("Bueno");
    expect(tried).toHaveLength(6);
    const servidores = states.flatMap(({ current }) =>
      current?.stage.name === "resolving" ? (current.stage.servidor ?? []) : [],
    );
    expect(servidores).toContainEqual({ position: 3, total: 7 });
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
    expect(descargas.getState().fallidas).toMatchObject([
      { number: 1, attempts: 4, fallo: { reason: "no-link", servidores: 1 } },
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
      fallidas: [{ fallo: { saved: null } }],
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
    expect(descargas.getState().exitosas).toMatchObject([{ number: 7, alreadyOnDisk: true }]);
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
    expect(descargas.getState().fallidas.map(({ fallo }) => fallo.path)).toEqual([
      "08.part",
      "07.mp4",
    ]);
  });

  test("sin la Carpeta raíz la cola espera sin gastar nada, avisa una vez y sigue sola cuando vuelve", async () => {
    await rename(folder, join(dir, "desconectada"));
    const api = fakeApi(enCola("karin", "Karin", 1, 2));
    const { descargas, pages, notified } = setUp({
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
    await new Promise((resolve) => setTimeout(resolve, 100));
    descargas.resume();
    expect(pages).toEqual([]);
    expect(notified).toEqual(["Espera: no-folder"]);
    expect(descargas.getState().cola).toMatchObject([{ episodios: [2] }]);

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
    expect(after.descargas.getState().exitosas).toMatchObject([{ number: 1 }]);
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
    expect(beto.descargas.getState().exitosas).toHaveLength(1);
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

  test("al salir el Usuario se detiene, y no cuenta nada más", async () => {
    const { descargas, isStopped, pages, api, states } = await startSlow();
    descargas.dispose();
    const { length } = states;
    expect(states.at(-1)).toMatchObject({ cola: null, current: null, exitosas: [] });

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

  test("si la app cierra la ventana del reproductor no falla, y prueba otra vez en la siguiente Sincronización", async () => {
    const api = fakeApi(enCola("karin", "Karin", 1, 2));
    const { sync, tested, pages, notified } = setUp({
      api,
      enlaces: { Uno: enlace(await serveVideo()) },
    });
    const { resolve } = tested;
    tested.resolve = () => Promise.reject(new PlayerLostError());
    await sync();
    expect(pages).toEqual(["karin/1"]);
    expect(notified).toEqual([]);

    tested.resolve = resolve;
    await sync();
    expect(pages).toEqual(["karin/1", "karin/1", "karin/2"]);
    expect(await files("Karin")).toEqual(["01.mp4", "02.mp4"]);
  });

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

/** Un Servidor de video que deja seguir una descarga, y se puede cortar a la mitad. */
async function serveResumable({ bytes = randomVideo(), etag = '"uno"' as string | null } = {}) {
  const servidor = {
    bytes,
    etag,
    /** Corta tras enviar estos bytes de una respuesta, si no termina antes. */
    cutAfter: null as number | null,
    /** En lugar de cortar, se queda sin enviar más. */
    stalls: false,
    ignoresRange: false,
    /** Cuántas veces responde 503 a quien quiere seguir. */
    failsRange: 0,
    ranges: [] as (string | undefined)[],
    url: "",
  };
  servidor.url = await serve((request, response) => {
    const { range } = request.headers;
    servidor.ranges.push(range);
    if (range && servidor.failsRange > 0) {
      servidor.failsRange--;
      return response.writeHead(503).end();
    }
    const { length } = servidor.bytes;
    const from = servidor.ignoresRange ? 0 : Number(/^bytes=(\d+)-$/.exec(range ?? "")?.[1] ?? 0);
    response.setHeader("accept-ranges", "bytes").setHeader("content-length", length - from);
    if (servidor.etag) response.setHeader("etag", servidor.etag);
    if (range && !servidor.ignoresRange) {
      response.setHeader("content-range", `bytes ${from}-${length - 1}/${length}`);
      response.statusCode = 206;
    }
    const rest = servidor.bytes.subarray(from);
    if (servidor.cutAfter === null || rest.length <= servidor.cutAfter) return response.end(rest);
    response.write(rest.subarray(0, servidor.cutAfter));
    // Al cortar se pierde lo que la app todavía no leyó: se le da tiempo, también con la PC ocupada.
    if (!servidor.stalls) setTimeout(() => request.socket.destroy(), 200);
  });
  return servidor;
}

const MB = 1024 ** 2;
/** Un video en el que cada parte es distinta. */
function randomVideo(size = 3 * MB) {
  const bytes = randomBytes(size);
  video(64).copy(bytes, 0, 0, 24);
  return bytes;
}

const karin = () => fakeApi(enCola("karin", "Karin", 1));
const finalFile = () => readFile(join(folder, "Karin", "01.mp4"));
const stagesOf = <Name extends DescargaStage["name"]>(states: DescargasState[], name: Name) =>
  states.flatMap(({ current }) =>
    current?.stage.name === name ? [current.stage as Extract<DescargaStage, { name: Name }>] : [],
  );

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
    expect(descargas.getState().fallidas).toEqual([]);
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
    before.descargas.stop();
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
      [2, "jkanime-unresponsive"],
      [3, "jkanime-unresponsive"],
    ]);
    expect(descargas.getState()).toMatchObject({
      current: null,
      cola: [],
      fallidas: [{ number: 1, attempts: 4, fallo: { reason: "jkanime-unresponsive", saved } }],
    });
    expect(notified).toEqual(["Falló Karin, Episodio 1: jkanime-unresponsive"]);
    await vi.waitFor(() =>
      expect(api.reports).toMatchObject([
        { result: "failed", reason: "jkanime-unresponsive", attempts: 4 },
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
    expect(after.descargas.getState().fallidas).toMatchObject([{ number: 1 }]);

    // Se completó una Revisión.
    api.cola = [enCola("karin", "Karin", 1)];
    await after.descargas.reload();
    expect(after.descargas.getState().fallidas).toEqual([]);
    await vi.waitFor(() => expect(api.reports).toMatchObject([{ result: "completed" }]));
    expect(after.descargas.getState()).toMatchObject({ fallidas: [], exitosas: [{ number: 1 }] });
  });

  test("Reintentar la pide a la API y la baja enseguida; sin conexión no puede", async () => {
    const { descargas, sync, tested, api } = open(await serveVideo());
    const { resolve } = tested;
    tested.resolve = async () => null;
    api.failing = true;
    await sync();
    // La API todavía no sabe que falló.
    expect(await descargas.ask("karin", 1, "retry")).toBe(false);
    expect(descargas.getState().fallidas).toHaveLength(1);

    api.failing = false;
    tested.resolve = resolve;
    expect(await descargas.ask("karin", 1, "retry")).toBe(true);
    expect(api.solicitudes).toEqual([{ slug: "karin", number: 1, kind: "retry" }]);
    await vi.waitFor(() =>
      expect(api.reports).toMatchObject([{ result: "failed" }, { result: "completed" }]),
    );
    expect(await files("Karin")).toEqual(["01.mp4"]);
    await expect(descargas.ask("../karin", 1, "retry")).rejects.toThrow();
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
    descargas.cancel("karin", 2);
    expect(descargas.getState().current).not.toBeNull();
    descargas.cancel("karin", 1);
    await vi.waitFor(() => expect(api.reports).toMatchObject([{ result: "cancelled" }]));

    expect(descargas.getState()).toMatchObject({
      current: null,
      cola: [],
      fallidas: [],
      canceladas: [{ slug: "karin", number: 1 }],
    });
    expect(notified).toEqual([]);
    expect(await files("Karin")).toEqual(["01.part"]);
    await sync();
    expect(pages).toEqual(["karin/1"]);

    servidor.cutAfter = null;
    expect(await descargas.ask("karin", 1, "retry")).toBe(true);
    await vi.waitFor(() => expect(api.reports).toHaveLength(2));
    expect(await finalFile()).toEqual(servidor.bytes);
    expect(descargas.getState().canceladas).toEqual([]);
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
    descargas.cancel("karin", 1);
    await sync();

    expect(descargas.getState()).toMatchObject({ cola: [], canceladas: [{ number: 1 }] });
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
    own.cutAfter = 2 * MB;
    /** El primero no da enlace hasta que el segundo se corta. */
    const start = () => {
      const opened = setUp({ api: karin(), servidores, retryMs: [] });
      opened.tested.resolve = async ({ playerUrl }) => {
        if (playerUrl === second) return enlace(own.url);
        return own.ranges.length > 0 ? enlace(other.url) : null;
      };
      return opened;
    };
    const before = start();
    await before.sync();
    before.descargas.dispose();
    own.cutAfter = null;
    await start().sync();
    expect(own.ranges).toEqual([undefined, `bytes=${MB}-`]);
    expect(other.ranges).toEqual([]);
    expect(await finalFile()).toEqual(own.bytes);

    // Otra vez a medias, y ahora jkanime solo da el otro.
    await rm(join(folder, "Karin", "01.mp4"));
    own.ranges.length = 0;
    own.cutAfter = 2 * MB;
    const again = start();
    await again.sync();
    again.descargas.dispose();
    const last = start();
    const { value } = (await last.tested.page()) as { value: Servidor[] };
    last.tested.page = async () => ({ status: "read", value: value.slice(0, 1) });
    await last.sync();
    expect(other.ranges).toEqual([undefined]);
    expect(await finalFile()).toEqual(other.bytes);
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
    expect(descargas.getState().fallidas).toMatchObject([{ fallo: { reason: "network", saved } }]);
    expect(await files("Karin")).toEqual(["01.part"]);
    expect(servidor.ranges).toEqual([undefined, ...Array(3).fill(`bytes=${MB}-`)]);

    servidor.failsRange = 1;
    servidor.cutAfter = null;
    expect(await descargas.ask("karin", 1, "retry")).toBe(true);
    await vi.waitFor(() => expect(api.reports).toHaveLength(2));
    expect(await finalFile()).toEqual(servidor.bytes);
    expect(servidor.ranges.slice(4)).toEqual(Array(2).fill(`bytes=${MB}-`));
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
    const setup = setUp({ api: karin(), enlaces, servidores, heights });
    const { resolve } = setup.tested;
    let asked = 0;
    setup.tested.resolve = async (servidor) => {
      if (servidor.tab && ++asked <= times) throw new VerificationNeededError(playerUrl);
      return resolve(servidor);
    };
    return setup;
  }

  test("la espera y sigue con ellos, sin gastar ningún intento", async () => {
    const { sync, tested, states, descargas } = await openPlayers(1, {
      VOE: enlace(await serveVideo()),
    });
    await sync();

    expect(tested.verified).toEqual([playerUrl]);
    expect(await finalFile()).toEqual(video(6000));
    // Así la tarjeta y el pie pueden decir que la espera.
    expect(stagesOf(states, "resolving").at(-1)).not.toEqual({ name: "resolving", servidor: null });
    expect(
      stagesOf(states, "resolving").filter(({ servidor }) => servidor === null).length,
    ).toBeGreaterThan(1);
    expect(descargas.getState().fallidas).toEqual([]);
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
    expect(descargas.getState().fallidas).toMatchObject([
      { attempts: 4, fallo: { reason: "jkanime-verification" } },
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
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(pages).toEqual(["karin/1"]);
    expect(notified).toEqual([]);
    expect(descargas.getState().fallidas).toEqual([]);

    tested.page = page;
    tested.online = true;
    await vi.waitFor(() => expect(api.reports).toHaveLength(3));
    const completed = { result: "completed", attempts: 1 };
    expect(api.reports).toMatchObject([completed, completed, completed]);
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
