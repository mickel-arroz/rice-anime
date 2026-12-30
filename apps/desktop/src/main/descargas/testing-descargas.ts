import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, realpath, rm } from "node:fs/promises";
import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type AnimeEnCola,
  type DescargaRegistrada,
  type DescargaReport,
  descargaReports,
  type FaltanRequest,
  type FichaAnterior,
  isSameFicha,
  porSitio,
  type Sitio,
  type SitioId,
  type Solicitud,
  type SueltosRequest,
  sitiosActivos,
} from "@rice-anime/shared";
import { afterEach, beforeEach, expect, vi } from "vitest";
import type { DescargaStage, DescargasState, EpisodioRef } from "../../shared/descargas.ts";
import type { SitioReading } from "../../shared/sitios.ts";
import { createFileGuard } from "../file-guard.ts";
import type { Servidor, ServidoresLeidos } from "../sitios/adapter.ts";
import { enJkanime, signedIn } from "../testing.ts";
import { createBuscarVideos } from "./buscar-videos.ts";
import { createCarpetas } from "./carpetas.ts";
import { createComprobar } from "./comprobacion.ts";
import { createConexionesPorServidor } from "./conexiones.ts";
import { createDescargar, type OpenedRoot } from "./descargar.ts";
import { createDescargas } from "./descargas.ts";
import type { EnlaceDirecto } from "./enlaces.ts";
import type { FichaEnSitio, FindFicha, SitioDeDescargas } from "./episodio-en-sitios.ts";
import { createParciales } from "./parciales.ts";
import { createFileTransport, type Transport } from "./transporte.ts";

export const downloading = signedIn({ downloadsSince: "2026-12-24T20:00:00.000Z" });

/** Un MP4 mínimo: lo que lo distingue son sus primeros bytes. */
export const video = (size = 5000) => {
  const bytes = Buffer.alloc(size, 1);
  bytes.write("\0\0\0\x18ftypisom", 0, "latin1");
  // Un índice vacío, y el resto de datos.
  bytes.write("\0\0\0\x08moov", 24, "latin1");
  bytes.writeUInt32BE(size - 32, 32);
  bytes.write("mdat", 36, "latin1");
  return bytes;
};

export const enCola = (slug: string, title: string, ...episodios: number[]): AnimeEnCola => ({
  ...enJkanime(slug),
  fichas: [enJkanime(slug)],
  title,
  startEpisodio: 1,
  episodios: episodios.map((number) => ({
    number,
    isAgain: false,
    isRequested: false,
    readyAt: null,
  })),
});
/** Lo mismo, pedido a mano. */
export const pedido = (slug: string, title: string, ...episodios: number[]): AnimeEnCola => ({
  ...enCola(slug, title),
  episodios: episodios.map((number) => ({
    number,
    isAgain: false,
    isRequested: true,
    readyAt: null,
  })),
});

/** Una carpeta temporal, nueva en cada test. */
export let dir: string;
/** La Carpeta raíz, dentro de ella. */
export let folder: string;
let servers: Server[];

/** Prepara cada test del archivo que la llama, y al terminar no deja nada abierto ni en el disco. */
export function prepareDescargas() {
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
}

/** Un Servidor de video en esta computadora. */
export async function openServer(listener: RequestListener) {
  const server = createServer(listener).listen(0, "127.0.0.1");
  servers.push(server);
  await new Promise((resolve) => server.once("listening", resolve));
  return server;
}
/** La dirección de uno que solo tiene un video. */
export async function serve(listener: RequestListener) {
  const server = await openServer(listener);
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/video`;
}
export const serveVideo = (size?: number) =>
  serve((_request, response) => response.end(video(size)));

export const enlace = (url: string, more: Partial<EnlaceDirecto> = {}): EnlaceDirecto => ({
  url,
  kind: "file",
  headers: {},
  ...more,
});

/** De los que se puede preguntar qué se registró. */
const animeDescargasPaths = [
  "/descargas/jkanime/karin",
  "/descargas/jkanime/bleach",
  "/descargas/animeav1/chibi-vampire",
];

/** Una API falsa, que solo quita de la cola lo que se le registra, y pone lo que se le pide. */
export function fakeApi(...cola: AnimeEnCola[]) {
  const api = {
    cola,
    failing: false,
    /** No responde al registrar lo que terminó. */
    failingReports: false,
    reports: [] as DescargaReport[],
    /** Cuántas registró en cada petición. */
    envios: [] as number[],
    /** Los números de los Episodios que no están en el Catálogo. */
    unknown: [] as number[],
    /** Con qué responde al registrar, si no es que sí. */
    reportsStatus: 200,
    /** Las veces que rechazó una petición entera. */
    rejectedReports: 0,
    /** Lo que se pidió con "Reintentar" o "Volver a descargar". */
    solicitudes: [] as Solicitud[],
    /** Los Episodios sueltos de cada petición. */
    sueltos: [] as number[][],
    /** Las Fichas que el Usuario quitó del Anime del que se piden sueltos. */
    anteriores: undefined as FichaAnterior[] | undefined,
    /** Los que pone en la cola "Descargar los que faltan aquí". */
    faltan: [] as number[],
    /** Lo que la API tiene registrado de cualquier Anime. */
    registradas: [] as DescargaRegistrada[],
    request: async (path: string, init?: RequestInit) => {
      if (path === "/descargas/solicitudes" && !api.failing) {
        const wanted = JSON.parse(String(init?.body)) as Solicitud;
        api.solicitudes.push(wanted);
        const { slug, number, kind } = wanted;
        const episodio = {
          number,
          isAgain: kind === "redownload",
          isRequested: true,
          readyAt: null,
        };
        api.cola = [...api.cola, { ...enCola(slug, "Karin"), episodios: [episodio] }];
        return new Response(null, { status: 204 });
      }
      if (path === "/descargas/solicitudes/sueltos" && !api.failing) {
        const { sitio, slug, numbers } = JSON.parse(String(init?.body)) as SueltosRequest;
        api.sueltos.push(numbers);
        const known = numbers.filter((number) => !api.unknown.includes(number));
        const fichas = [{ sitio, slug }];
        const { anteriores } = api;
        api.cola = [{ ...pedido(slug, "Karin", ...known), sitio, fichas, anteriores }];
        return new Response(null, { status: 204 });
      }
      if (path === "/descargas/solicitudes/faltan" && !api.failing) {
        const { slug } = JSON.parse(String(init?.body)) as FaltanRequest;
        api.cola = [pedido(slug, "Karin", ...api.faltan)];
        return new Response(null, { status: 204 });
      }
      if (animeDescargasPaths.includes(path) && !api.failing) return Response.json(api.registradas);
      if (path === "/descargas") return Response.json(api.cola);
      if (path !== "/descargas/terminadas") throw new Error(path);
      if (api.failing || api.failingReports) throw new Error("Sin conexión");
      const all = JSON.parse(String(init?.body)) as DescargaReport[];
      const status = descargaReports.safeParse(all).success ? api.reportsStatus : 400;
      if (status !== 200) {
        api.rejectedReports++;
        return new Response(null, { status });
      }
      const isKnown = ({ number }: DescargaReport) => !api.unknown.includes(number);
      const reports = all.filter(isKnown);
      api.reports.push(...reports);
      api.envios.push(reports.length);
      const isReported = (anime: AnimeEnCola, number: number) =>
        reports.some((one) => isSameFicha(anime, one) && number === one.number);
      api.cola = api.cola
        .map((anime) => ({
          ...anime,
          episodios: anime.episodios.filter(({ number }) => !isReported(anime, number)),
        }))
        .filter(({ episodios }) => episodios.length > 0);
      return Response.json({
        unknown: all.flatMap((one, index) => (isKnown(one) ? [] : [index])),
      });
    },
  };
  return api;
}

export const MB = 1024 ** 2;
export const GB = 1024 ** 3;
/** Espacio libre de sobra para cualquier Descarga. */
const plentyBytes = 500 * GB;

/** Lo que una Descarga usa del disco, con sus archivos en la carpeta temporal. */
export function openDisk() {
  const guard = createFileGuard({
    platform: process.platform,
    // La temporal está en AppData: aquí, el del Usuario es otro.
    home: join(dir, "Ana"),
    env: {},
    createdFile: join(dir, "creados.json"),
    appFolders: [],
  });
  return {
    openRoot: async (root = folder): Promise<OpenedRoot> => {
      const opened = await guard.openRoot(root);
      // El espacio no es el de verdad: los tests no pueden depender de lo lleno que esté este disco.
      return opened.ok
        ? { ok: true, root: { ...opened.root, freeBytes: plentyBytes } }
        : { ...opened, path: root };
    },
    carpetas: createCarpetas(join(dir, "carpetas.json")),
    parciales: createParciales(join(dir, "a-medias.json")),
  };
}

/** Cada Anime solo tiene la Ficha de la que se pide el Episodio. */
export const findOwnFicha: FindFicha = async ({ sitio, slug }, wanted) =>
  sitio === wanted ? { status: "found", ficha: { sitio, slug } } : { status: "missing" };

export interface SetUp {
  api: ReturnType<typeof fakeApi>;
  /** El enlace que da cada Servidor de video, por su nombre o, si solo es de un Sitio, `<Sitio>/<nombre>`. */
  enlaces?: Record<string, EnlaceDirecto | null>;
  servidores?: Partial<Servidor>[];
  /** Los que tiene cada Sitio, por su nombre. El que no está aquí no tiene el Episodio. */
  porSitio?: Partial<Record<SitioId, string[]>>;
  usuario?: string;
  /** Las alturas de los videos, por su Servidor, como los enlaces. Los demás no se pueden medir. */
  heights?: Record<string, number>;
  /** Lo que duran, en segundos, igual. */
  durations?: Record<string, number>;
  /** Por defecto, de sobra: solo lo bajan los tests en los que deja de llegar. */
  stallMs?: number;
  /** Por defecto, casi no espera entre un intento y otro. */
  retryMs?: number[];
  hls?: Transport;
  /** Lo que pide cada conexión de una vez. Por defecto, más de lo que pesa un video de prueba. */
  tramoBytes?: number;
  conexionWaits?: Parameters<typeof createConexionesPorServidor>[0];
  /** Cada cuánto se guarda qué hay ya de un MP4. */
  saveMs?: number;
  /** Con qué baja los videos la app. Por defecto, como `serveResumable` necesita. */
  fetch?: typeof fetch;
  /** Otra lista de Sitios activos. Después se cambia en `tested.activos`. */
  activos?: readonly Sitio[];
}

export function setUp({
  api,
  enlaces = {},
  usuario = "ana",
  stallMs = 10_000,
  retryMs = [1, 1, 1],
  heights = {},
  durations = {},
  tramoBytes,
  conexionWaits,
  saveMs,
  ...more
}: SetUp) {
  const names: Partial<Servidor>[] =
    more.servidores ?? Object.keys(enlaces).map((name) => ({ name }));
  const toServidor = ({
    name = "Uno",
    sizeBytes = null,
    playerUrl,
    tab = null,
  }: Partial<Servidor>): Servidor => ({
    ...{ name, sizeBytes, tab },
    playerUrl: playerUrl ?? `https://${name}.example/`,
  });
  const servidoresOf = (sitio: SitioId) =>
    more.porSitio
      ? (more.porSitio[sitio] ?? []).map((name) =>
          toServidor({ name, playerUrl: `https://${name}.example/${sitio}` }),
        )
      : names.map(toServidor);
  const keyIn = (sitio: SitioId, name: string) =>
    `${sitio}/${name}` in enlaces ? `${sitio}/${name}` : name;
  const tested = {
    /** Los Sitios activos ahora. */
    activos: more.activos ?? sitiosActivos,
    /** El Usuario sigue queriendo lo que toca por seguir su Anime. */
    isQuerido: true,
    /** Páginas de Episodio que se leyeron. */
    pages: [] as string[],
    /** De qué Sitio era cada una. */
    visited: [] as SitioId[],
    page: async ({ sitio }: EpisodioRef): Promise<SitioReading<ServidoresLeidos>> => ({
      status: "read",
      value: servidoresOf(sitio),
    }),
    /** Los Sitios que fallan enteros. */
    down: new Set<SitioId>(),
    /** Qué Ficha tiene en ese Sitio un Anime del que no se conoce ninguna. */
    findFicha: async (_episodio: EpisodioRef, _sitio: SitioId): Promise<FichaEnSitio> => ({
      status: "missing",
    }),
    resolve: async (
      { name }: Servidor,
      sitio: SitioId = "jkanime",
    ): Promise<EnlaceDirecto | null> => enlaces[keyIn(sitio, name)] ?? null,
    tried: [] as string[],
    /** Lo mismo, con su Sitio: `<Sitio>/<nombre>`. */
    triedIn: [] as string[],
    /** Las notificaciones del sistema. */
    notified: [] as string[],
    /** El espacio libre, o `null` si el sistema no lo dice. */
    freeBytes: plentyBytes as number | null,
    states: [] as DescargasState[],
    /** El Catálogo ya tiene lo que se leyó. */
    ensureSaved: async (_slug: string) => {},
    online: true,
    /** El disco de la Carpeta raíz está conectado. */
    isPlugged: true,
    /** La Carpeta raíz, si ya no es la del principio. */
    folder: undefined as string | undefined,
    /** Lo que pasa justo después de abrir la Carpeta raíz, una sola vez. */
    onRootOpened: undefined as (() => Promise<void>) | undefined,
    /** Las veces que se comprobó la Carpeta raíz, y si hay internet. */
    rootChecks: 0,
    internetChecks: 0,
    /** Los intentos que ya terminaron, también los detenidos. */
    endedAttempts: 0,
    /** Las verificaciones que esperó cada Descarga: la página que la pide, o `null` si es todo el Sitio. */
    verified: [] as (string | null)[],
    /** De qué Sitio era cada una. */
    verifiedIn: [] as SitioId[],
    /** Espera a que el Usuario la pase. Sin más, la pasa enseguida. */
    passVerification: async (_url: string | null, _signal: AbortSignal) => {},
  };
  const disk = openDisk();
  const { carpetas } = disk;
  const openRoot = async (): Promise<OpenedRoot> => {
    tested.rootChecks++;
    if (!tested.isPlugged) return { ok: false, path: folder, problem: "missing" };
    const opened = await disk.openRoot(tested.folder);
    const { freeBytes, onRootOpened } = tested;
    tested.onRootOpened = undefined;
    await onRootOpened?.();
    return opened.ok ? { ok: true, root: { ...opened.root, freeBytes } } : opened;
  };
  const sitio = (id: SitioId): SitioDeDescargas => ({
    readServidores: async (episodio) => {
      expect(episodio.sitio).toBe(id);
      tested.visited.push(id);
      tested.pages.push(`${episodio.slug}/${episodio.number}`);
      return tested.page(episodio);
    },
    passVerification: (url, signal) => {
      tested.verified.push(url);
      tested.verifiedIn.push(id);
      return tested.passVerification(url, signal);
    },
    isDown: () => tested.down.has(id),
    confirmDown: async () => tested.down.has(id),
    resolve: (_episodio, servidores) =>
      servidores.map((servidor) => {
        tested.tried.push(servidor.name);
        tested.triedIn.push(`${id}/${servidor.name}`);
        return tested.resolve(servidor, id);
      }),
  });
  const descargar = createDescargar({
    ...disk,
    openRoot,
    sitios: porSitio(sitio),
    getActivos: () => tested.activos,
    measure: async ({ url }) => {
      const name = Object.keys(enlaces).find((name) => enlaces[name]?.url === url) ?? "";
      const height = heights[name];
      const resolution = height ? { width: (height * 16) / 9, height } : null;
      return { resolution, durationSeconds: durations[name] ?? null };
    },
    hasInternet: async () => {
      tested.internetChecks++;
      return tested.online;
    },
    conexionesDe: createConexionesPorServidor(conexionWaits),
    transports: {
      file: createFileTransport({
        ...{ fetch: more.fetch ?? fetchThenCut, stallMs, retryMs: 20 },
        ...(tramoBytes && { tramoBytes }),
        ...(saveMs && { saveMs }),
      }),
      ...(more.hls && { hls: more.hls }),
    },
  });
  const descargas: ReturnType<typeof createDescargas> = createDescargas({
    request: api.request,
    ensureSaved: ({ slug }) => tested.ensureSaved(slug),
    shareCarpeta: carpetas.share,
    releaseCarpeta: carpetas.release,
    adoptCarpeta: carpetas.adopt,
    comprobar: createComprobar({ openRoot, carpetas }),
    buscarVideos: createBuscarVideos({ openRoot, carpetas }),
    registroFile: join(dir, `descargas-${usuario}.json`),
    colaFile: join(dir, `cola-${usuario}.json`),
    pausaFile: join(dir, `pausa-${usuario}.json`),
    esperas: { retryMs, recheckMs: 20 },
    getActivos: () => tested.activos,
    isQuerido: () => tested.isQuerido,
    findFicha: async (episodio, sitio) => {
      const ficha = descargas.fichasOf(episodio).find((one) => one.sitio === sitio);
      return ficha ? { status: "found", ficha } : tested.findFicha(episodio, sitio);
    },
    descargar: (episodio, findFicha) => {
      const intentar = descargar(episodio, findFicha);
      return (options) => intentar(options).finally(() => tested.endedAttempts++);
    },
    notifyDownloaded: ({ title, number }) => tested.notified.push(`${title}, Episodio ${number}`),
    notifyChoose: ({ title, number, cause }) =>
      tested.notified.push(`Elige ${title} en ${cause.sitio}, Episodio ${number}`),
    notifyFailed: ({ title, number }, { reason }) =>
      tested.notified.push(`Falló ${title}, Episodio ${number}: ${reason}`),
    notifyWaiting: ({ name }) => tested.notified.push(`Espera: ${name}`),
    onChange: (state) => tested.states.push(state),
    // El avance va aparte: para los tests es un estado más.
    onProgress: () => tested.states.push(descargas.getState()),
  });
  /** Hace una Sincronización y espera a que no quede nada por hacer. */
  const sync = async () => {
    descargas.sessionChecked(downloading);
    await descargas.synced();
    await vi.waitFor(() => expect(descargas.getState().current).toBeNull());
  };
  /** Espera a que termine ese número de intentos, y a lo que la cola haga después. */
  const attemptsEnded = async (count: number) => {
    await vi.waitFor(() => expect(tested.endedAttempts).toBe(count));
    await new Promise(setImmediate);
  };
  return { ...tested, tested, descargas, sync, attemptsEnded };
}

export const files = async (...path: string[]) => (await readdir(join(folder, ...path))).sort();

/** Las respuestas de `serveResumable` que se van a cortar. Cada una lleva la suya en esta cabecera. */
const corteHeader = "x-corte";
const cortes = new Map<string, { afterBytes: number; cut(): void }>();

/**
 * El `fetch` de la app. Al cortar se pierde lo que todavía no leyó, y cuánto es depende de lo ocupada que esté
 * la PC: aquí se corta cuando ya lo leyó todo y pide más.
 */
const fetchThenCut: typeof fetch = async (input, init) => {
  const response = await fetch(input, init);
  const corte = cortes.get(response.headers.get(corteHeader) ?? "");
  if (!corte || !response.body) return response;
  const reader = response.body.getReader();
  let left = corte.afterBytes;
  const body = new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        if (left <= 0) corte.cut();
        const { value } = await reader.read();
        if (!value) return controller.close();
        left -= value.length;
        controller.enqueue(value);
      },
      cancel: (reason) => reader.cancel(reason),
    },
    { highWaterMark: 0 },
  );
  return new Response(body, response);
};

/** Un Servidor de video que deja seguir una descarga, y se puede cortar a la mitad. */
export async function serveResumable({
  bytes = randomVideo(),
  etag = '"uno"' as string | null,
} = {}) {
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
    if (!servidor.stalls) {
      const id = randomUUID();
      cortes.set(id, { afterBytes: servidor.cutAfter, cut: () => request.socket.destroy() });
      response.setHeader(corteHeader, id);
    }
    response.write(rest.subarray(0, servidor.cutAfter));
  });
  return servidor;
}

/** Un video en el que cada parte es distinta. */
export function randomVideo(size = 3 * MB) {
  const bytes = randomBytes(size);
  video(64).copy(bytes, 0, 0, 24);
  return bytes;
}

export const karin = () => fakeApi(enCola("karin", "Karin", 1));
export const finalFile = () => readFile(join(folder, "Karin", "01.mp4"));
export const stagesOf = <Name extends DescargaStage["name"]>(
  states: DescargasState[],
  name: Name,
) =>
  states.flatMap(({ current }) =>
    current?.stage.name === name ? [current.stage as Extract<DescargaStage, { name: Name }>] : [],
  );

/** Unos videos que dan enlace, con su altura. `null`, si no se puede medir. */
export async function serveVideos(alturas: Record<string, number | null>) {
  const enlaces = Object.fromEntries(
    await Promise.all(
      Object.keys(alturas).map(async (key) => [key, enlace(await serveVideo())] as const),
    ),
  );
  const heights = Object.fromEntries(
    Object.entries(alturas).flatMap(([key, height]) => (height ? [[key, height] as const] : [])),
  );
  return { enlaces, heights };
}
