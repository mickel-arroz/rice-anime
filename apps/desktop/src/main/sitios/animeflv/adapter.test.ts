import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { type AnimeOptions, type OpenPage, PageChangedError } from "../adapter.ts";
import { verificationPage } from "../jkanime/testing.ts";
import { testAdapter } from "../testing-adapter.ts";
import { createAnimeflvAdapter } from "./adapter.ts";
import { animePage, episodioPage, fixture, suelto } from "./testing.ts";

const adapter = createAnimeflvAdapter();
const upTo = (last: number) => Array.from({ length: last }, (_, index) => index + 1);
const images = "https://animeflv.at/wp-content/uploads/2026";
const home = fixture("inicio.html");
const horario = fixture("horario.html");
const search = fixture("busqueda.html");
const directory = fixture("directorio.html");
const short = fixture("anime-corto.html");
const episodio = fixture("episodio.html");
const missing = fixture("no-encontrada.html");

/** Cambia algo de una página, y falla si no estaba. */
function change(html: string, from: string | RegExp, to: string) {
  const changed = html.replace(from, () => to);
  expect(changed).not.toBe(html);
  return changed;
}

testAdapter(adapter, {
  search: {
    found: {
      html: search,
      count: 1,
      nextPage: null,
      first: {
        ...{ sitio: "animeflv", slug: "psyren", title: "Psyren", tipo: "series" },
        imageUrl: `${images}/12/4473.jpg`,
        description:
          "Un día, Ageha encuentra una tarjeta telefónica roja en una cabina pública. Poco después, su compañera de clase...",
      },
    },
    none: fixture("busqueda-sin-resultados.html"),
    changed: {
      "la página de lo que no existe": missing,
      "la de un Anime": short,
      "resultados con otra estructura": search.replaceAll("/anime/", "/otra/"),
      "otro aviso": fixture("busqueda-sin-resultados.html").replace(
        "No se encontraron resultados",
        "Ha ocurrido un error",
      ),
      "una página vacía": "",
    },
  },
  ultimosAgregados: {
    found: {
      html: home,
      count: 20,
      first: {
        sitio: "animeflv",
        slug: "disney-twisted-wonderland-the-animation-episode-of-savanaclaw",
        title: "Disney Twisted-Wonderland The Animation: Episode of Savanaclaw",
        number: 2,
        imageUrl: `${images}/12/4504-260x225.jpg`,
      },
    },
    // Derivado: no se ha visto ninguno.
    special: {
      html: home
        .replace("spirit-circle-7/", "spirit-circle-6.5/")
        .replace("Episodio 7<", "Episodio 6.5<"),
      number: 6.5,
    },
    changed: {
      "la página de lo que no existe": missing,
      "la de un Anime": short,
      "Episodios con otra estructura": home.replaceAll("/ver/", "/otra/"),
      "una página vacía": "",
    },
  },
  horario: {
    found: {
      html: horario,
      count: 11,
      one: {
        slug: "psyren",
        last: { number: 10, publishedAt: "2026-12-28T15:46:44.000Z" },
      },
    },
    changed: {
      "la página de lo que no existe": missing,
      "la de un Anime": short,
      "Animes sin su fecha": horario.replaceAll("datetime=", "otro="),
      "Animes sin su último Episodio": horario.replaceAll("Último capítulo", "Nuevo"),
      "una página vacía": "",
    },
  },
  anime: {
    short: {
      slug: "spirit-circle",
      page: { status: 200, html: short },
      expected: {
        ...{ title: "Spirit Circle", imageUrl: `${images}/12/4503.jpg` },
        ...{ tipo: "series", estado: "airing" },
      },
      numbers: upTo(7),
    },
    long: {
      slug: "dragon-ball-super-beerus",
      page: { status: 200, html: fixture("anime-largo.html") },
      expected: {
        ...{ title: "Dragon Ball Super: Beerus", tipo: "series", estado: "airing" },
        description:
          "Dragon Ball Super: Beerus es una versión mejorada, remasterizada y con animación renovada de los primeros...",
      },
      numbers: upTo(12),
    },
    // Derivado: no se ha visto ninguno.
    special: {
      slug: "spirit-circle",
      page: { status: 200, html: animePage([...upTo(7), 6.5]) },
      expected: { title: "Spirit Circle" },
      numbers: [...upTo(6), 6.5, 7],
    },
    changed: {
      vacía: "",
      "sin título": short.replace('<h1 class="Title">Spirit Circle</h1>', ""),
      "sin sus datos": short.replace(/<script.*<\/script>/s, ""),
      "sin la lista de Episodios": short.replace("var episodes", "var capitulos"),
      "con un número de Episodio que no lo es": short.replace("[[7,", '[["7",'),
      "con los datos cortados": short.replace(/(var episodes = .{80}).*/, "$1"),
      "con código en los datos": short.replace("[[7,", "[[alert(1),"),
      "que es la de un Episodio": episodio,
    },
  },
  servidores: {
    episodio: suelto,
    found: { "un Episodio": { html: episodio, names: ["VOE", "MP4Upload"] } },
    none: episodioPage({}),
    // Las muestras no separan los idiomas.
    dubbedOnly: null,
    changed: {
      "no trae sus datos": episodio.replace(/<script.*<\/script>/s, ""),
      "es la de un Anime": short,
      "trae los Servidores con otra forma": episodio.replaceAll('"title":', '"name":'),
      "los trae sin la URL de su reproductor": episodio.replaceAll('"code":"https:', '"code":"'),
    },
  },
  missing: { status: 404, html: missing },
  verification: verificationPage,
});

const open = (html: string): OpenPage => ({
  status: 200,
  html,
  post: () => Promise.reject(new Error("Sin uso")),
});
const readSearch = async (html: string, page = 1) => adapter.search("x", page)?.read(open(html));
const readInicio = async (html: string) => adapter.inicio().read(open(html));
const readAnime = async (html: string, options: Partial<AnimeOptions> = {}) =>
  adapter
    .anime("spirit-circle", { known: null, horario: null, onProgress: () => {}, ...options })
    .read(open(html));

test.each([
  ["one piece", "/browse/?q=one+piece"],
  ["  Fate/stay night & más ", "/browse/?q=Fate%2Fstay+night+%26+m%C3%A1s"],
  ["../anime/psyren#1", "/browse/?q=..%2Fanime%2Fpsyren%231"],
])("busca %j en el directorio", (text, path) => {
  expect(adapter.search(text, 1)?.path).toBe(path);
  expect(adapter.search(text, 3)?.path).toBe(`${path}&page=3`);
});

test("una búsqueda con más páginas dice cuál es la siguiente, y la última, que no hay", async () => {
  const first = await readSearch(directory);

  expect(first?.animes).toHaveLength(24);
  expect(first?.nextPage).toBe(2);
  expect((await readSearch(directory, 3))?.nextPage).toBeNull();
});

test("un enlace de otra web, o de otra parte de AnimeFLV, no es otra página de la búsqueda", async () => {
  for (const other of ["https://otra.com/browse/", "https://animeflv.at/horario/"]) {
    const html = directory.replaceAll("https://animeflv.at/browse/", other);
    expect((await readSearch(html))?.nextPage).toBeNull();
  }
});

test("lee el tipo de cada Anime por cómo lo marca", async () => {
  const animes = (await readSearch(directory))?.animes;
  expect(animes?.find(({ slug }) => slug === "grotesqqque")?.tipo).toBe("movie");

  for (const [name, tipo] of [
    ["ova", "ova"],
    ["special", "special"],
    ["musical", null],
  ]) {
    const html = search.replaceAll("Type tv", `Type ${name}`);
    expect((await readSearch(html))?.animes[0]?.tipo).toBe(tipo);
  }
});

test("un resultado sin descripción o con una imagen de otra web se lee sin ella", async () => {
  const html = change(search, /<p>Un día.*?<\/p>/s, "").replaceAll(images, "https://otra.com");
  const anime = (await readSearch(html))?.animes[0];

  expect(anime).toMatchObject({ slug: "psyren", imageUrl: null });
  expect(anime).not.toHaveProperty("description");
});

test("en los Últimos agregados, el número que lleva el nombre de un Anime no es el del Episodio", async () => {
  const { ultimos } = await readInicio(home);

  expect(ultimos).toContainEqual(
    expect.objectContaining({ slug: "tantei-wa-mou-shindeiru-season-2", number: 13 }),
  );
});

test("de los Últimos agregados deja fuera el que no se entiende, y no repite ninguno", async () => {
  const other = change(home, "spirit-circle-7/", "spirit-circle-8/");
  expect((await readInicio(other)).ultimos).toHaveLength(19);

  const repeated = home
    .replace("spirit-circle-7/", "psyren-10/")
    .replace("Episodio 7<", "Episodio 10<");
  expect((await readInicio(repeated)).ultimos).toHaveLength(19);
});

test("de los Animes recién añadidos solo son Altas los que estrena, y no las temporadas antiguas", async () => {
  const { nuevos } = await readInicio(home);

  expect(nuevos.map(({ slug }) => slug)).toEqual([
    "majutsu-wo-kiwamete-tabi-ni-deta-tensei-elf-moteamashita-jumyou-de-ikeru-densetsu-to-naru",
    "disney-twisted-wonderland-the-animation-episode-of-savanaclaw",
    "spirit-circle",
    "keroro-gunsou",
  ]);
  expect(nuevos[2]).toEqual({
    ...{ sitio: "animeflv", slug: "spirit-circle", title: "Spirit Circle", tipo: "series" },
    imageUrl: `${images}/12/4503.jpg`,
  });
});

test("también lo es el que publica su Episodio 1, y que no haya ninguno no es un fallo", async () => {
  const sinMarcas = home.replaceAll('class="Estreno"', "");
  expect((await readInicio(sinMarcas)).nuevos).toEqual([]);

  const html = sinMarcas
    .replace("spirit-circle-7/", "spirit-circle-1/")
    .replace("Episodio 7<", "Episodio 1<");
  expect((await readInicio(html)).nuevos).toMatchObject([{ slug: "spirit-circle" }]);
  expect(logged).not.toHaveBeenCalled();
});

test("si la dirección lleva a otro Anime, o a otro Episodio, es que no lo tiene", async () => {
  expect(await readAnime(fixture("anime-largo.html"))).toBeNull();
  for (const otro of [
    { ...suelto, number: 1 },
    { ...suelto, slug: "gensou" },
  ]) {
    expect(await adapter.servidores(otro).read(open(episodio))).toEqual([]);
  }
});

test("un Anime sin ningún Episodio también se lee", async () => {
  const slug =
    "majutsu-wo-kiwamete-tabi-ni-deta-tensei-elf-moteamashita-jumyou-de-ikeru-densetsu-to-naru";
  const leido = await adapter
    .anime(slug, { known: null, horario: null, onProgress: () => {} })
    .read(open(fixture("anime-sin-episodios.html")));

  expect(leido?.ficha).toMatchObject({ episodios: [], listed: { count: 0, last: null } });
});

test("lee los géneros, y no dice con qué otros está relacionado", async () => {
  expect(await readAnime(short)).toMatchObject({
    generos: ["Acción", "Aventura", "Comedia", "Drama", "Romance", "Seinen", "Sobrenatural"],
    relacionados: { startDate: null, animes: [] },
  });
});

test("conserva los saltos de línea de la descripción", async () => {
  const html = change(
    short,
    /(?<=<div class="Description">\s*)<p>.*?<\/p>/s,
    "<p>Uno<br>Dos</p><p>Tres</p>",
  );

  expect((await readAnime(html))?.ficha.description).toBe("Uno\nDos\n\nTres");
});

// "Finalizado" es como lo llama su directorio: no hay ninguna muestra de una página así.
test.each([
  ["Finalizado", "finished"],
  ["Próximamente", null],
  ["", null],
])("un Anime %j tiene el estado %j", async (name, estado) => {
  const html = change(short, "En emisión", name);

  expect((await readAnime(html))?.ficha.estado).toBe(estado);
});

test("no da la fecha prevista, que en AnimeFLV puede ser de un Episodio que no va a salir", async () => {
  const last = { number: 7, publishedAt: "2026-12-27T10:46:51.000Z" };
  const ficha = (await readAnime(short, { horario: new Map([["spirit-circle", last]]) }))?.ficha;

  expect(ficha).not.toHaveProperty("expected");
  // El último sí lleva cuándo salió, que está en el horario.
  expect(ficha?.episodios.at(-1)).toEqual(last);
  expect(ficha?.episodios[0]).toEqual({ number: 1 });
});

test("de cada Servidor de video da su reproductor, y Byse no se usa lo escriba como lo escriba", async () => {
  const html = change(episodio, '"title":"Byse"', '"title":"BYSE"');

  expect(await adapter.servidores(suelto).read(open(html))).toEqual([
    { name: "VOE", playerUrl: "https://voe.sx/e/id-de-prueba-1", sizeBytes: null, tab: null },
    {
      name: "MP4Upload",
      playerUrl: "https://www.mp4upload.com/embed-id-de-prueba-3.html",
      ...{ sizeBytes: null, tab: null },
    },
  ]);
  expect(adapter.servidores({ slug: "karin", number: 12 }).path).toBe("/ver/karin-12/");
});

test("un Episodio que solo está en Byse no tiene Servidores, y no es una página cambiada", async () => {
  const html = episodioPage({ Byse: "https://byselapuix.com/e/prueba" });

  expect(await adapter.servidores(suelto).read(open(html))).toEqual([]);
});

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => logged.mockRestore());

test("si el inicio ya no trae los Animes recién añadidos lo registra, y lo demás sirve", async () => {
  const { ultimos, nuevos } = await readInicio(home.replaceAll("/anime/", "/otra/"));

  expect(ultimos).toHaveLength(20);
  expect(nuevos).toEqual([]);
  expect(logged).toHaveBeenCalledWith(expect.stringContaining("AnimeFLV"));
});

test("una página que no se entiende falla con el error de que el Sitio cambió", async () => {
  await expect(readAnime("<html></html>")).rejects.toThrow(PageChangedError);
});
