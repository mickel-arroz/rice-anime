import { expect, test } from "vitest";
import {
  isVerificationPage,
  PageChangedError,
  readAnime,
  readEpisodioPage,
  readSearch,
  readServidores,
  readUltimosAgregados,
} from "./reader.ts";
import { fixture } from "./testing.ts";

test("lee el slug, el título y la imagen de cada Anime encontrado, en el orden de jkanime", () => {
  const animes = readSearch(fixture("busqueda.html"));

  expect(animes).toHaveLength(22);
  expect(animes[0]).toEqual({
    slug: "one-piece",
    title: "One Piece",
    imageUrl: "https://cdn.jkdesa.com/assets/images/animes/image/one-piece.jpg",
  });
  expect(animes[21]?.title).toMatch(/^Toriko & One Piece & Dragon Ball Z Super Colla/);
});

test("una búsqueda sin Animes devuelve una lista vacía", () => {
  expect(readSearch(fixture("busqueda-sin-resultados.derivada.html"))).toEqual([]);
});

test("si nada se llama así, devuelve los Animes parecidos que sugiere jkanime", () => {
  const animes = readSearch(fixture("busqueda-aproximada.html"));

  expect(animes.map(({ title }) => title)).toEqual(["Kamichama Karin", "Karin"]);
});

test.each([
  ["una página sin la lista de resultados", fixture("no-encontrada.html")],
  ["resultados con otra estructura", fixture("busqueda.html").replaceAll("<h5>", "<h6>")],
  ["una página vacía", ""],
])("no confunde con una búsqueda vacía %s", (_case, html) => {
  expect(() => readSearch(html)).toThrow(PageChangedError);
});

test("descarta los resultados de otros sitios y las imágenes que no son de jkanime", () => {
  const html = fixture("busqueda-aproximada.html")
    .replaceAll("https://jkanime.net/karin/", "https://otro-sitio.example/karin/")
    .replaceAll("https://cdn.jkdesa.com/", "https://otro-sitio.example/");

  expect(readSearch(html)).toEqual([
    { slug: "kamichama-karin", title: "Kamichama Karin", imageUrl: null },
  ]);
});

test("lee los Últimos agregados en el orden de la página, con la imagen de cada Episodio", () => {
  const ultimos = readUltimosAgregados(fixture("inicio.html"));

  const video = "https://cdn.jkdesa.com/assets/images/animes/video/image";
  expect(ultimos.slice(0, 2)).toEqual([
    {
      slug: "kikansha-no-mahou-wa-tokubetsu-desu-2nd-season",
      title: "Kikansha no Mahou wa Tokubetsu desu 2nd Season",
      number: 12,
      imageUrl: `${video}/jkvideo_f4cf5aea12df557d8b8556d63edfc6e1.jpg`,
    },
    {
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

test.each([
  ["otra página", fixture("no-encontrada.html")],
  ["una página vacía", ""],
  ["la lista vacía", fixture("inicio.html").replace(/<div class="card ml-2.*?<\/a>/gs, "")],
  ["los títulos en otro sitio", fixture("inicio.html").replaceAll("card-title", "otro")],
  [
    "solo Episodios de otro sitio",
    fixture("inicio.html").replaceAll("//jkanime.net", "//x.example"),
  ],
])("no confunde con unos Últimos agregados vacíos %s", (_case, html) => {
  expect(() => readUltimosAgregados(html)).toThrow(PageChangedError);
});

test("reconoce la página de la Verificación anti-bots", () => {
  expect(isVerificationPage({ status: 403, html: fixture("verificacion.html") })).toBe(true);
});

test.each([
  ["inicio.html", 200],
  ["busqueda.html", 200],
  ["busqueda-aproximada.html", 200],
  ["anime-corto.html", 200],
  ["anime-largo.html", 200],
  ["no-encontrada.html", 404],
])("no confunde %s con la Verificación anti-bots", (name, status) => {
  expect(isVerificationPage({ status, html: fixture(name) })).toBe(false);
});

test("una página normal con scripts de Cloudflare no es la Verificación anti-bots", () => {
  const scripts =
    '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js"></script>' +
    '<script src="/cdn-cgi/challenge-platform/scripts/jsd/main.js"></script></body>';
  const html = fixture("busqueda.html").replace("</body>", scripts);

  expect(isVerificationPage({ status: 200, html })).toBe(false);
  expect(isVerificationPage({ status: 403, html })).toBe(false);
});

test("lee los metadatos de un Anime del cuerpo de su página, no del título para buscadores", () => {
  const anime = readAnime({ status: 200, html: fixture("anime-corto.html") });

  expect(anime).toEqual({
    title: "Kikansha no Mahou wa Tokubetsu desu 2nd Season",
    imageUrl:
      "https://cdn.jkdesa.com/assets/images/animes/image/kikansha-no-mahou-wa-tokubetsu-desu-2nd-season.jpg",
    description: "Segunda temporada de Kikansha no Mahou wa Tokubetsu desu",
    list: { id: "4956", token: "token-de-prueba" },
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

test("un Anime que no existe no es una página cambiada", () => {
  expect(readAnime({ status: 404, html: fixture("no-encontrada.html") })).toBeNull();
});

test.each([
  ["sin el bloque del Anime", fixture("inicio.html")],
  ["sin título", fixture("anime-corto.html").replace(/<h3>Kikansha.*?<\/h3>/, "")],
  ["sin la lista de Episodios", fixture("anime-corto.html").replaceAll("/ajax/episodes/", "/x/")],
  ["sin el token", fixture("anime-corto.html").replace('name="csrf-token"', 'name="otro"')],
])("no entiende una página de Anime %s", (_case, html) => {
  expect(() => readAnime({ status: 200, html })).toThrow(PageChangedError);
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

test("un Episodio sin Servidores de video da una lista vacía, y también uno que jkanime no tiene", () => {
  const html = "<script>var video = []; var servers = [];</script>";

  expect(readServidores(episodio(html))).toEqual([]);
  expect(readServidores({ status: 404, html: fixture("no-encontrada.html") })).toEqual([]);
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

test.each([
  ["no trae la lista", fixture("anime-corto.html")],
  ["la trae con otra forma", '<script>var servers = [{"nombre":"VOE"}];</script>'],
  ["la trae sin cerrar", "<script>var servers = [</script>"],
])("avisa que jkanime cambió si la página de un Episodio %s", (_case, html) => {
  expect(() => readServidores(episodio(html))).toThrow(PageChangedError);
});
