import type { FichaDeAnime, FichasDeAnime, SitioId } from "@rice-anime/shared";
import { expect, test } from "vitest";
import { atrasoNotice } from "./atraso.ts";

const now = new Date(2026, 11, 24, 21, 0);
const ficha = { slug: "karin", title: "Karin", imageUrl: null, isListed: true, episodios: null };
const con = (
  estado: FichaDeAnime["estado"],
  atraso: FichasDeAnime["atraso"] = {
    number: 9,
    expectedAt: new Date(2026, 11, 21, 17).toISOString(),
  },
): FichasDeAnime => ({
  sitios: [
    { sitio: "animeav1", estado: "own", ficha },
    { sitio: "jkanime", estado, ficha: estado === "paired" ? ficha : null },
  ],
  episodios: [],
  atraso,
});
const sinNinguno = () => false;
const esperabamos = "Esperábamos el Episodio 9 el 21 dic y todavía no lo tiene.";

test.each<[FichaDeAnime["estado"], string, SitioId | null]>([
  ["paired", "En cada Revisión lo buscamos también en jkanime.", null],
  ["pending", "En cada Revisión lo buscamos también en jkanime.", null],
  ["unclear", "Elige cuál es en jkanime y lo buscamos también ahí.", "jkanime"],
  ["missing", "En jkanime no encontramos este Anime.", null],
  ["none", "Dijiste que este Anime no está en jkanime.", null],
])("un Anime atrasado, con su Ficha de jkanime en “%s”", (estado, more, porElegir) => {
  expect(atrasoNotice(con(estado), sinNinguno, now)).toEqual({
    title: "AnimeAV1 va atrasado con este Anime",
    text: `${esperabamos} ${more}`,
    porElegir,
  });
});

test("de otro año dice cuál", () => {
  const expectedAt = new Date(2025, 11, 21, 17).toISOString();
  const { text } = atrasoNotice(con("paired", { number: 9, expectedAt }), sinNinguno, now) ?? {};
  expect(text).toContain("el 21 dic 2025 y todavía");
});

test("el que se saltó no tenía fecha", () => {
  const saltado = con("paired", { number: 7, expectedAt: null });
  expect(atrasoNotice(saltado, sinNinguno, now)?.text).toBe(
    "Se saltó el Episodio 7: ya tiene el siguiente. En cada Revisión lo buscamos también en jkanime.",
  );
});

test("no se dice nada si va al día, ni si el Episodio ya está en su otra Ficha", () => {
  expect(atrasoNotice({ ...con("paired"), atraso: undefined }, sinNinguno, now)).toBeNull();
  expect(atrasoNotice(con("paired"), (number) => number === 9, now)).toBeNull();
});
