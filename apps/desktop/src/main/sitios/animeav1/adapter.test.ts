import { expect, test } from "vitest";
import type { OpenPage } from "../adapter.ts";
import { verificationPage } from "../jkanime/testing.ts";
import { testAdapter } from "../testing-adapter.ts";
import { createAnimeav1Adapter } from "./adapter.ts";
import { fixture } from "./testing.ts";

const adapter = createAnimeav1Adapter();
const upTo = (last: number) => Array.from({ length: last }, (_, index) => index + 1);
const covers = "https://cdn.animeav1.com/covers";
const short = fixture("anime-corto.html");

testAdapter(adapter, {
  search: {
    found: {
      html: fixture("busqueda.html"),
      // Son los de la primera página, de 54.
      count: 20,
      first: {
        sitio: "animeav1",
        slug: "one-piece",
        title: "One Piece",
        imageUrl: `${covers}/197.jpg`,
      },
    },
    none: fixture("busqueda-sin-resultados.html"),
    changed: {
      "la página de lo que no existe": fixture("no-encontrada.html"),
      "la de un Anime": short.replace(/<article.*?<\/article>/gs, ""),
      "resultados con otra estructura": fixture("busqueda.html").replaceAll("/media/", "/otra/"),
      "resultados que solo están en sus datos": fixture("busqueda.html").replace(
        /<article.*?<\/article>/gs,
        "",
      ),
      "una página vacía": "",
    },
  },
  // Los lee #44.
  ultimosAgregados: null,
  anime: {
    short: {
      slug: "sousou-no-frieren",
      page: { status: 200, html: short },
      expected: { title: "Sousou no Frieren", imageUrl: `${covers}/159.jpg` },
      numbers: upTo(28),
    },
    long: {
      slug: "one-piece",
      page: { status: 200, html: fixture("anime-largo.html") },
      expected: { title: "One Piece", imageUrl: `${covers}/197.jpg` },
      numbers: upTo(1180),
    },
    special: {
      slug: "sword-art-online-ii",
      page: { status: 200, html: fixture("anime-con-especial.html") },
      expected: { title: "Sword Art Online II" },
      numbers: [...upTo(14), 14.5, ...upTo(24).slice(14)],
    },
    changed: {
      "sin sus datos": short.replace(/<script>.*<\/script>/s, ""),
      "con los de otra página": fixture("busqueda-sin-resultados.html"),
      "sin título": short.replace('title:"Sousou no Frieren",aka', 'title:"",aka'),
      "sin la lista de Episodios": short.replace("episodes:[", "episodios:["),
      "con un número de Episodio que no lo es": short.replace("number:28}", 'number:"28"}'),
      "con los datos cortados": short.replace("episodes:[", "episodes:[["),
      "con código en los datos": short.replace("waitDays:7", "waitDays:alert(1)"),
    },
  },
  // Los lee #48.
  servidores: null,
  missing: { status: 404, html: fixture("no-encontrada.html") },
  verification: verificationPage,
});

test.each([
  ["one piece", "/catalogo?search=one+piece"],
  ["  Fate/stay night & más ", "/catalogo?search=Fate%2Fstay+night+%26+m%C3%A1s"],
  ["../media/one-piece#1", "/catalogo?search=..%2Fmedia%2Fone-piece%231"],
])("busca %j en el catálogo", (text, path) => {
  expect(adapter.search(text)?.path).toBe(path);
});

const readAnime = (html: string) => {
  const page: OpenPage = { status: 200, html, post: () => Promise.reject(new Error("Sin uso")) };
  return adapter.anime("sousou-no-frieren", { known: null, onProgress: () => {} }).read(page);
};

test("conserva los párrafos de la descripción", async () => {
  const leido = await readAnime(short);

  expect(leido?.description).toMatch(
    /^Durante su búsqueda.*ellos\.\n\nSin embargo, .*mil años\.$/s,
  );
});

test("un Anime sin descripción ni Episodios también se lee", async () => {
  const html = short
    .replace(/synopsis:".*?",poster/s, "synopsis:null,poster")
    .replace(/episodes:\[.*?\]/s, "episodes:[]");

  expect(await readAnime(html)).toMatchObject({
    description: null,
    episodios: [],
    listed: { count: 0, last: null },
  });
});

test("con los Episodios que ya se conocen, solo trae los que van después", async () => {
  const lectura = adapter.anime("sousou-no-frieren", {
    known: { count: 26, last: 26 },
    onProgress: () => {},
  });
  const page: OpenPage = { status: 200, html: short, post: () => Promise.reject(new Error()) };

  expect(await lectura.read(page)).toMatchObject({
    episodios: [{ number: 27 }, { number: 28 }],
    listed: { count: 28, last: 28 },
  });
});
