import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { type AnimeEnCola, fichaKey } from "@rice-anime/shared";
import { expect, test, vi } from "vitest";
import { enJkanime } from "../testing.ts";
import {
  dir,
  downloading,
  enCola,
  enlace,
  fakeApi,
  finalFile,
  folder,
  MB,
  prepareDescargas,
  randomVideo,
  serve,
  setUp,
} from "./testing-descargas.ts";

/*
 * El Episodio 1 de Karin quedó a medias, y desde entonces le toca desde otra Ficha del mismo Anime. Las dos
 * usan la misma carpeta, así que su archivo a medias es el mismo.
 */

prepareDescargas();

const KB = 1024;
const jk = enJkanime("karin");
const av1 = { sitio: "animeav1", slug: "karin" } as const;
const solo = () => enCola("karin", "Karin", 1);
const emparejado = (): AnimeEnCola => ({ ...solo(), ...av1, fichas: [av1, jk] });

/** Un Servidor de video que se queda parado en las partes que se diga. */
async function serveStalling() {
  const servidor = {
    bytes: randomVideo(3 * MB),
    ranges: [] as string[],
    stalls: (_from: number): boolean => false,
    url: "",
  };
  servidor.url = await serve((request, response) => {
    const { range } = request.headers;
    const found = /^bytes=(\d+)-(\d*)$/.exec(range ?? "");
    const { length } = servidor.bytes;
    const from = Number(found?.[1] ?? 0);
    const end = found?.[2] ? Number(found[2]) + 1 : length;
    servidor.ranges.push(range ?? "todo");
    response.setHeader("accept-ranges", "bytes").setHeader("etag", '"uno"');
    response.setHeader("content-length", end - from);
    if (found) {
      response.setHeader("content-range", `bytes ${from}-${end - 1}/${length}`);
      response.statusCode = 206;
      if (servidor.stalls(from)) return response.flushHeaders();
    }
    return response.end(servidor.bytes.subarray(from, end));
  });
  return servidor;
}

/** Abre la app con esa cola, y la cierra cuando ya bajó esos bytes o, sin ellos, cuando termina. */
async function openUntil(api: ReturnType<typeof fakeApi>, url: string, bytes?: number) {
  const { descargas } = setUp({
    ...{ api, enlaces: { Mp4upload: enlace(url) }, tramoBytes: 64 * KB, saveMs: 5 },
    porSitio: { animeav1: [], jkanime: ["Mp4upload"] },
  });
  descargas.sessionChecked(downloading);
  await vi.waitFor(() => {
    if (bytes === undefined) return expect(api.reports).toMatchObject([{ result: "completed" }]);
    const stage = descargas.getState().current?.stage;
    return expect(stage?.name === "downloading" && stage.receivedBytes >= bytes).toBe(true);
  });
  await descargas.stop();
  descargas.dispose();
}

test("si el video sigue siendo el de jkanime, no se pierde lo que ya bajó", async () => {
  const servidor = await serveStalling();
  servidor.stalls = (from) => from >= 2 * MB;
  const api = fakeApi(solo());
  await openUntil(api, servidor.url, 2 * MB);

  api.cola = [emparejado()];
  servidor.stalls = () => false;
  servidor.ranges = [];
  await openUntil(api, servidor.url);

  // Comprueba el último mega que tenía, y sigue desde ahí.
  const starts = servidor.ranges.map((range) => Number(/^bytes=(\d+)/.exec(range)?.[1] ?? 0));
  expect(Math.min(...starts)).toBe(MB);
  expect(await finalFile()).toEqual(servidor.bytes);
});

test("de una Ficha a la otra y de vuelta, nunca se da por bajado un hueco", async () => {
  const servidor = await serveStalling();
  servidor.stalls = (from) => from >= 2 * MB;
  const api = fakeApi(solo());
  await openUntil(api, servidor.url, 2 * MB);

  // Si lo empezara de cero, se quedaría sin un trozo de los que la otra ya tenía.
  api.cola = [emparejado()];
  servidor.stalls = (from) => from === 512 * KB || from === 2.5 * MB;
  await openUntil(api, servidor.url, 3 * MB - 2 * 64 * KB);

  api.cola = [solo()];
  servidor.stalls = () => false;
  await openUntil(api, servidor.url);
  expect(await finalFile()).toEqual(servidor.bytes);
});

/** Lo que dejó a medias una versión que lo recordaba por su Ficha. */
async function writeOld(of: Record<string, { start: number; end: number }[]>) {
  const parciales = JSON.parse(await readFile(join(dir, "a-medias.json"), "utf8"));
  const [parcial] = Object.values(parciales) as object[];
  const old = Object.entries(of).map(([ficha, tramos]) => [`${ficha}/1`, { ...parcial, tramos }]);
  await writeFile(join(dir, "a-medias.json"), JSON.stringify(Object.fromEntries(old)));
}

test("lo que se recordaba por su Ficha sigue desde donde quedó, le toque a la que le toque", async () => {
  const servidor = await serveStalling();
  servidor.stalls = (from) => from >= 2 * MB;
  const api = fakeApi(solo());
  await openUntil(api, servidor.url, 2 * MB);
  await writeOld({ [fichaKey(jk)]: [{ start: 0, end: 2 * MB }] });

  api.cola = [emparejado()];
  servidor.stalls = () => false;
  servidor.ranges = [];
  await openUntil(api, servidor.url);
  expect(servidor.ranges).not.toContain("todo");
  expect(await finalFile()).toEqual(servidor.bytes);
  expect(JSON.parse(await readFile(join(dir, "a-medias.json"), "utf8"))).toEqual({});
});

test("si lo recordaban dos Fichas no se sabe cuál es verdad: se empieza de cero", async () => {
  const servidor = await serveStalling();
  const carpetas = { [fichaKey(jk)]: "Karin", [fichaKey(av1)]: "Karin" };
  await writeFile(join(dir, "carpetas.json"), JSON.stringify(carpetas));
  await mkdir(join(folder, "Karin"));
  // De lo que dice la de jkanime faltan los primeros 512 KB.
  servidor.stalls = (from) => from === 512 * KB;
  const api = fakeApi(emparejado());
  await openUntil(api, servidor.url, 3 * MB - 64 * KB);
  await writeOld({
    [fichaKey(jk)]: [{ start: 0, end: 2 * MB }],
    [fichaKey(av1)]: [{ start: 0, end: 512 * KB }],
  });

  api.cola = [solo()];
  servidor.stalls = () => false;
  await openUntil(api, servidor.url);
  expect(await finalFile()).toEqual(servidor.bytes);
});
