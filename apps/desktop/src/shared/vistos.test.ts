import type { FichaRef, Visto } from "@rice-anime/shared";
import { expect, test } from "vitest";
import { findVisto } from "./vistos.ts";

const enAnimeav1 = (slug: string): FichaRef => ({ sitio: "animeav1", slug });
const enJkanime = (slug: string): FichaRef => ({ sitio: "jkanime", slug });

const visto = (...fichas: [FichaRef, ...FichaRef[]]): Visto => ({
  ...{ ...fichas[0], fichas, title: fichas[0].slug, imageUrl: null },
  ...{ calificacion: 4.5, markedAt: "2026-12-24T12:00:00.000Z" },
});

const karin = visto(enAnimeav1("karin"), enJkanime("karin-tv"));
const bleach = visto(enAnimeav1("bleach"));
const vistos = [bleach, karin];

test("se reconoce por cualquiera de sus Fichas, y el mismo slug en otro Sitio es otro Anime", () => {
  expect(findVisto(vistos, [enAnimeav1("karin")])).toBe(karin);
  expect(findVisto(vistos, [enJkanime("karin-tv")])).toBe(karin);
  expect(findVisto(vistos, [enJkanime("karin")])).toBeUndefined();
});

test("de un Anime con varias Fichas basta con que una sea la de un Visto", () => {
  expect(findVisto(vistos, [enJkanime("bleach-jk"), enAnimeav1("bleach")])).toBe(bleach);
});

test("mientras no se conocen, ninguno lo es", () => {
  expect(findVisto(null, [enAnimeav1("karin")])).toBeUndefined();
});
