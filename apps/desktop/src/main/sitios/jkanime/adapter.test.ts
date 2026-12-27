import { jkanime } from "@rice-anime/shared";
import { expect, test } from "vitest";
import { partitionOf } from "../adapter.ts";
import { testAdapter } from "../testing-adapter.ts";
import { createJkanimeAdapter } from "./adapter.ts";
import { episodioPageJson, episodiosUpTo, fixture, verificationPage } from "./testing.ts";

const upTo = (last: number) => episodiosUpTo(last).map(({ number }) => number);
const images = "https://cdn.jkdesa.com/assets/images/animes";
const short = {
  slug: "kikansha-no-mahou-wa-tokubetsu-desu-2nd-season",
  page: { status: 200, html: fixture("anime-corto.html") },
  expected: {
    title: "Kikansha no Mahou wa Tokubetsu desu 2nd Season",
    imageUrl: `${images}/image/kikansha-no-mahou-wa-tokubetsu-desu-2nd-season.jpg`,
    description: "Segunda temporada de Kikansha no Mahou wa Tokubetsu desu",
    ...({ tipo: "series", estado: "finished" } as const),
  },
};

testAdapter(createJkanimeAdapter({ pause: async () => {} }), {
  search: {
    found: {
      html: fixture("busqueda.html"),
      count: 22,
      first: {
        sitio: "jkanime",
        slug: "one-piece",
        title: "One Piece",
        imageUrl: `${images}/image/one-piece.jpg`,
        tipo: "series",
      },
    },
    none: fixture("busqueda-sin-resultados.derivada.html"),
    changed: {
      "una página sin la lista de resultados": fixture("no-encontrada.html"),
      "resultados con otra estructura": fixture("busqueda.html").replaceAll("<h5>", "<h6>"),
      "una página vacía": "",
    },
  },
  ultimosAgregados: {
    found: {
      html: fixture("inicio.html"),
      // De las pestañas Animes, Donghuas y Ovas. La de Ovas repite dos de la primera.
      count: 70,
      first: {
        sitio: "jkanime",
        slug: "kikansha-no-mahou-wa-tokubetsu-desu-2nd-season",
        title: "Kikansha no Mahou wa Tokubetsu desu 2nd Season",
        number: 12,
        imageUrl: `${images}/video/image/jkvideo_f4cf5aea12df557d8b8556d63edfc6e1.jpg`,
      },
    },
    special: { html: fixture("inicio-con-especial.derivada.html"), number: 6.5 },
    changed: {
      "otra página": fixture("no-encontrada.html"),
      "una página vacía": "",
      "la lista vacía": fixture("inicio.html").replace(/<div class="card ml-2.*?<\/a>/gs, ""),
      "los títulos en otro sitio": fixture("inicio.html").replaceAll("card-title", "otro"),
      "solo Episodios de otro sitio": fixture("inicio.html").replaceAll(
        "//jkanime.net",
        "//x.example",
      ),
    },
  },
  horario: null,
  anime: {
    short: {
      ...short,
      answer: () => ({ status: 200, html: fixture("episodios-corto-pagina-1.json") }),
      numbers: upTo(12),
    },
    long: {
      slug: "one-piece",
      page: { status: 200, html: fixture("anime-largo.html") },
      answer: (path) => {
        const page = Number(path.split("/").at(-1));
        return { status: 200, html: episodioPageJson(episodiosUpTo(1180), page) };
      },
      expected: { title: "One Piece", tipo: "series", estado: "airing" },
      numbers: upTo(1180),
    },
    special: {
      ...short,
      answer: () => ({ status: 200, html: fixture("episodios-con-especial.derivada.json") }),
      numbers: [1, 2, 3, 4, 5, 6, 6.5, 8, 9, 10, 11, 12],
    },
    changed: {
      "sin el bloque del Anime": fixture("inicio.html"),
      "sin título": fixture("anime-corto.html").replace(/<h3>Kikansha.*?<\/h3>/, ""),
      "sin la lista de Episodios": fixture("anime-corto.html").replaceAll("/ajax/episodes/", "/x/"),
      "sin el token": fixture("anime-corto.html").replace('name="csrf-token"', 'name="otro"'),
    },
  },
  servidores: {
    found: {
      "un Episodio": {
        html: fixture("episodio-reciente.html"),
        // Mediafire y 1Fichier también están en la lista de jkanime, pero sin reproductor.
        names: [
          ...["Desu", "Magi", "Mega", "Streamwish", "VOE", "Filemoon", "Mixdrop", "Mp4upload"],
          ...["Streamtape", "Doodstream", "SaveFiles"],
        ],
      },
    },
    none: "<script>var video = []; var servers = [];</script>",
    dubbedOnly: null,
    changed: {
      "no trae la lista": fixture("anime-corto.html"),
      "la trae con otra forma": '<script>var servers = [{"nombre":"VOE"}];</script>',
      "la trae sin cerrar": "<script>var servers = [</script>",
    },
  },
  missing: { status: 404, html: fixture("no-encontrada.html") },
  verification: verificationPage,
});

test("su sesión es la de siempre: la verificación pasada en una versión anterior sigue valiendo", () => {
  expect(partitionOf(jkanime)).toBe("persist:jkanime");
});

test("no reparte los resultados en páginas: solo hay una", () => {
  expect(createJkanimeAdapter().search("karin", 2)).toBeNull();
});

test("no confunde una búsqueda que solo trae parecidos con la Verificación anti-bots", () => {
  const page = { status: 200, html: fixture("busqueda-aproximada.html") };
  expect(createJkanimeAdapter().isVerificationPage(page)).toBe(false);
});
