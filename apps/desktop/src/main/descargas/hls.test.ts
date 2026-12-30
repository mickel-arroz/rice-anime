import { createCipheriv } from "node:crypto";
import { readdir, readFile, rm } from "node:fs/promises";
import type { RequestListener, Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { porSitio } from "@rice-anime/shared";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { DescargaStage, WaitCause } from "../../shared/descargas.ts";
import { enJkanime, getActivosDeLaApp } from "../testing.ts";
import { createMeasure } from "./calidad.ts";
import { createConexionesPorServidor } from "./conexiones.ts";
import { createDescargar } from "./descargar.ts";
import type { EnlaceDirecto } from "./enlaces.ts";
import type { SitioDeDescargas } from "./episodio-en-sitios.ts";
import { TransientEnlaceError } from "./servidor-http.ts";
import { bmp, herramientas, inspect, sampleHls, sampleMp4, withPrograms } from "./testing.ts";
import {
  dir,
  findOwnFicha,
  folder,
  openDisk,
  openServer,
  prepareDescargas,
} from "./testing-descargas.ts";
import { createFileTransport } from "./transporte.ts";
import { createHlsTransport } from "./transporte-hls.ts";

const { ffmpeg = "", ffprobe = "" } = herramientas ?? {};
const episodio = {
  ...enJkanime("karin"),
  title: "Karin",
  number: 7,
  startEpisodio: 1,
  isAgain: false,
};

let server: Server;
let origin: string;
/** Lo que sirve el Servidor de video, por su ruta. */
let files: Record<string, Buffer>;
/** Se encarga de una petición, si devuelve `true`. */
let intercept: (...args: Parameters<RequestListener>) => boolean;
let requests: { url: string; headers: Record<string, unknown> }[];

prepareDescargas();
beforeEach(async () => {
  files = {};
  requests = [];
  intercept = () => false;
  server = await openServer((request, response) => {
    const { url = "", headers } = request;
    requests.push({ url, headers });
    if (intercept(request, response)) return;
    const file = files[url];
    if (!file) return response.writeHead(404).end("<html>No está</html>");
    const [, start, end] = /bytes=(\d+)-(\d*)/.exec(headers.range ?? "") ?? [];
    if (!start) return response.setHeader("accept-ranges", "bytes").end(file);
    const last = Math.min(end ? Number(end) : file.length, file.length - 1);
    response.setHeader("content-range", `bytes ${start}-${last}/${file.length}`);
    response.writeHead(206).end(file.subarray(Number(start), last + 1));
  });
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

const enlace = (path: string, more: Partial<EnlaceDirecto> = {}): EnlaceDirecto => ({
  url: origin + path,
  kind: "hls",
  headers: {},
  ...more,
});
const isSegment = (url = "") => /-\d+\.(ts|m4s)$/.test(url);

/** Hace la Descarga del Episodio con esos enlaces, uno por Servidor. */
async function download(
  enlaces: EnlaceDirecto[],
  {
    stallMs = 1000,
    patienceMs = 2000,
    isOnline = () => true,
    names = [],
  }: { stallMs?: number; patienceMs?: number; isOnline?(): boolean; names?: string[] } = {},
) {
  const stages: DescargaStage[] = [];
  const pauses: WaitCause[] = [];
  const controller = new AbortController();
  const sitio: SitioDeDescargas = {
    readServidores: async () => ({
      status: "read",
      value: enlaces.map(({ url }, index) => ({
        name: names[index] ?? `Servidor ${index + 1}`,
        playerUrl: url,
        // Los videos de prueba duran lo que un anuncio.
        sizeBytes: 1000,
        tab: null,
      })),
    }),
    resolve: (_episodio, servidores) =>
      servidores.map(async ({ playerUrl }) => enlaces.find(({ url }) => url === playerUrl) ?? null),
    passVerification: async () => {},
    isDown: () => false,
    confirmDown: async () => false,
  };
  const descargar = createDescargar({
    ...openDisk(),
    getActivos: getActivosDeLaApp,
    sitios: porSitio(() => sitio),
    measure: createMeasure({ fetch, ffprobe, stallMs, retryMs: 10 }),
    hasInternet: async () => isOnline(),
    conexionesDe: createConexionesPorServidor(),
    transports: {
      file: createFileTransport({ fetch, stallMs }),
      hls: createHlsTransport({ fetch, ffmpeg, stallMs, retryMs: 10, patienceMs }),
    },
  });
  const intentar = descargar(episodio, findOwnFicha);
  const attempt = (isLast: boolean) =>
    intentar({
      maxRetries: isLast ? 0 : 3,
      signal: controller.signal,
      onStage: (stage) => stages.push(stage),
      untilFixed: async ({ cause, recheck }, signal) => {
        pauses.push(cause);
        while (!signal.aborted && (await recheck()))
          await new Promise((done) => setTimeout(done, 10));
      },
    });
  const outcome = attempt(names.length === 0);
  /** Otro intento de la misma Descarga. */
  const retry = () => attempt(false);
  return { outcome, retry, stages, controller, pauses };
}
const saved = () => join(folder, "Karin", "07.mp4");
const onDisk = () => readdir(join(folder, "Karin"));

describe("una Descarga HLS", withPrograms, () => {
  test("termina como un MP4 normal con el nombre acordado", async () => {
    files = sampleHls(dir, "v");
    const { outcome, stages } = await download([enlace("/v.m3u8", { headers: { referer: "r" } })]);

    expect(await outcome).toMatchObject({
      status: "completed",
      path: saved(),
      desde: { videoServer: "Servidor 1" },
    });
    expect(await onDisk()).toEqual(["07.mp4"]);
    expect(inspect(saved())).toEqual({
      streams: ["h264", "aac"],
      height: 180,
      seconds: 4,
      frames: 96,
    });
    // Entero y con un índice: uno en fragmentos no deja saltar en todos los reproductores.
    const text = (await readFile(saved())).toString("latin1");
    expect(text).toContain("moov");
    expect(text).not.toContain("moof");
    expect(stages.map(({ name }) => name)).toContain("verifying");
    expect(stages.find(({ name }) => name === "downloading")).toMatchObject({ totalBytes: null });
    expect(requests.every(({ headers }) => headers.referer === "r")).toBe(true);
  });

  test("une el video y el audio de la mejor variante, cuando van aparte", async () => {
    files = {
      ...sampleHls(dir, "grande", { size: "640x360", streams: "video", fmp4: true }),
      ...sampleHls(dir, "chica", { streams: "video", fmp4: true }),
      ...sampleHls(dir, "audio", { streams: "audio", fmp4: true }),
      "/maestra.m3u8": Buffer.from(`#EXTM3U
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="Japonés",DEFAULT=YES,URI="audio.m3u8"
#EXT-X-STREAM-INF:BANDWIDTH=9,RESOLUTION=320x180,AUDIO="a"
chica.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=5,RESOLUTION=640x360,AUDIO="a"
grande.m3u8
`),
    };
    const { outcome } = await download([enlace("/maestra.m3u8")]);

    expect(await outcome).toMatchObject({ status: "completed" });
    expect(inspect(saved())).toEqual({
      streams: ["h264", "aac"],
      height: 360,
      seconds: 4,
      frames: 96,
    });
    expect(requests.some(({ url }) => url.startsWith("/chica"))).toBe(false);
  });

  test("lee los segmentos disfrazados de imagen y los cifrados", async () => {
    const plain = sampleHls(dir, "v");
    files = Object.fromEntries(
      Object.entries(plain).map(([path, file]) => [
        path,
        isSegment(path) ? Buffer.concat([bmp, file]) : file,
      ]),
    );
    expect(await (await download([enlace("/v.m3u8")])).outcome).toMatchObject({
      status: "completed",
    });
    expect(inspect(saved())).toMatchObject({ height: 180, seconds: 4, frames: 96 });
    await rm(saved());

    const key = Buffer.alloc(16, 7);
    const encrypt = (file: Buffer) => {
      const cipher = createCipheriv("aes-128-cbc", key, Buffer.alloc(16, 1));
      return Buffer.concat([cipher.update(file), cipher.final()]);
    };
    files = Object.fromEntries(
      Object.entries(plain).map(([path, file]) => [path, isSegment(path) ? encrypt(file) : file]),
    );
    const tag = `#EXT-X-KEY:METHOD=AES-128,URI="/clave",IV=0x${"01".repeat(16)}\n#EXTINF`;
    files["/v.m3u8"] = Buffer.from(String(plain["/v.m3u8"]).replace("#EXTINF", tag));
    files["/clave"] = key;
    expect((await (await download([enlace("/v.m3u8")])).outcome).status).toBe("completed");
    expect(inspect(saved())).toMatchObject({ seconds: 4, frames: 96 });
  });

  test("insiste con un segmento que falla, y no envía las cookies a otro sitio", async () => {
    files = sampleHls(dir, "v");
    const other = origin.replace("127.0.0.1", "localhost");
    files["/v.m3u8"] = Buffer.from(String(files["/v.m3u8"]).replace(/^v-/gm, `${other}/v-`));
    server.close();
    const { port } = new URL(origin);
    server.closeAllConnections();
    // En las dos direcciones que puede tener `localhost`.
    server.listen(Number(port));
    let failures = 0;
    intercept = ({ url }, response) => {
      if (url !== "/v-2.ts" || failures++ >= 2) return false;
      if (failures === 1) response.writeHead(503).end();
      else response.setHeader("content-length", 9999).write("a", () => response.destroy());
      return true;
    };
    const { outcome } = await download([enlace("/v.m3u8", { headers: { cookie: "c=1" } })]);

    expect((await outcome).status).toBe("completed");
    expect(inspect(saved())).toMatchObject({ frames: 96 });
    const withCookie = requests.filter(({ headers }) => headers.cookie).map(({ url }) => url);
    expect(new Set(withCookie)).toEqual(new Set(["/v.m3u8"]));
  });

  test.each([
    [
      "no está",
      (_url: string, response: Parameters<RequestListener>[1]) => response.writeHead(404),
    ],
    [
      "es una página",
      (_url: string, response: Parameters<RequestListener>[1]) => {
        response.write("<html>".padEnd(5000));
        return response;
      },
    ],
  ])(
    "si un segmento %s no queda como exitosa: pasa al siguiente Servidor",
    async (_case, answer) => {
      files = {
        ...sampleHls(dir, "roto", { size: "640x360" }),
        ...sampleHls(dir, "sano"),
      };
      intercept = ({ url = "" }, response) => {
        if (url !== "/roto-2.ts") return false;
        answer(url, response).end();
        return true;
      };
      const roto = await download([enlace("/roto.m3u8")]);
      expect(await roto.outcome).toMatchObject({
        status: "failed",
        fallo: { reason: "no-link", saved: null },
      });
      expect(await onDisk()).toEqual(["07.part"]);

      const { outcome } = await download([enlace("/roto.m3u8"), enlace("/sano.m3u8")]);
      expect(await outcome).toMatchObject({
        status: "completed",
        desde: { videoServer: "Servidor 2" },
      });
      expect(inspect(saved())).toMatchObject({ height: 180, frames: 96 });
    },
  );

  test.each([
    ["un segmento", "/v-2.ts"],
    ["la lista", "/v.m3u8"],
  ])("si %s no deja de llegar, lo corta en vez de llenar la memoria", async (_case, endless) => {
    files = sampleHls(dir, "v");
    const chunk = Buffer.alloc(4 * 1024 ** 2, 0x47);
    let sent = 0;
    intercept = ({ url }, response) => {
      if (url !== endless) return false;
      const send = () => {
        if (response.destroyed) return;
        sent += chunk.length;
        response.write(chunk, () => setImmediate(send));
      };
      send();
      return true;
    };
    const { outcome } = await download([enlace("/v.m3u8")]);
    const ended = await Promise.race([outcome, new Promise((done) => setTimeout(done, 3000))]);
    server.closeAllConnections();
    expect(ended).toMatchObject({ status: "failed", fallo: { reason: "no-link" } });
    // Sin insistir: volver a pedirlo daría lo mismo.
    expect(requests.filter(({ url }) => url === endless).length).toBeLessThanOrEqual(2);
    expect(sent).toBeLessThan(400 * 1024 ** 2);
  });

  test("de un archivo enorme solo lee el trozo que dice la lista", async () => {
    const plain = sampleHls(dir, "v");
    const segments = Object.keys(plain).filter(isSegment);
    const parts = segments.map((path) => plain[path] ?? Buffer.of());
    let at = 0;
    const ranges = parts.map(({ length }) => {
      at += length;
      return `${length}@${at - length}`;
    });
    let index = 0;
    files["/v.m3u8"] = Buffer.from(
      String(plain["/v.m3u8"]).replace(
        /^v-\d+\.ts$/gm,
        () => `#EXT-X-BYTERANGE:${ranges[index++]}\ntodo.ts`,
      ),
    );
    // No hace caso al rango, y detrás del video trae mucho más.
    intercept = ({ url }, response) => {
      if (url !== "/todo.ts") return false;
      response.write(Buffer.concat(parts));
      const more = setInterval(() => response.write(Buffer.alloc(1024 ** 2)), 1);
      response.on("close", () => clearInterval(more));
      return true;
    };
    const { outcome } = await download([enlace("/v.m3u8")]);
    expect(await outcome).toMatchObject({ status: "completed" });
    expect(inspect(saved())).toMatchObject({ frames: 96 });
  });

  test("no se mezcla con el MP4 de otro Servidor que quedó a medias, aunque pesara más", async () => {
    files = sampleHls(dir, "v");
    const mp4 = Buffer.alloc(3 * 1024 ** 2, 7);
    mp4.write("\0\0\0\x18ftypisom", 0, "latin1");
    files["/v.mp4"] = mp4;
    let isGone = false;
    intercept = ({ url, headers }, response) => {
      if (url !== "/v.mp4") return false;
      if (isGone) response.writeHead(404).end();
      else if (headers.range) return false;
      else {
        response.setHeader("accept-ranges", "bytes").setHeader("content-length", mp4.length);
        response.write(mp4.subarray(0, 2 * 1024 ** 2), () =>
          setTimeout(() => response.destroy(), 50),
        );
      }
      return true;
    };
    const enlaces = [enlace("/v.mp4", { kind: "file" }), enlace("/v.m3u8")];
    // El MP4 se corta solo si es el único que hay.
    expect(await (await download(enlaces.slice(0, 1))).outcome).toMatchObject({
      status: "failed",
      fallo: { reason: "network", saved: { totalBytes: mp4.length } },
    });
    isGone = true;
    const { outcome } = await download(enlaces);

    expect(await outcome).toMatchObject({
      status: "completed",
      desde: { videoServer: "Servidor 2" },
    });
    expect(inspect(saved())).toMatchObject({ height: 180, seconds: 4, frames: 96 });
    expect(await onDisk()).toEqual(["07.mp4"]);
  });

  /** El video y el audio en listas aparte, sin TS, como VOE. */
  const separate = () => ({
    ...sampleHls(dir, "video", { streams: "video", fmp4: true, seconds: 12 }),
    ...sampleHls(dir, "audio", { streams: "audio", fmp4: true, seconds: 12 }),
    "/maestra.m3u8": Buffer.from(`#EXTM3U
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="Japonés",DEFAULT=YES,URI="audio.m3u8"
#EXT-X-STREAM-INF:BANDWIDTH=9,RESOLUTION=320x180,AUDIO="a"
video.m3u8
`),
  });

  /** Un segmento entero, pero sin muestras: ffmpeg no se queja. */
  const empty = Buffer.from("000000086d646174", "hex");
  test.each([
    ["se queda sin audio antes del final", [5, 6, 7, 8, 9, 10, 11, 12]],
    // El que sigue estira lo que dura la pista: su total parece bueno.
    ["tiene un hueco en el audio", [4, 5, 6, 7]],
  ])("si %s no queda completo, aunque el video esté entero", async (_case, missing) => {
    files = separate();
    for (const number of missing) files[`/audio-${number}.m4s`] = empty;
    const { outcome } = await download([enlace("/maestra.m3u8")]);
    expect(await outcome).toMatchObject({ status: "failed", fallo: { reason: "network" } });
    expect(await onDisk()).toEqual(["07.part"]);
  });

  describe("con un Servidor que da el audio a medias", () => {
    const names = ["Mp4upload", "VOE", "Streamwish"];
    const master = (audio: string, size: string) =>
      Buffer.from(`#EXTM3U
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="Japonés",DEFAULT=YES,URI="${audio}.m3u8"
#EXT-X-STREAM-INF:BANDWIDTH=9,RESOLUTION=${size},AUDIO="a"
video.m3u8
`);
    const audioOf = (name: string) =>
      sampleHls(dir, name, { streams: "audio", fmp4: true, seconds: 12 });
    beforeEach(() => {
      files = {
        ...separate(),
        ...audioOf("roto"),
        "/uno.m3u8": master("roto", "1280x720"),
        "/peor.m3u8": master("audio", "640x360"),
        "/igual.m3u8": master("audio", "1280x720"),
      };
      for (const number of [4, 5, 6, 7]) files[`/roto-${number}.m4s`] = empty;
    });
    const enlaces = () => ["/uno.m3u8", "/peor.m3u8", "/igual.m3u8"].map((path) => enlace(path));

    test("si siempre lo da así, a la segunda se pasa al mejor de los demás en el mismo intento", async () => {
      const { outcome, retry } = await download(enlaces(), { names });
      expect(await outcome).toMatchObject({ status: "failed", fallo: { reason: "network" } });
      expect(await retry()).toMatchObject({
        status: "completed",
        desde: { videoServer: "Streamwish" },
      });
      expect(timesAsked("/roto-9.m4s")).toBe(2);
      expect(timesAsked("/audio-9.m4s")).toBe(1);
    });

    test("no se vuelve a él aunque los demás fallen por ahora", async () => {
      const { outcome, retry } = await download(enlaces(), { names });
      await outcome;
      let isBusy = true;
      intercept = ({ url }, response) => {
        if (!isBusy || url !== "/igual.m3u8") return false;
        response.writeHead(503).end();
        return true;
      };
      expect(await retry()).toMatchObject({ status: "failed", fallo: { reason: "network" } });
      isBusy = false;
      expect(await retry()).toMatchObject({
        status: "completed",
        desde: { videoServer: "Streamwish" },
      });
      expect(timesAsked("/roto-9.m4s")).toBe(2);
    });

    test("si fue solo una vez, termina con él", async () => {
      const { outcome, retry } = await download(enlaces(), { names });
      expect(await outcome).toMatchObject({ status: "failed" });
      Object.assign(files, audioOf("roto-bien"));
      for (const number of [4, 5, 6, 7]) {
        files[`/roto-${number}.m4s`] = files[`/roto-bien-${number}.m4s`] ?? empty;
      }
      expect(await retry()).toMatchObject({
        status: "completed",
        desde: { videoServer: "Mp4upload" },
      });
    });
  });

  test.each([
    ["fMP4", () => separate(), "/maestra.m3u8", "/audio-9.m4s"],
    ["TS", () => sampleHls(dir, "v", { seconds: 12 }), "/v.m3u8", "/v-9.ts"],
  ])(
    "un segmento %s cortado se vuelve a pedir, aunque el Servidor lo dé por bueno",
    async (_case, sample, path, segment) => {
      files = sample();
      const whole = files[segment] ?? Buffer.of();
      intercept = ({ url }, response) => {
        if (url !== segment || timesAsked(segment) > 1) return false;
        response.end(whole.subarray(0, whole.length / 2 - 1));
        return true;
      };
      const { outcome } = await download([enlace(path)]);
      expect(await outcome).toMatchObject({ status: "completed" });
      expect(timesAsked(segment)).toBe(2);
      expect(inspect(saved())).toMatchObject({ seconds: 12, frames: 288 });
    },
  );

  test("una página en lugar de un segmento se vuelve a pedir, y si insiste el enlace no sirve", async () => {
    files = sampleHls(dir, "v", { seconds: 12 });
    let pages = 1;
    intercept = ({ url }, response) => {
      if (url !== "/v-9.ts" || pages-- <= 0) return false;
      response.end("<html>Un momento</html>".repeat(20));
      return true;
    };
    expect(await (await download([enlace("/v.m3u8")])).outcome).toMatchObject({
      status: "completed",
    });
    pages = Number.POSITIVE_INFINITY;
    expect(await (await download([enlace("/v.m3u8")])).outcome).toMatchObject({
      status: "completed",
      desde: null,
    });
    await rm(saved());
    expect(await (await download([enlace("/v.m3u8")])).outcome).toMatchObject({
      status: "failed",
      fallo: { reason: "no-link" },
    });
  });

  test("un segmento que el Servidor siempre da con algo detrás vale", async () => {
    files = sampleHls(dir, "v", { seconds: 12 });
    files["/v-9.ts"] = Buffer.concat([files["/v-9.ts"] ?? Buffer.of(), Buffer.alloc(50)]);
    const { outcome } = await download([enlace("/v.m3u8")]);
    expect(await outcome).toMatchObject({ status: "completed" });
    expect(inspect(saved())).toMatchObject({ frames: 288 });
  });

  test("un MP4 cortado de un Servidor que no dice cuánto pesa no queda completo", async () => {
    const mp4 = sampleMp4(dir, "640x360");
    let isCut = true;
    intercept = ({ url }, response) => {
      if (url !== "/v.mp4") return false;
      response.write(mp4.subarray(0, 1000));
      response.end(isCut ? undefined : mp4.subarray(1000));
      return true;
    };
    const file = enlace("/v.mp4", { kind: "file" });
    expect(await (await download([file])).outcome).toMatchObject({
      status: "failed",
      fallo: { reason: "network" },
    });
    isCut = false;
    expect(await (await download([file])).outcome).toMatchObject({ status: "completed" });
  });

  test("si dura menos de lo que anuncia la lista, tampoco", async () => {
    files = sampleHls(dir, "v");
    files["/v.m3u8"] = Buffer.from(
      String(files["/v.m3u8"]).replace(/#EXTINF:1\.0+/, "#EXTINF:60.0"),
    );
    const { outcome } = await download([enlace("/v.m3u8")]);
    expect(await outcome).toMatchObject({
      status: "failed",
      fallo: { reason: "network", saved: null },
    });
  });

  /** Medir un video pide sus primeros segundos: los últimos segmentos son solo de la bajada. */
  const long = { seconds: 12 };
  /** Cuántas veces se pidió. */
  const timesAsked = (path: string) => requests.filter(({ url }) => url === path).length;

  describe("con varias conexiones", () => {
    /** Los segmentos que se están entregando, y los que más llegó a haber a la vez. */
    let open: Set<string>;
    let most: number;
    /** Tarda en entregar cada segmento, y falla como diga el test con los que hay abiertos. */
    function slowDown(refuse: (open: number, url: string) => number | null = () => null) {
      open = new Set();
      most = 0;
      intercept = ({ url = "" }, response) => {
        if (!isSegment(url)) return false;
        open.add(url);
        most = Math.max(most, open.size);
        response.on("close", () => open.delete(url));
        const status = refuse(open.size, url);
        if (status !== null) response.writeHead(status).end();
        else setTimeout(() => response.end(files[url]), 60);
        return true;
      };
    }
    const whole = { seconds: 12, frames: 288 };

    test("pide hasta 4 segmentos a la vez, y quedan en su orden", async () => {
      files = sampleHls(dir, "v", long);
      slowDown();
      const { outcome } = await download([enlace("/v.m3u8")]);
      expect(await outcome).toMatchObject({ status: "completed" });
      expect(most).toBe(4);
      // Medir el video pide aparte los primeros.
      for (const number of [8, 9, 10, 11]) expect(timesAsked(`/v-${number}.ts`)).toBe(1);
      expect(inspect(saved())).toMatchObject(whole);
    });

    test("el video y el audio en listas aparte se reparten las 4", async () => {
      files = separate();
      slowDown();
      const { outcome } = await download([enlace("/maestra.m3u8")]);
      expect(await outcome).toMatchObject({ status: "completed" });
      expect(most).toBe(4);
      expect(inspect(saved())).toMatchObject({ ...whole, streams: ["h264", "aac"] });
    });

    test.each([429, 503, 403])(
      "si el Servidor responde %i a más de dos, sigue con menos en el mismo intento",
      async (status) => {
        files = sampleHls(dir, "v", { seconds: 24 });
        let refused = 0;
        slowDown((count) => {
          if (count <= 2) return null;
          refused++;
          return status;
        });
        const { outcome } = await download([enlace("/v.m3u8")]);
        expect(await outcome).toMatchObject({
          status: "completed",
          desde: { videoServer: "Servidor 1" },
        });
        expect(refused).toBeGreaterThan(0);
        expect(refused).toBeLessThanOrEqual(4);
        expect(inspect(saved())).toMatchObject({ seconds: 24, frames: 576 });
      },
    );

    test("mientras espera por un segmento no adelanta los demás sin fin", async () => {
      files = sampleHls(dir, "v", { seconds: 30 });
      slowDown();
      const slow = intercept;
      const held = Promise.withResolvers<void>();
      intercept = (request, response) => {
        if (request.url !== "/v-12.ts") return slow(request, response);
        held.promise.then(() => response.end(files["/v-12.ts"]));
        return true;
      };
      const { outcome } = await download([enlace("/v.m3u8")], { stallMs: 10_000 });
      await vi.waitFor(() => expect(timesAsked("/v-20.ts")).toBe(1), 10_000);
      await new Promise((done) => setTimeout(done, 500));
      expect(timesAsked("/v-21.ts")).toBe(0);
      held.resolve();
      expect(await outcome).toMatchObject({ status: "completed" });
      expect(inspect(saved())).toMatchObject({ seconds: 30, frames: 720 });
    });

    test("un segmento enorme no se adelanta, y se baja cuando toca", async () => {
      files = sampleHls(dir, "v", long);
      // Paquetes TS de relleno: ffmpeg no les hace caso.
      const filler = Buffer.alloc(188, 0xff);
      filler.set([0x47, 0x1f, 0xff, 0x10]);
      const huge = Buffer.concat([
        files["/v-9.ts"] ?? Buffer.of(),
        Buffer.alloc(188 * 100_000, filler),
      ]);
      files["/v-9.ts"] = huge;
      const { outcome } = await download([enlace("/v.m3u8")]);
      expect(await outcome).toMatchObject({ status: "completed" });
      expect(timesAsked("/v-9.ts")).toBe(2);
      expect(inspect(saved())).toMatchObject(whole);
    });
  });

  test("sin internet a la mitad espera a que vuelva, y sigue donde iba", async () => {
    files = sampleHls(dir, "v", long);
    let isOnline = true;
    // Se piden varios a la vez, y pueden llegar en otro orden: el 8 tiene que estar entregado antes del corte.
    const delivered = Promise.withResolvers<void>();
    intercept = ({ url, socket }, response) => {
      if (url === "/v-8.ts") response.once("finish", delivered.resolve);
      if (url === "/v-9.ts" && timesAsked("/v-9.ts") === 1) {
        delivered.promise.then(() => {
          isOnline = false;
          socket.destroy();
        });
        return true;
      }
      if (isOnline) return false;
      socket.destroy();
      return true;
    };
    // Lo que se le espera al Servidor no cuenta mientras no hay internet.
    const { outcome, stages, pauses } = await download([enlace("/v.m3u8")], {
      isOnline: () => isOnline,
      patienceMs: 300,
    });
    await vi.waitFor(() => expect(pauses).toEqual([{ name: "no-internet" }]), 5000);
    const before = stages.length;
    await new Promise((done) => setTimeout(done, 1200));
    // ffmpeg sigue diciendo cuánto lleva, y taparía el aviso.
    expect(stages).toHaveLength(before);
    isOnline = true;

    expect(await outcome).toMatchObject({ status: "completed" });
    expect(stages[before]).toMatchObject({ name: "downloading" });
    expect(timesAsked("/v-8.ts")).toBe(1);
    expect(inspect(saved())).toMatchObject({ seconds: 12, frames: 288 });
  });

  test("con internet, insiste mientras el Servidor no entrega un segmento", async () => {
    files = sampleHls(dir, "v", long);
    intercept = ({ url }, response) => {
      if (url !== "/v-9.ts" || timesAsked("/v-9.ts") > 6) return false;
      response.writeHead(503).end();
      return true;
    };
    const { outcome, pauses } = await download([enlace("/v.m3u8")], { patienceMs: 20_000 });
    expect(await outcome).toMatchObject({ status: "completed" });
    expect(pauses).toEqual([]);
    expect(timesAsked("/v-8.ts")).toBe(1);
    expect(inspect(saved())).toMatchObject({ frames: 288 });
  });

  test("lo que un segmento espera su turno no se le cuenta al Servidor", async () => {
    files = sampleHls(dir, "v", long);
    const isBusy = new Set(["/v-3.ts", "/v-4.ts", "/v-5.ts", "/v-9.ts"]);
    let open = 0;
    let most = 0;
    intercept = ({ url = "" }, response) => {
      if (!isSegment(url) || timesAsked("/v-3.ts") === 0) return false;
      most = Math.max(most, ++open);
      // Tres que fallan a la vez dejan una sola conexión, y las demás hacen cola.
      const isRefused = isBusy.delete(url);
      const waitMs = isRefused && url !== "/v-9.ts" ? 20 : 150;
      setTimeout(() => {
        open--;
        if (isRefused) response.writeHead(503).end();
        else response.end(files[url]);
      }, waitMs);
      return true;
    };
    const { outcome } = await download([enlace("/v.m3u8")], { patienceMs: 400 });
    expect(await outcome).toMatchObject({ status: "completed" });
    expect(most).toBeGreaterThan(1);
    expect(timesAsked("/v-9.ts")).toBe(2);
    expect(inspect(saved())).toMatchObject({ frames: 288 });
  });

  test("un enlace que caduca durante la pausa se pide otra vez: su Servidor no tiene la culpa", async () => {
    files = sampleHls(dir, "v", long);
    intercept = ({ url }, response) => {
      if (url !== "/v-9.ts") return false;
      response.writeHead(timesAsked("/v-9.ts") === 1 ? 503 : 403).end();
      return true;
    };
    const { outcome } = await download([enlace("/v.m3u8")]);
    expect(await outcome).toMatchObject({ status: "failed", fallo: { reason: "network" } });
    expect(timesAsked("/v-9.ts")).toBe(2);
  });

  test("al detenerla durante la pausa no queda nada esperando", async () => {
    files = sampleHls(dir, "v", long);
    let isOnline = true;
    let checks = 0;
    intercept = ({ url, socket }) => {
      if (url !== "/v-9.ts") return false;
      isOnline = false;
      socket.destroy();
      return true;
    };
    const { outcome, controller, pauses } = await download([enlace("/v.m3u8")], {
      isOnline: () => {
        checks++;
        return isOnline;
      },
    });
    await vi.waitFor(() => expect(pauses).toHaveLength(1), 5000);
    controller.abort();
    expect(await outcome).toEqual({ status: "cancelled" });
    // Si ffmpeg siguiera vivo, en Windows no dejaría borrarlo.
    await rm(join(folder, "Karin", "07.part"));
    await new Promise((done) => setTimeout(done, 50));
    const after = checks;
    await new Promise((done) => setTimeout(done, 100));
    expect(checks).toBe(after);
  });

  test("si la conexión se corta a la mitad lo dice, y no deja nada como exitosa", async () => {
    files = sampleHls(dir, "v");
    intercept = ({ url }) => url === "/v-2.ts";
    const { outcome } = await download([enlace("/v.m3u8")], { stallMs: 50, patienceMs: 300 });
    expect(await outcome).toMatchObject({
      status: "failed",
      // Una lista HLS siempre empieza de cero.
      fallo: { reason: "network", saved: null },
    });
    expect(await onDisk()).toEqual(["07.part"]);
  });

  test("una lista con los segmentos muertos no escribe nada en el disco", async () => {
    files = { "/v.m3u8": sampleHls(dir, "v")["/v.m3u8"] ?? Buffer.of() };
    const { outcome } = await download([enlace("/v.m3u8"), enlace("/no-existe.m3u8")]);
    expect(await outcome).toMatchObject({
      status: "failed",
      fallo: { reason: "no-link", saved: null },
    });
    expect(await readdir(folder)).toEqual([]);
  });

  test("al cancelarla se detiene y suelta el archivo", async () => {
    files = sampleHls(dir, "v");
    const { promise: isWaiting, resolve } = Promise.withResolvers<void>();
    intercept = ({ url }) => {
      if (url === "/v-2.ts") resolve();
      return url === "/v-2.ts";
    };
    const { outcome, controller } = await download([enlace("/v.m3u8")], { stallMs: 60_000 });
    await isWaiting;
    controller.abort();
    expect(await outcome).toEqual({ status: "cancelled" });

    // Empieza de nuevo, sobre el mismo archivo.
    intercept = () => false;
    expect((await (await download([enlace("/v.m3u8")])).outcome).status).toBe("completed");
    expect(await onDisk()).toEqual(["07.mp4"]);
    expect(inspect(saved())).toMatchObject({ frames: 96 });
  });
});

describe("las medidas de un video", withPrograms, () => {
  const measure = (one: EnlaceDirecto, timeoutMs = 5000) =>
    createMeasure({ fetch, ffprobe, retryMs: 10 })(one, {
      signal: new AbortController().signal,
      timeoutMs,
    });

  test("salen del propio video, con las cabeceras del reproductor", async () => {
    files = { ...sampleHls(dir, "v"), "/v.mp4": sampleMp4(dir, "640x360") };
    const headers = { referer: "https://uno.example/" };
    expect(await measure(enlace("/v.mp4", { kind: "file", headers }))).toEqual({
      resolution: { width: 640, height: 360 },
      durationSeconds: 1,
    });
    expect(await measure(enlace("/v.m3u8", { headers }))).toEqual({
      resolution: { width: 320, height: 180 },
      durationSeconds: expect.closeTo(4, 0),
    });
    expect(requests.every((one) => one.headers.referer === headers.referer)).toBe(true);
  });

  test("no se saben si lo que entrega el Servidor no es un video", async () => {
    files = { "/v.mp4": Buffer.from("<html></html>") };
    expect(await measure(enlace("/v.mp4", { kind: "file" }))).toBeNull();
    expect(await measure(enlace("/v.m3u8"))).toBeNull();
  });

  test.each<[string, (...args: Parameters<RequestListener>) => unknown]>([
    ["no contesta", () => {}],
    ["está ocupado", (_request, response) => response.writeHead(503).end()],
    ["corta", ({ socket }) => socket.destroy()],
  ])("si el Servidor %s, dice que es por ahora", async (_case, answer) => {
    intercept = (...args) => {
      answer(...args);
      return true;
    };
    for (const kind of ["file", "hls"] as const) {
      await expect(measure(enlace("/v", { kind }), 1000)).rejects.toThrow(TransientEnlaceError);
    }
  });
});
