import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { type OpenPage, PageChangedError } from "../adapter.ts";
import { verificationPage } from "../jkanime/testing.ts";
import { testAdapter } from "../testing-adapter.ts";
import { createAnimeav1Adapter } from "./adapter.ts";
import { fixture, searchPage } from "./testing.ts";

const adapter = createAnimeav1Adapter();
const upTo = (last: number) => Array.from({ length: last }, (_, index) => index + 1);
const covers = "https://cdn.animeav1.com/covers";
const short = fixture("anime-corto.html");
const subtitled = fixture("episodio-subtitulado.html");
const home = fixture("inicio.html");
const horario = fixture("horario.html");

testAdapter(adapter, {
  search: {
    found: {
      html: fixture("busqueda.html"),
      // Son los de la primera página, de 54.
      count: 20,
      nextPage: 2,
      first: {
        sitio: "animeav1",
        slug: "one-piece",
        title: "One Piece",
        imageUrl: `${covers}/197.jpg`,
        tipo: "series",
        description:
          "Apenas sobreviviendo en un barril tras pasar por un terrible remolino en el mar, el despreocupado Monkey D.",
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
  ultimosAgregados: {
    found: {
      html: home,
      count: 20,
      first: {
        sitio: "animeav1",
        slug: "hyouken-no-majutsushi-ga-sekai-wo-suberu-ii",
        title: "Hyouken no Majutsushi ga Sekai wo Suberu II",
        number: 12,
        imageUrl: "https://cdn.animeav1.com/thumbnails/4487.jpg",
        publishedAt: "2026-12-24T18:14:53.231Z",
      },
    },
    special: { html: home.replace("number:3,", "number:3.5,"), number: 3.5 },
    changed: {
      "otra página": short,
      "la página de lo que no existe": fixture("no-encontrada.html"),
      "una página vacía": "",
      "la lista vacía": home.replace(
        /latestEpisodes:.*latestMedia/,
        "latestEpisodes:[],latestMedia",
      ),
      "los Animes sin su slug": home.replace(/latestEpisodes:.*latestMedia/, (list) =>
        list.replaceAll("slug:", "otro:"),
      ),
    },
  },
  horario: {
    found: {
      html: horario,
      count: 26,
      one: {
        slug: "hotaru-no-yomeiri",
        last: { number: 11, publishedAt: "2026-12-18T16:13:55.571Z" },
      },
    },
    changed: {
      "otra página": short,
      "la página de lo que no existe": fixture("no-encontrada.html"),
      "una página vacía": "",
      "la lista vacía": horario.replace(/media:\[.*\]\},uses/, "media:[]},uses"),
      "los Animes sin su último Episodio": horario.replaceAll("latestEpisode:", "otro:"),
    },
  },
  anime: {
    short: {
      slug: "sousou-no-frieren",
      page: { status: 200, html: short },
      expected: {
        ...{ title: "Sousou no Frieren", imageUrl: `${covers}/159.jpg` },
        ...{ tipo: "series", estado: "finished" },
      },
      numbers: upTo(28),
    },
    long: {
      slug: "one-piece",
      page: { status: 200, html: fixture("anime-largo.html") },
      expected: {
        ...{ title: "One Piece", imageUrl: `${covers}/197.jpg` },
        ...{ tipo: "series", estado: "airing" },
      },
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
  servidores: {
    // Sin los que no se usan, "HLS" y Byse, ni los doblados.
    found: {
      "un Episodio subtitulado": { html: subtitled, names: ["Voe", "MP4Upload"] },
      "un Episodio con los dos idiomas": {
        html: fixture("episodio-dos-idiomas.html"),
        names: ["UPNShare", "Voe", "YourUpload", "MP4Upload", "VidHide", "StreamTape"],
      },
      "un Episodio especial, con los doblados primero": {
        html: fixture("episodio-especial.html"),
        names: ["UPNShare", "Voe", "MP4Upload"],
      },
    },
    none: subtitled.replace(/embeds:\{.*?\]\}/s, "embeds:{}"),
    dubbedOnly: fixture("episodio-solo-doblado.html"),
    changed: {
      "no trae sus datos": subtitled.replace(/<script>.*<\/script>/s, ""),
      "es la de un Anime": short,
      "trae los Servidores con otra forma": subtitled.replaceAll("server:", "name:"),
      "los trae sin la URL de su reproductor": subtitled.replaceAll('url:"https://', 'url:"//'),
    },
  },
  missing: { status: 404, html: fixture("no-encontrada.html") },
  verification: verificationPage,
});

test.each([
  ["one piece", "/catalogo?search=one+piece"],
  ["  Fate/stay night & más ", "/catalogo?search=Fate%2Fstay+night+%26+m%C3%A1s"],
  ["../media/one-piece#1", "/catalogo?search=..%2Fmedia%2Fone-piece%231"],
])("busca %j en el catálogo", (text, path) => {
  expect(adapter.search(text, 1)?.path).toBe(path);
  expect(adapter.search(text, 3)?.path).toBe(`${path}&page=3`);
});

test.each([
  ["vacía", '<p class="line-clamp-6"> </p>'],
  ["que falta", ""],
])("un resultado con la descripción %s también se lee, sin ella", async (_, description) => {
  const html = searchPage(1, 1).replace(/<p class="line-clamp-6">.*?<\/p>/s, description);
  const animes = (await readSearch(1, html))?.animes;
  expect(animes).toHaveLength(20);
  expect(animes?.[0]).toMatchObject({ title: "One Piece", tipo: "series" });
  expect(animes?.[0]).not.toHaveProperty("description");
  expect(animes?.[1]?.description).toMatch(/^Adéntrate en el detrás de escena/);
});

/** Lee una página de resultados: esa de esas. */
const readSearch = async (page: number, html: string) =>
  adapter
    .search("one piece", page)
    ?.read({ status: 200, html, post: () => Promise.reject(new Error("Sin uso")) });

test.each([
  [1, 3, 2],
  [2, 3, 3],
  [3, 3, null],
  [1, 1, null],
])("la página %i de %i de una búsqueda dice que la siguiente es %j", async (page, pages, next) => {
  expect(await readSearch(page, searchPage(page, pages))).toMatchObject({ nextPage: next });
});

test("un enlace de otra web, o de otra parte de AnimeAV1, no es otra página de la búsqueda", async () => {
  const links = searchPage(1, 3);
  for (const other of ["https://otra.com/catalogo", "/horario"]) {
    const html = links.replaceAll('href="/catalogo', `href="${other}`);
    expect(await readSearch(1, html)).toMatchObject({ nextPage: null });
  }
});

test("si ya no hay tantas páginas, la que se pide está vacía y es la última", async () => {
  const none = fixture("busqueda-sin-resultados.html");
  const html = none.replace("results:[],total:0", "results:[],total:20");
  expect(html).not.toBe(none);

  expect(await readSearch(2, html)).toEqual({ animes: [], nextPage: null });
  // En la primera, que falten es que la página cambió.
  await expect(readSearch(1, html)).rejects.toThrow(PageChangedError);
});

const readAnime = async (html: string) => {
  const page: OpenPage = { status: 200, html, post: () => Promise.reject(new Error("Sin uso")) };
  const options = { known: null, horario: null, onProgress: () => {} };
  return (await adapter.anime("sousou-no-frieren", options).read(page))?.ficha;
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

// Los números y los nombres son los que usa AnimeAV1; las muestras de una página de Anime son todas series.
test.each([
  [2, "Película", "movie"],
  [3, "OVA", "ova"],
  [4, "Especial", "special"],
  [5, "ONA", "ona"],
])("la categoría %i, %s, es el tipo %s", async (id, name, tipo) => {
  const html = short.replace('category:{id:1,name:"TV Anime"', `category:{id:${id},name:"${name}"`);

  expect(await readAnime(html)).toMatchObject({ tipo });
});

test.each([
  ["otra categoría", 'category:{id:1,name:"TV Anime"', 'category:{id:9,name:"Musical"'],
  ["ninguna", "category:{", "otra:{"],
  ["una con otra forma", /category:\{.*?\}/s, 'category:"tv-anime"'],
])("con %s se lee igual, y dice que no se sabe el tipo", async (_case, from, to) => {
  const html = short.replace(from, to);
  expect(html).not.toBe(short);

  expect(await readAnime(html)).toMatchObject({ tipo: null, estado: "finished" });
});

test.each([
  ["por estrenar", "status:1"],
  ["desconocido", "status:7"],
  ["con otra forma", 'status:"Finalizado"'],
  ["que falta", "otro:0"],
])("un estado %s no es ninguno de los dos", async (_case, status) => {
  const html = short.replace("status:0", status);
  expect(html).not.toBe(short);

  expect(await readAnime(html)).toMatchObject({ tipo: "series", estado: null });
});

test("con los Episodios que ya se conocen, solo trae los que van después", async () => {
  const lectura = adapter.anime("sousou-no-frieren", {
    known: { count: 26, last: 26 },
    horario: null,
    onProgress: () => {},
  });
  const page: OpenPage = { status: 200, html: short, post: () => Promise.reject(new Error()) };

  expect((await lectura.read(page))?.ficha).toMatchObject({
    episodios: [{ number: 27 }, { number: 28 }],
    listed: { count: 28, last: 28 },
  });
});

const readServidores = async (html: string) => {
  const page: OpenPage = { status: 200, html, post: () => Promise.reject(new Error("Sin uso")) };
  return adapter.servidores({ slug: "sousou-no-frieren", number: 1 }).read(page);
};

test.each([
  [11, "/media/karin/11"],
  [14.5, "/media/karin/14.5"],
])("la página del Episodio %d es %s", (number, path) => {
  expect(adapter.servidores({ slug: "karin", number }).path).toBe(path);
});

test("de cada Servidor de video da el reproductor subtitulado, con el fragmento de su dirección", async () => {
  expect(await readServidores(fixture("episodio-dos-idiomas.html"))).toMatchObject([
    // Lo que va detrás de la almohadilla es de qué video se trata.
    { name: "UPNShare", playerUrl: "https://animeav1.uns.bio/#prueba02" },
    { name: "Voe", playerUrl: "https://voe.sx/e/prueba03" },
    { name: "YourUpload" },
    {
      name: "MP4Upload",
      playerUrl: "https://www.mp4upload.com/embed-prueba06.html",
      // AnimeAV1 no lo dice, y todos son de otras webs.
      ...{ sizeBytes: null, tab: null },
    },
    { name: "VidHide" },
    { name: "StreamTape" },
  ]);
});

test("los que no se usan se reconocen los escriba como los escriba", async () => {
  const html = subtitled.replace('"HLS"', '"hls"').replace('"Byse"', '"BYSE"');

  expect(await readServidores(html)).toMatchObject([{ name: "Voe" }, { name: "MP4Upload" }]);
});

test("si el único subtitulado es uno que no se usa, no es que solo esté doblado", async () => {
  const html = fixture("episodio-dos-idiomas.html").replace(
    /SUB:\[(\{.*?\}),.*?\]/s,
    (_all, hls: string) => `SUB:[${hls}]`,
  );

  expect(await readServidores(html)).toEqual([]);
});

test("de los Últimos agregados deja fuera el que no se entiende, y no repite ninguno", async () => {
  const html = home
    .replace('slug:"tetsuryou-meet-with-tetsudou-musume"', 'slug:"../otro"')
    .replace("number:2,", "number:3,");
  const page: OpenPage = { status: 200, html, post: () => Promise.reject(new Error("Sin uso")) };

  const { ultimos } = await adapter.inicio().read(page);

  // Sin el de Tetsuryou, y con un solo Episodio 3 de Grotesqqque.
  expect(ultimos).toHaveLength(18);
  expect(ultimos.slice(0, 3).map(({ slug, number }) => `${slug}/${number}`)).toEqual([
    "hyouken-no-majutsushi-ga-sekai-wo-suberu-ii/12",
    "grotesqqque/3",
    "grotesqqque/1",
  ]);
});

describe("los Animes recién añadidos", () => {
  const readInicio = (html: string) => {
    const page: OpenPage = { status: 200, html, post: () => Promise.reject(new Error("Sin uso")) };
    return adapter.inicio().read(page);
  };
  let logged: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    logged = vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => void vi.restoreAllMocks());

  test("trae todos los de la lista, sean del tipo que sean, con su carátula y su fecha", async () => {
    const { nuevos } = await readInicio(home);

    expect(nuevos).toHaveLength(20);
    // Una película, que es el más nuevo.
    expect(nuevos[0]).toEqual({
      ...{ sitio: "animeav1", slug: "grotesqqque", title: "Grotesqqque" },
      imageUrl: `${covers}/4502.jpg`,
      tipo: "movie",
      addedAt: "2026-12-24T17:30:30.583Z",
    });
    expect(nuevos.at(-1)).toMatchObject({
      slug: "magic-knight-rayearth-2026",
      addedAt: "2026-10-07T12:34:28.884Z",
    });
    const deTipo = (tipo: string) =>
      nuevos.filter((one) => one.tipo === tipo).map(({ slug }) => slug);
    expect(deTipo("ona").sort()).toEqual(["cyberpunk-edgerunners-2", "demons-crest", "fool-night"]);
    expect(deTipo("special")).toEqual(["watashi-no-shiawase-na-kekkon-special"]);
    expect(deTipo("series")).toContain("juuou-mujin-dandivine");
    expect(logged).not.toHaveBeenCalled();
  });

  test.each([
    ["no está", home.replace("latestMedia:", "otra:")],
    ["está vacía", home.replace(/latestMedia:\[.*\],latestTop/s, "latestMedia:[],latestTop")],
    ["tiene otra forma", home.replace(/latestMedia:\[.*\],latestTop/s, "latestMedia:3,latestTop")],
    [
      "no dice cuándo se añadieron",
      home.replace(/latestMedia:.*/s, (list) => list.replaceAll("createdAt:", "otra:")),
    ],
  ])("si su lista %s, siguen estando los Últimos agregados y queda dicho", async (_case, html) => {
    expect(html).not.toBe(home);

    const { ultimos, nuevos } = await readInicio(html);

    expect(ultimos).toHaveLength(20);
    expect(nuevos).toEqual([]);
    expect(logged).toHaveBeenCalledTimes(1);
  });

  test("sin un tipo conocido también está, y no dice ninguno", async () => {
    const html = home.replace(/latestMedia:.*/s, (list) =>
      list.replaceAll('category:{id:2,name:"Película"}', 'category:{id:9,name:"Musical"}'),
    );
    const { nuevos } = await readInicio(html);

    expect(nuevos).toHaveLength(20);
    expect(nuevos[0]).toMatchObject({ slug: "grotesqqque" });
    expect(nuevos[0]?.tipo).toBeUndefined();
  });

  test("deja fuera el que no se entiende, y no repite ninguno", async () => {
    const html = home.replace(/latestMedia:.*/s, (list) =>
      list
        .replace('slug:"juuou-mujin-dandivine"', 'slug:"../otro"')
        .replace('slug:"magic-knight-rayearth-2026"', 'slug:"fool-night"')
        // Sin su fecha no se sabe si es nuevo.
        .replace('createdAt:"2026-12-24 17:30:30.58329+00"', 'createdAt:"hoy"'),
    );

    const slugs = (await readInicio(html)).nuevos.map(({ slug }) => slug);

    expect(slugs).toHaveLength(17);
    expect(slugs).not.toContain("juuou-mujin-dandivine");
  });
});

describe("la fecha prevista del siguiente Episodio", () => {
  // La página no la da: `nextDate` es la del estreno. Hotaru publicó el 11 el 18 de diciembre, a las
  // 16:13 UTC, saca uno cada 7 días y termina el 25.
  const airing = fixture("anime-en-emision.html");
  const inHorario = new Map([
    ["hotaru-no-yomeiri", { number: 11, publishedAt: "2026-12-18T16:13:55.571Z" }],
  ]);
  beforeEach(() => void vi.useFakeTimers({ now: Date.parse("2026-12-20T10:00:00.000Z") }));
  afterEach(() => void vi.useRealTimers());

  const readExpected = async (html = airing, published: typeof inHorario | null = inHorario) => {
    const page: OpenPage = { status: 200, html, post: () => Promise.reject(new Error("Sin uso")) };
    const options = {
      known: null,
      horario: published,
      onProgress: () => {},
    };
    return (await adapter.anime("hotaru-no-yomeiri", options).read(page))?.ficha.expected;
  };

  test("es la del último publicado, más los días que pasan entre uno y otro", async () => {
    expect(await readExpected()).toEqual({ number: 12, at: "2026-12-25T16:13:55.571Z" });
  });

  test("el último de la lista lleva cuándo salió, que está en el horario", async () => {
    const page: OpenPage = {
      ...{ status: 200, html: airing },
      post: () => Promise.reject(new Error("Sin uso")),
    };
    const options = {
      known: null,
      horario: inHorario,
      onProgress: () => {},
    };
    const { episodios = [] } =
      (await adapter.anime("hotaru-no-yomeiri", options).read(page))?.ficha ?? {};
    expect(episodios.at(-1)).toEqual({ number: 11, publishedAt: "2026-12-18T16:13:55.571Z" });
    expect(episodios.slice(0, -1).every((one) => one.publishedAt === undefined)).toBe(true);
  });

  test("después de un Episodio especial se espera el siguiente número entero", async () => {
    const last = { number: 11.5, publishedAt: "2026-12-18T20:00:00.000Z" };

    expect(await readExpected(airing, new Map([["hotaru-no-yomeiri", last]]))).toEqual({
      number: 12,
      at: "2026-12-25T20:00:00.000Z",
    });
  });

  test.each([
    ["ya terminó", airing.replace("status:2", "status:0")],
    ["no tiene la del siguiente", airing.replace('nextDate:"2026-10-09"', "nextDate:null")],
    ["no dice cada cuánto sale", airing.replace("waitDays:7", "waitDays:null")],
  ])("no hay si el Anime %s", async (_case, html) => {
    expect(await readExpected(html)).toBeNull();
    // Para eso no hace falta el horario.
    expect(await readExpected(html, null)).toBeNull();
  });

  test("no hay si el Anime no está en el horario", async () => {
    expect(await readExpected(airing, new Map())).toBeNull();
  });

  test("no hay si caería después del día en que termina", async () => {
    const last = { number: 12, publishedAt: "2026-12-25T16:13:55.571Z" };
    const published = new Map([["hotaru-no-yomeiri", last]]);
    expect(await readExpected(airing, published)).toBeNull();
    const endless = airing.replace('endDate:"2026-12-25"', "endDate:null");
    expect(await readExpected(endless, published)).toMatchObject({ number: 13 });
  });

  test("la del último Episodio se conserva aunque ya haya pasado el día en que termina", async () => {
    vi.setSystemTime(Date.parse("2026-12-28T00:00:00.000Z"));
    expect(await readExpected()).toEqual({ number: 12, at: "2026-12-25T16:13:55.571Z" });
  });

  test("sin haber leído el horario no se sabe, que no es lo mismo que no haberla", async () => {
    expect(await readExpected(airing, null)).toBeUndefined();
  });
});

const leer = (html: string) => {
  const page: OpenPage = { status: 200, html, post: () => Promise.reject(new Error("Sin uso")) };
  const options = { known: null, horario: null, onProgress: () => {} };
  return adapter.anime("sword-art-online-ii", options).read(page);
};

test("lee los géneros de un Anime, y si cambian se lee todo lo demás", async () => {
  const html = fixture("anime-con-especial.html");
  const expected = ["Acción", "Aventura", "Fantasía", "Romance"];
  expect((await leer(html))?.generos).toEqual(expected);

  const changed = await leer(html.replace("genres:[", "otros:["));
  expect(changed).toMatchObject({ generos: [], ficha: { title: "Sword Art Online II" } });
});

describe("los Animes relacionados", () => {
  const readRelacionados = async (html: string) => (await leer(html))?.relacionados;
  const sao = fixture("anime-con-especial.html");

  test("salen de la página del Anime, con su relación, su fecha y su carátula", async () => {
    const found = await readRelacionados(sao);

    expect(found?.startDate).toBe("2014-07-05");
    expect(found?.animes).toEqual([
      {
        ...{ sitio: "animeav1", slug: "sword-art-online", title: "Sword Art Online" },
        ...{ imageUrl: `${covers}/215.jpg`, relacion: "Precuela", startDate: "2012-07-08" },
        isPrecuela: true,
      },
      expect.objectContaining({
        slug: "sword-art-online-extra-edition",
        ...{ relacion: "Precuela", isPrecuela: true, startDate: "2013-12-31" },
      }),
      expect.objectContaining({
        slug: "sword-art-online-movie-ordinal-scale",
        ...{ relacion: "Secuela", isPrecuela: false, startDate: "2017-02-18" },
      }),
      expect.objectContaining({
        slug: "sword-art-online-alternative-gun-gale-online-ii",
        ...{ relacion: "Ambientación alternativa", startDate: "2024-10-05" },
      }),
    ]);
  });

  test("de One Piece los da todos, y de uno sin ninguno, una lista vacía", async () => {
    const onePiece = await readRelacionados(fixture("anime-largo.html"));
    const relaciones = new Set(onePiece?.animes.map(({ relacion }) => relacion));

    expect(onePiece?.animes).toHaveLength(29);
    expect([...relaciones]).toEqual(
      expect.arrayContaining(["Otro", "Versión alternativa", "Resumen"]),
    );
    expect((await readRelacionados(fixture("anime-en-emision.html")))?.animes).toEqual([]);
  });

  test.each([
    ["falta", (html: string) => html.replace("relations:[", "otra:[")],
    ["no es una lista", (html: string) => html.replace(/relations:\[.*?\]\}/s, "relations:3}")],
    ["tiene otra forma", (html: string) => html.replaceAll("destination:", "otro:")],
  ])("si su lista %s, el Anime se lee igual y no hay ninguno", async (_case, change) => {
    const html = change(sao);
    expect(html).not.toBe(sao);

    expect((await readRelacionados(html))?.animes).toEqual([]);
  });

  test("lo que no se entiende de uno no se dice, y el que no se puede abrir no sale", async () => {
    const html = sao
      .replace("type:1,destination:{id:215,", "type:99,destination:{id:215,")
      .replace('startDate:"2013-12-31"', "startDate:null")
      .replace('startDate:"2017-02-18"', 'startDate:"2017"')
      .replace('slug:"sword-art-online-alternative-gun-gale-online-ii"', 'slug:"../otro"');

    expect((await readRelacionados(html))?.animes).toMatchObject([
      { slug: "sword-art-online", relacion: null, startDate: "2012-07-08" },
      { slug: "sword-art-online-extra-edition", relacion: "Precuela", startDate: null },
      { slug: "sword-art-online-movie-ordinal-scale", relacion: "Secuela", startDate: null },
    ]);
  });
});

test("los resultados de una búsqueda dicen qué es cada Anime, si se conoce", async () => {
  const html = fixture("busqueda.html").replace(">Especial</div>", ">Musical</div>");

  const animes = (await readSearch(1, html))?.animes;

  expect(animes?.slice(0, 2)).toMatchObject([
    { slug: "one-piece", tipo: "series" },
    { slug: "one-piece-heroines", tipo: null },
  ]);
  expect(new Set(animes?.map(({ tipo }) => tipo))).toContain("movie");
});
