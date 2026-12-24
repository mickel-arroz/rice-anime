import { expect, test } from "vitest";
import { readServidores } from "../jkanime/reader.ts";
import { fixture } from "../jkanime/testing.ts";
import { type EnlaceDirecto, searchEnlaces } from "./enlaces.ts";

const file: EnlaceDirecto = { url: "https://video.example/v.mp4", kind: "file", headers: {} };
const hls: EnlaceDirecto = { url: "https://video.example/v.m3u8", kind: "hls", headers: {} };

/** Busca en los Servidores de un Episodio real. Solo dan enlace los que se diga. */
function setUp(page: string, enlaces: Record<string, EnlaceDirecto> = {}) {
  const tried: string[] = [];
  const positions: string[] = [];
  const servidores = readServidores({ status: 200, html: fixture(page) });
  const search = searchEnlaces(servidores, {
    resolve: async ({ name }) => {
      tried.push(name);
      return enlaces[name] ?? null;
    },
    canUse: ({ kind }) => kind === "file",
    signal: new AbortController().signal,
    onTry: (position, total) => positions.push(`${position} de ${total}`),
  });
  return { search, tried, positions };
}

test("prueba primero Mp4upload, VOE y Streamwish, y después el resto en el orden de la página", async () => {
  const reciente = setUp("episodio-reciente.html");
  expect(await reciente.search.best()).toBeNull();
  expect(reciente.tried.join(", ")).toBe(
    "Mp4upload, VOE, Streamwish, Desu, Magi, Mega, Filemoon, Mixdrop, Streamtape, Doodstream, SaveFiles",
  );
  expect(reciente.positions.at(0)).toBe("1 de 11");
  expect(reciente.positions.at(-1)).toBe("11 de 11");

  // Con otros dominios y con nombres repetidos, que conservan su orden.
  const antiguo = setUp("episodio-antiguo.html");
  await antiguo.search.best();
  expect(antiguo.tried.slice(0, 9).join(", ")).toBe(
    "Mp4upload, VOE, Streamwish, Tengu, Desu, Magi, Desu, Magi, Desuka",
  );
});

test("se queda con el primero que da un enlace que se sepa descargar, y otro pedido sigue desde ahí", async () => {
  const { search, tried } = setUp("episodio-reciente.html", {
    VOE: hls,
    Streamwish: file,
    Mega: file,
  });

  expect(await search.best()).toMatchObject({ servidor: { name: "Streamwish" }, enlace: file });
  expect(tried).toEqual(["Mp4upload", "VOE", "Streamwish"]);
  expect(await search.best()).toMatchObject({ servidor: { name: "Mega" } });
  expect(await search.best()).toBeNull();
  expect(tried).toHaveLength(11);
});
