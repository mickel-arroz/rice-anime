import { describe, expect, test } from "vitest";
import { PageChangedError } from "../adapter.ts";
import { readAnime, readEpisodioPage, readInicio, readSearch, readServidores } from "./reader.ts";
import { fixture } from "./testing.ts";

const readUltimosAgregados = (html: string) => readInicio(html).ultimos;

/* Lo que es solo de jkanime. Lo que se le pide a cualquier Sitio está en `adapter.test.ts`. */

test("lee el slug, el título y la imagen de cada Anime encontrado, en el orden de jkanime", () => {
  const animes = readSearch(fixture("busqueda.html"));

  expect(animes).toHaveLength(22);
  expect(animes[0]).toEqual({
    sitio: "jkanime",
    slug: "one-piece",
    title: "One Piece",
    imageUrl: "https://cdn.jkdesa.com/assets/images/animes/image/one-piece.jpg",
    tipo: "series",
  });
  expect(animes[21]?.title).toMatch(/^Toriko & One Piece & Dragon Ball Z Super Colla/);
});

test("si nada se llama así, devuelve los Animes parecidos que sugiere jkanime", () => {
  const animes = readSearch(fixture("busqueda-aproximada.html"));

  expect(animes.map(({ title }) => title)).toEqual(["Kamichama Karin", "Karin"]);
});

test("descarta los resultados de otros sitios y las imágenes que no son de jkanime", () => {
  const html = fixture("busqueda-aproximada.html")
    .replaceAll("https://jkanime.net/karin/", "https://otro-sitio.example/karin/")
    .replaceAll("https://cdn.jkdesa.com/", "https://otro-sitio.example/");

  expect(readSearch(html)).toEqual([
    {
      sitio: "jkanime",
      slug: "kamichama-karin",
      title: "Kamichama Karin",
      imageUrl: null,
      tipo: "series",
    },
  ]);
});

test("lee el tipo de cada Anime encontrado, y sin conocerlo el Anime sigue saliendo", () => {
  const html = fixture("busqueda.html");
  const tipos = readSearch(html).map(({ tipo }) => tipo);
  const count = (tipo: string) => tipos.filter((one) => one === tipo).length;
  expect([count("series"), count("special"), count("movie"), count("ova")]).toEqual([5, 9, 4, 4]);

  const unknown = readSearch(
    html.replaceAll('<li class="anime">OVA</li>', '<li class="anime">Corto</li>'),
  );
  expect(unknown).toHaveLength(22);
  expect(unknown.filter(({ tipo }) => tipo === null)).toHaveLength(4);
  const missing = readSearch(html.replaceAll(/<li class="anime">.*?<\/li>/g, ""));
  expect(missing.map(({ tipo }) => tipo)).toEqual(Array(22).fill(null));
});

test("lee los Últimos agregados en el orden de la página, con la imagen de cada Episodio", () => {
  const ultimos = readUltimosAgregados(fixture("inicio.html"));

  const video = "https://cdn.jkdesa.com/assets/images/animes/video/image";
  expect(ultimos.slice(0, 2)).toEqual([
    {
      sitio: "jkanime",
      slug: "kikansha-no-mahou-wa-tokubetsu-desu-2nd-season",
      title: "Kikansha no Mahou wa Tokubetsu desu 2nd Season",
      number: 12,
      imageUrl: `${video}/jkvideo_f4cf5aea12df557d8b8556d63edfc6e1.jpg`,
    },
    {
      sitio: "jkanime",
      slug: "juuou-mujin-dandivine",
      title: "Juuou Mujin Dandivine",
      number: 12,
      imageUrl: `${video}/jkvideo_f111d6b10f9be9345f8cab518face58c.jpg`,
    },
  ]);
  // De las pestañas Animes, Donghuas y Ovas, en ese orden. La de Ovas repite dos de la primera.
  expect(ultimos).toHaveLength(70);
  const position = (slug: string) => ultimos.findIndex((one) => one.slug === slug);
  expect(position("mushen-ji")).toBe(32);
  expect(position("demons-crest")).toBe(64);
  expect(ultimos.filter(({ slug }) => slug === "umayuru-full-gate")).toMatchObject([
    { number: 12 },
    { number: 11 },
  ]);
  // El slug más largo de la página tiene 220 caracteres.
  expect(ultimos[12]?.slug).toMatch(/^tsuihou-sareta-cheat-fuyo-majutsushi.{184}$/);
});

test("quita el número que la pestaña de Ovas añade al título", () => {
  const titles = readUltimosAgregados(fixture("inicio.html")).map(({ title }) => title);

  expect(titles.at(-1)).toBe("Demons' Crest");
  expect(titles.filter((title) => / - \d+$/.test(title))).toEqual([]);
});

test("descarta los Últimos agregados de otros sitios, y las imágenes que no son de jkanime", () => {
  const html = fixture("inicio.html");
  const slugs = readUltimosAgregados(html).map(({ slug }) => slug);
  expect(slugs).not.toContain("muma-no-machi-cornelica");
  expect(slugs).not.toContain("ntr-kishi");

  const moved = html
    .replaceAll("https://jkanime.net/juuou-mujin-dandivine/", "https://otro.example/juuou/")
    .replaceAll("https://cdn.jkdesa.com/", "https://otro.example/");
  const ultimos = readUltimosAgregados(moved);
  expect(ultimos).toHaveLength(69);
  expect(new Set(ultimos.map(({ imageUrl }) => imageUrl))).toEqual(new Set([null]));
});

test("lee un Episodio especial entre los Últimos agregados", () => {
  const ultimos = readUltimosAgregados(fixture("inicio-con-especial.derivada.html"));

  expect(ultimos).toHaveLength(70);
  expect(ultimos[1]).toMatchObject({ slug: "juuou-mujin-dandivine", number: 6.5 });
});

test("los Animes nuevos son los que publican su Episodio 1, también con la temporada entera de golpe", () => {
  const { ultimos, nuevos } = readInicio(fixture("inicio.html"));

  const cover = "https://cdn.jkdesa.com/assets/images/animes/image";
  // Sin fecha: jkanime no dice cuándo los añadió.
  expect(nuevos).toEqual([
    {
      ...{ sitio: "jkanime", slug: "zhen-hun-jie-5th-season", title: "Zhen Hun Jie 5th Season" },
      imageUrl: `${cover}/zhen-hun-jie-5th-season.jpg`,
      tipo: "ona",
    },
    {
      ...{ sitio: "jkanime", slug: "luo-xiaohei-zhanji-xueqian-pian" },
      title: "Luo Xiaohei Zhanji: Xueqian Pian",
      imageUrl: `${cover}/luo-xiaohei-zhanji-xueqian-pian.jpg`,
      tipo: "ona",
    },
    {
      ...{ sitio: "jkanime", slug: "jian-wangchao-2", title: "Jian Wangchao 2" },
      imageUrl: `${cover}/jian-wangchao-2.jpg`,
      tipo: "ona",
    },
  ]);
  const numbers = ultimos.filter(({ slug }) => slug === "jian-wangchao-2").map((one) => one.number);
  expect(numbers.sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
});

test("un inicio sin ningún Episodio 1 no trae Animes nuevos, aunque tenga el 10 o el 12", () => {
  const { ultimos, nuevos } = readInicio(fixture("inicio-sin-episodio-1.derivada.html"));

  expect(nuevos).toEqual([]);
  expect(ultimos).toHaveLength(67);
  expect(ultimos).toContainEqual(expect.objectContaining({ slug: "jian-wangchao-2", number: 10 }));
});

test("un Anime nuevo sin carátula, o con una que no es de jkanime, se lee igual", () => {
  const html = fixture("inicio.html")
    .replace(/ data-animepic="[^"]*zhen-hun-jie-5th-season[^"]*"/g, "")
    .replace(/(data-animepic=")[^"]*(\/jian-wangchao-2)/g, "$1https://otro.example$2");

  expect(readInicio(html).nuevos.map(({ imageUrl }) => imageUrl)).toEqual([
    null,
    expect.stringMatching(/luo-xiaohei/),
    null,
  ]);
});

/** El inicio, con Umayuru, de la pestaña Ovas, en su Episodio 1. */
const withOva = (html: string) =>
  html.replaceAll(
    "https://jkanime.net/umayuru-full-gate/12/",
    "https://jkanime.net/umayuru-full-gate/1/",
  );
const tipoOf = (html: string, wanted: string) => {
  const found = readInicio(html).nuevos.find(({ slug }) => slug === wanted);
  expect(found).toBeDefined();
  return found?.tipo;
};

test("el tipo de uno nuevo sale de los Animes recientes, y el de la pestaña Ovas, de su insignia", () => {
  const html = withOva(fixture("inicio.html"));
  expect(tipoOf(html, "umayuru-full-gate")).toBe("ona");

  const recientes = (badge: string) =>
    html.replace(
      /(jian-wangchao-2\/">Jian Wangchao 2<\/a>.*?)<p class="badge ONA"> ONA <\/p>/s,
      `$1${badge}`,
    );
  // Los nombres con los que jkanime llama a los demás, en esa misma lista.
  const badges = {
    '<p class="badge TV"> Serie </p>': "series",
    '<p class="badge Movie"> Pelicula </p>': "movie",
    '<p class="badge OVA"> OVA </p>': "ova",
    '<p class="badge Special"> Especial </p>': "special",
  };
  for (const [badge, tipo] of Object.entries(badges)) {
    expect(fixture("inicio.html")).toContain(badge);
    expect(tipoOf(recientes(badge), "jian-wangchao-2"), badge).toBe(tipo);
  }
  expect(tipoOf(recientes('<p class="badge Music"> Musical </p>'), "jian-wangchao-2")).toBe(
    undefined,
  );
  expect(tipoOf(recientes(""), "jian-wangchao-2")).toBeUndefined();
});

test.each([
  ["Serie", "series"],
  ["Animes", "series"],
  ["Pelicula", "movie"],
  ["Película", "movie"],
  ["OVA", "ova"],
  ["ONA", "ona"],
  ["Especial", "special"],
  ["Musical", null],
])("un Anime de tipo %s", (name, tipo) => {
  const html = fixture("anime-corto.html").replaceAll("</span> Serie</li>", `</span> ${name}</li>`);

  expect(readAnime({ status: 200, html })).toMatchObject({ tipo, estado: "finished" });
});

test.each([
  ["por estrenar", '<div class="enemision notyet">Por estrenar</div>'],
  ["desconocido", '<div class="enemision otro">Pausado</div>'],
  ["que falta", ""],
])("un estado %s no es ninguno de los dos", (_case, estado) => {
  const html = fixture("anime-corto.html").replaceAll(
    '<div class="enemision finished">Concluido</div>',
    estado,
  );

  expect(readAnime({ status: 200, html })).toMatchObject({ tipo: "series", estado: null });
});

test("sin su ficha técnica, un Anime se lee igual", () => {
  const html = fixture("anime-corto.html").replaceAll("anime_data", "otra");

  expect(readAnime({ status: 200, html })).toMatchObject({ tipo: null, estado: null, generos: [] });
});

test("lee los géneros una vez, y los que no llevan acento se dejan como los escribe jkanime", () => {
  expect(readAnime({ status: 200, html: fixture("anime-largo.html") })?.generos).toEqual([
    ...["Acción", "Aventura", "Comedia", "Fantasía", "Shounen", "Super Poderes"],
  ]);
});

test("lee los metadatos de un Anime del cuerpo de su página, no del título para buscadores", () => {
  const anime = readAnime({ status: 200, html: fixture("anime-corto.html") });

  expect(anime).toEqual({
    title: "Kikansha no Mahou wa Tokubetsu desu 2nd Season",
    imageUrl:
      "https://cdn.jkdesa.com/assets/images/animes/image/kikansha-no-mahou-wa-tokubetsu-desu-2nd-season.jpg",
    description: "Segunda temporada de Kikansha no Mahou wa Tokubetsu desu",
    ...{ tipo: "series", estado: "finished", generos: ["Acción", "Fantasía"] },
    relacionados: expect.objectContaining({ startDate: null }),
    list: { id: "4956", token: "token-de-prueba" },
  });
});

test("lee un Anime con el diseño nuevo de jkanime", () => {
  const anime = readAnime({ status: 200, html: fixture("anime-nuevo-diseno.html") });

  expect(anime).toEqual({
    title: "Umayuru: Full Gate!",
    imageUrl: "https://cdn.jkdesa.com/assets/images/animes/image/umayuru-full-gate.jpg",
    description: expect.stringMatching(/^«Umayuru» es una serie corta .* con todo el elenco\.$/s),
    ...{ tipo: "ona", estado: "airing", generos: ["Comedia"] },
    relacionados: {
      startDate: null,
      animes: [
        expect.objectContaining({ slug: "umayuru-pretty-gray", tipo: "ona", isPrecuela: true }),
        expect.objectContaining({
          ...{ slug: "uma-musume-pretty-derby-tv", title: "Uma Musume: Pretty Derby (TV)" },
          ...{ tipo: "series", isPrecuela: true },
        }),
      ],
    },
    list: { id: "5065", token: "token-de-prueba" },
  });
});

test("con el diseño nuevo, sin su ficha técnica o sin descripción, un Anime se lee igual", () => {
  const html = fixture("anime-nuevo-diseno.html")
    .replace("anime-meta-list", "otra")
    .replace("anime-synopsis", "otra");

  expect(readAnime({ status: 200, html })).toMatchObject({
    ...{ title: "Umayuru: Full Gate!", description: null },
    ...{ tipo: null, estado: null, generos: [] },
  });
});

test("lee un Anime largo, con su descripción completa", () => {
  const anime = readAnime({ status: 200, html: fixture("anime-largo.html") });

  expect(anime).toMatchObject({ title: "One Piece", list: { id: "201" } });
  expect(anime?.description).toMatch(/^Una historia épica de piratas, donde narra/);
  expect(anime?.description?.length).toBeGreaterThan(500);
});

test("un Anime sin descripción ni imagen se lee igual", () => {
  const html = fixture("anime-corto.html")
    .replace(/<p class="scroll">.*?<\/p>/s, "")
    .replaceAll("https://cdn.jkdesa.com/", "https://otro-sitio.example/");

  expect(readAnime({ status: 200, html })).toMatchObject({ imageUrl: null, description: null });
});

test("lee una página de Episodios", () => {
  const page = readEpisodioPage(fixture("episodios-largo-pagina-74.json"));

  expect(page).toMatchObject({ page: 74, lastPage: 74, perPage: 16, total: 1180 });
  expect(page.episodios.map(({ number }) => number)).toEqual([
    1169, 1170, 1171, 1172, 1173, 1174, 1175, 1176, 1177, 1178, 1179, 1180,
  ]);
});

test("lee el número de un Episodio especial tal como lo publica jkanime", () => {
  const { episodios } = readEpisodioPage(fixture("episodios-con-especial.derivada.json"));

  expect(episodios.map(({ number }) => number)).toEqual([1, 2, 3, 4, 5, 6, 6.5, 8, 9, 10, 11, 12]);
});

test.each([
  ["HTML", "<h1>Un rediseño</h1>"],
  ["otra estructura", '{"episodes":[]}'],
  [
    "un número que no lo es",
    fixture("episodios-corto-pagina-1.json").replace(": 7,", ': "siete",'),
  ],
  [
    "cuentas que no cuadran",
    fixture("episodios-corto-pagina-1.json").replace('"last_page": 1', '"last_page": 9'),
  ],
])("no entiende una página de Episodios con %s", (_case, json) => {
  expect(() => readEpisodioPage(json)).toThrow(PageChangedError);
});

const names = (servidores: { name: string }[]) => servidores.map(({ name }) => name);
const episodio = (html: string) => ({ status: 200, html });

test("lee los Servidores de video de un Episodio en el orden de la página, solo los que tienen reproductor", () => {
  const servidores = readServidores(episodio(fixture("episodio-reciente.html")));

  // Mediafire y 1Fichier están en la lista de jkanime, pero sin reproductor.
  expect(names(servidores).join(", ")).toBe(
    "Desu, Magi, Mega, Streamwish, VOE, Filemoon, Mixdrop, Mp4upload, Streamtape, Doodstream, SaveFiles",
  );
  expect(servidores[0]?.playerUrl).toBe(
    "https://jkanime.net/jkplayer/um?e=token-de-prueba-2&t=token-de-prueba-3&op=ODEwMDY=",
  );
  expect(servidores[2]?.playerUrl).toBe("https://mega.nz/embed/id-de-prueba-8#clave-de-prueba-7");
  expect(servidores[7]?.playerUrl).toBe("https://www.mp4upload.com/embed-id-de-prueba-18.html");
  expect(new Set(servidores.map(({ sizeBytes }) => sizeBytes))).toEqual(new Set([294_649_856]));
});

test("un Servidor de video puede repetirse con otra URL", () => {
  const servidores = readServidores(episodio(fixture("episodio-antiguo.html")));

  expect(names(servidores).slice(0, 7)).toEqual([
    ...["Tengu", "Desu", "Magi", "Desu", "Magi", "Desuka"],
    "Mega",
  ]);
  expect(new Set(servidores.map(({ playerUrl }) => playerUrl)).size).toBe(servidores.length);
  expect(names(readServidores(episodio(fixture("episodio-con-desuka.html"))))).toContain("Desuka");
});

test("un Servidor de video es el mismo aunque su botón lo escriba con otras mayúsculas", () => {
  const html = fixture("episodio-reciente.html").replace(/(<a[^>]*data-id[^>]*>\s*)VOE/, "$1Voe");
  expect(html).toContain("Voe");

  expect(names(readServidores(episodio(html)))).toContain("VOE");
});

test("solo admite reproductores en una URL http, y entiende un nombre con corchetes", () => {
  const remote = (url: string) => Buffer.from(url).toString("base64");
  const servers = [
    { server: "Uno [HD];", remote: remote("https://uno.example/e/1") },
    { server: "Dos", remote: remote("javascript:alert(1)") },
    { server: "Tres", remote: remote("file:///etc/passwd") },
    { server: "Cuatro", remote: "no-es-base64" },
  ];
  const tabs = servers.map(({ server }, id) => `<a class="servers" data-id="${id}">${server}</a>`);
  const html = `${tabs.join("")}<script>var servers = ${JSON.stringify(servers)};</script>`;

  expect(readServidores(episodio(html))).toEqual([
    { name: "Uno [HD];", playerUrl: "https://uno.example/e/1", sizeBytes: null, tab: null },
  ]);
});

describe("los Animes relacionados", () => {
  const read = (html: string) => readAnime({ status: 200, html })?.relacionados;

  test("salen de la página del Anime, en su orden, sin fecha ni carátula", () => {
    expect(read(fixture("anime-corto.html"))).toEqual({
      startDate: null,
      animes: [
        {
          ...{ sitio: "jkanime", slug: "kikansha-no-mahou-wa-tokubetsu-desu" },
          title: "Kikansha no Mahou wa Tokubetsu desu",
          ...{ imageUrl: null, relacion: "Precuela", startDate: null, tipo: "series" },
          isPrecuela: true,
        },
      ],
    });
  });

  test("cada uno lleva la relación de su grupo, y el tipo no se queda en el nombre", () => {
    const animes = read(fixture("anime-largo.html"))?.animes ?? [];

    expect(animes).toHaveLength(21);
    expect(animes[0]).toMatchObject({
      title: "One Piece: Taose! Kaizoku Ganzack",
      ...{ relacion: "Adicional", isPrecuela: false, tipo: "ova" },
    });
    expect(animes[3]).toMatchObject({ title: "One Piece Film Z", tipo: "movie" });
    expect(animes.slice(13).map(({ slug, relacion }) => [slug, relacion])).toEqual([
      ["one-piece-recap", "Resumen"],
      ["one-piece-episode-of-nami", "Resumen"],
      ["one-piece-episode-of-merry-mou-hitori-no-nakama-no-monogatari", "Resumen"],
      [
        "one-piece-episode-of-sabo-3-kyoudai-no-kizuna-kiseki-no-saikai-to-uketsugareru-ishi",
        "Resumen",
      ],
      ["one-piece-gyojin-tou-hen", "Versión alternativa"],
      ["dragon-ball-z", "Personaje incluido"],
      ["toriko", "Personaje incluido"],
      ["monsters-ippyaku-sanjou-hiryuu-jigoku", "Personaje incluido"],
    ]);
    expect(animes[18]).toMatchObject({ title: "Dragon Ball Z (Original)", tipo: "series" });
  });

  test("lo que no se entiende de uno no se dice, y un enlace que no es de jkanime no sale", () => {
    const html = fixture("anime-corto.html").replace(
      /<h5 id="aditional".*?<\/a>/s,
      `<h5 id="aditional">Un nombre nuevo</h5>
      <a href="https://otro.example/karin/">Karin (Serie)</a>
      <a href="/genero/accion/">Acción</a>
      <a href="/karin/"> </a>
      <a href="/bleach/">Bleach (Musical)</a>
      <h5 id="aditional">${"Un texto que no puede ser una relación. ".repeat(4)}</h5>
      <a href="/naruto/">Naruto</a>`,
    );

    expect(read(html)?.animes).toMatchObject([
      { slug: "bleach", title: "Bleach (Musical)", relacion: "Un nombre nuevo", tipo: null },
      { slug: "naruto", title: "Naruto", relacion: null, tipo: null },
    ]);
  });

  test("las dos palabras de jkanime para una precuela son la misma, y lo mismo la secuela", () => {
    // Así está en la página de "Hachimitsu to Clover Specials". "Sucesor" no se ha visto: es su pareja.
    const html = fixture("anime-corto.html").replace(
      /<h5 id="aditional".*?<\/a>/s,
      `<h5 id="aditional" class="font-weight-bold">Predecesor</h5>
      <a href="https://jkanime.net/hachimitsu-to-clover/">Hachimitsu to Clover (Serie) </a> <br>
      <h5 id="aditional" class="font-weight-bold">Sucesor</h5>
      <a href="https://jkanime.net/hachimitsu-to-clover-ii/">Hachimitsu to Clover II (Serie) </a>`,
    );

    expect(read(html)?.animes).toMatchObject([
      { slug: "hachimitsu-to-clover", relacion: "Precuela", isPrecuela: true, tipo: "series" },
      { slug: "hachimitsu-to-clover-ii", relacion: "Secuela", isPrecuela: false },
    ]);
  });

  test("sin ninguno, la lista está vacía", () => {
    const html = fixture("anime-corto.html").replaceAll('id="aditional"', "");

    expect(read(html)?.animes).toEqual([]);
  });
});
