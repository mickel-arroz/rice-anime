import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { isVerificationPage, PageChangedError, readSearch } from "./reader.ts";

const fixture = (name: string) => readFileSync(join(import.meta.dirname, "fixtures", name), "utf8");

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
