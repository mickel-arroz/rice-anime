import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { porSitio } from "@rice-anime/shared";
import { describe, expect, test } from "vitest";
import type { DescargaStage } from "../../shared/descargas.ts";
import { DiskError, type PartialFile } from "../file-guard.ts";
import { enJkanime, getActivosDeLaApp } from "../testing.ts";
import { createComprobar } from "./comprobacion.ts";
import { createConexionesPorServidor } from "./conexiones.ts";
import { createDescargar } from "./descargar.ts";
import type { EnlaceDirecto } from "./enlaces.ts";
import type { SitioDeDescargas } from "./episodio-en-sitios.ts";
import {
  badTimecode,
  contentLight,
  contentOf,
  herramientas,
  inspect,
  readAsHardware,
  sampleAv1,
  sampleMp4,
  withPrograms,
} from "./testing.ts";
import {
  dir,
  enlace,
  files,
  finalFile,
  findOwnFicha,
  folder,
  openDisk,
  prepareDescargas,
  serve,
  serveResumable,
} from "./testing-descargas.ts";
import { createFileTransport } from "./transporte.ts";
import { createHlsTransport } from "./transporte-hls.ts";

const { ffmpeg = "" } = herramientas ?? {};
const episodio = {
  ...enJkanime("karin"),
  ...{ title: "Karin", number: 1, startEpisodio: 1, isAgain: false },
};
const saved = () => join(folder, "Karin", "01.mp4");

prepareDescargas();

/** Lo que hace el disco cuando se escribe en un archivo que ya bajó entero. */
type OnFix = () => Promise<void>;

/** Abre la app y hace la Descarga. Cada vez es otra: solo comparten lo que hay en el disco. */
function download(one: EnlaceDirecto, onFix: OnFix = async () => {}) {
  const stages: DescargaStage[] = [];
  const controller = new AbortController();
  const disk = openDisk();
  const watch = (file: PartialFile): PartialFile => ({
    ...file,
    write: async (...args) => {
      if (stages.at(-1)?.name === "verifying") await onFix();
      return file.write(...args);
    },
  });
  const sitio: SitioDeDescargas = {
    readServidores: async () => ({
      status: "read",
      value: [{ name: "Uno", playerUrl: "https://uno.example/", sizeBytes: null, tab: null }],
    }),
    resolve: () => [Promise.resolve(one)],
    passVerification: async () => {},
    isDown: () => false,
    confirmDown: async () => false,
  };
  const descargar = createDescargar({
    ...disk,
    getActivos: getActivosDeLaApp,
    openRoot: async () => {
      const opened = await disk.openRoot();
      if (!opened.ok) return opened;
      const { root } = opened;
      return {
        ok: true,
        root: {
          ...root,
          openPartial: async (...args) => watch(await root.openPartial(...args)),
          findPartial: async (...args) => {
            const left = await root.findPartial(...args);
            return left && { ...left, open: async () => watch(await left.open()) };
          },
        },
      };
    },
    sitios: porSitio(() => sitio),
    measure: async () => ({ resolution: null, durationSeconds: null }),
    hasInternet: async () => true,
    conexionesDe: createConexionesPorServidor(),
    transports: {
      file: createFileTransport({ fetch }),
      hls: createHlsTransport({ fetch, ffmpeg, retryMs: 10 }),
    },
  });
  const outcome = descargar(
    episodio,
    findOwnFicha,
  )({
    maxRetries: 0,
    signal: controller.signal,
    onStage: (stage) => stages.push(stage),
    untilFixed: async () => {},
  });
  return { outcome, controller, disk, stages };
}

/** Sirve ese MP4, y lo deja también en el disco para compararlo. */
async function serveMp4(name: string, options?: Parameters<typeof sampleAv1>[2]) {
  const bytes = sampleAv1(dir, name, options)[`/${name}.mp4`] ?? Buffer.of();
  const original = join(dir, "original.mp4");
  await writeFile(original, bytes);
  const servidor = await serveResumable({ bytes });
  return { bytes, original, servidor, enlace: enlace(servidor.url) };
}

/** Sirve los archivos de una lista HLS, `v.m3u8`. */
async function serveHls(parts: Record<string, Buffer>) {
  const requests: (string | undefined)[] = [];
  const url = await serve(({ url = "" }, response) => {
    requests.push(url);
    response.end(parts[url]);
  });
  return { requests, enlace: enlace(new URL("/v.m3u8", url).href, { kind: "hls" }) };
}

describe("un video AV1 con códigos de tiempo mal escritos", withPrograms, () => {
  test("se guarda sin ellos, y se puede leer por hardware", async () => {
    const { original, enlace } = await serveMp4("v", { metadata: ["bad-timecode"] });
    expect(readAsHardware(original)).toMatchObject({ frames: 0, metadata: 48 });

    expect(await download(enlace).outcome).toMatchObject({ status: "completed", path: saved() });

    expect(readAsHardware(saved())).toEqual({ frames: 48, error: "", metadata: 0 });
    expect(contentOf(saved())).toEqual(contentOf(original));
    expect(inspect(saved())).toEqual(inspect(original));
    expect(await files("Karin")).toEqual(["01.mp4"]);
  });

  test("de una lista HLS, también", async () => {
    const parts = sampleAv1(dir, "v", { metadata: ["bad-timecode"], hls: true });
    const servidor = await serveHls(parts);

    expect(await download(servidor.enlace).outcome).toMatchObject({ status: "completed" });

    expect(readAsHardware(saved())).toEqual({ frames: 48, error: "", metadata: 0 });
    expect(inspect(saved())).toMatchObject({ streams: ["av1", "aac"], seconds: 2, frames: 48 });
  });

  test("conserva los demás metadatos, como los de HDR", async () => {
    const metadata = ["bad-timecode", "content-light"] as const;
    const { enlace } = await serveMp4("v", { metadata: [...metadata] });

    await download(enlace).outcome;

    expect(readAsHardware(saved())).toEqual({ frames: 48, error: "", metadata: 48 });
    const bytes = await finalFile();
    expect(bytes.includes(contentLight)).toBe(true);
    expect(bytes.includes(badTimecode)).toBe(false);
  });

  test("después de arreglarlo, la app lo reconoce como suyo", async () => {
    const { enlace } = await serveMp4("v", { metadata: ["bad-timecode"] });
    const { outcome, disk } = download(enlace);
    const done = await outcome;
    if (done.status !== "completed") throw new Error(done.status);

    const comprobar = createComprobar(disk);
    const esperado = { number: 1, folder: "Karin", name: "01.mp4", sizeBytes: done.sizeBytes };
    expect(await comprobar(episodio, [esperado])).toEqual([{ path: saved(), problem: null }]);
    // Y lo puede reemplazar si se vuelve a descargar.
    const opened = await disk.openRoot();
    expect(opened.ok && (await opened.root.isOwn("Karin", "01.mp4"))).toBe(true);
  });

  test.each([
    ["no cabe en el disco", new DiskError("no-space", "01.part")],
    ["el disco falla", new Error("EIO")],
  ])("si el arreglo falla porque %s, se guarda el original", async (_, problem) => {
    const { bytes, enlace } = await serveMp4("v", { metadata: ["bad-timecode"] });
    const { outcome } = download(enlace, async () => {
      throw problem;
    });

    expect(await outcome).toMatchObject({ status: "completed", sizeBytes: bytes.length });

    expect(await finalFile()).toEqual(bytes);
    expect(await files("Karin")).toEqual(["01.mp4"]);
  });

  describe.each(["mp4", "hls"] as const)("si se corta a mitad del arreglo de un %s", (kind) => {
    const metadata = ["bad-timecode"] as ["bad-timecode"];
    const open = async () => {
      if (kind === "hls") return serveHls(sampleAv1(dir, "v", { metadata, hls: true }));
      const { servidor, enlace } = await serveMp4("v", { metadata });
      return { requests: servidor.ranges, enlace };
    };

    test("porque se mata la app, al reabrirla lo termina sin pedir nada", async () => {
      const { requests, enlace } = await open();
      const reached = Promise.withResolvers<void>();
      const killed = Promise.withResolvers<void>();
      let writes = 0;
      // La app muerta no hace nada más: se queda esperando a esa escritura.
      const dead = download(enlace, async () => {
        if (++writes < 20) return;
        reached.resolve();
        await killed.promise;
      });
      await reached.promise;
      expect(await files("Karin")).toEqual(["01.part"]);
      const asked = requests.length;

      expect(await download(enlace).outcome).toMatchObject({
        status: "completed",
        path: saved(),
        desde: { sitio: "jkanime", slug: "karin", videoServer: "Uno" },
      });

      expect(requests).toHaveLength(asked);
      expect(await files("Karin")).toEqual(["01.mp4"]);
      expect(readAsHardware(saved())).toEqual({ frames: 48, error: "", metadata: 0 });
      dead.controller.abort();
      killed.resolve();
      await dead.outcome;
    });

    test("porque se detiene, no le da su nombre, y después lo termina sin pedir nada", async () => {
      const { requests, enlace } = await open();
      let writes = 0;
      const stopped = download(enlace, async () => {
        if (++writes === 20) stopped.controller.abort();
      });

      expect(await stopped.outcome).toEqual({ status: "cancelled" });
      expect(await files("Karin")).toEqual(["01.part"]);
      const asked = requests.length;

      expect(await download(enlace).outcome).toMatchObject({ status: "completed" });
      expect(requests).toHaveLength(asked);
      expect(readAsHardware(saved())).toEqual({ frames: 48, error: "", metadata: 0 });
    });
  });
});

describe("un video sin ese defecto se guarda como llegó", withPrograms, () => {
  const neverWritten = async () => {
    throw new Error("Se escribió en un video que estaba bien");
  };

  test.each([
    ["AV1", []],
    ["AV1, con códigos de tiempo bien escritos y HDR", ["timecode", "content-light"] as const],
  ])("%s", async (_, metadata) => {
    const { bytes, enlace } = await serveMp4("v", { metadata: [...metadata] });

    expect(await download(enlace, neverWritten).outcome).toMatchObject({ status: "completed" });

    expect(await finalFile()).toEqual(bytes);
    expect(console.error).not.toHaveBeenCalled();
  });

  test("de otro formato", async () => {
    const bytes = sampleMp4(dir, "320x180");
    const servidor = await serveResumable({ bytes });

    expect(await download(enlace(servidor.url), neverWritten).outcome).toMatchObject({
      status: "completed",
    });

    expect(await finalFile()).toEqual(bytes);
    expect(console.error).not.toHaveBeenCalled();
  });
});
