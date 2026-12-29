import type { Visto } from "@rice-anime/shared";
import { expect, test } from "vitest";
import { ultimosMarcados } from "./orden-de-vistos.ts";

/** Marcado ese día de diciembre. */
const marcado = (slug: string, day: string): Visto => {
  const ficha = { sitio: "animeav1", slug } as const;
  return {
    ...{ ...ficha, fichas: [ficha], title: slug, imageUrl: null, calificacion: 4 },
    markedAt: `2026-12-${day}T10:00:00.000Z`,
  };
};
const slugs = (vistos: Visto[]) => ultimosMarcados(vistos).map(({ slug }) => slug);

test("los últimos marcados van primero, lleguen como lleguen", () => {
  const vistos = [marcado("karin", "05"), marcado("bleach", "20"), marcado("toriko", "12")];
  expect(slugs(vistos)).toEqual(["bleach", "toriko", "karin"]);
});

test("los que se marcaron a la vez tienen siempre el mismo orden", () => {
  const vistos = [marcado("toriko", "05"), marcado("bleach", "05"), marcado("karin", "05")];
  expect(slugs(vistos)).toEqual(["bleach", "karin", "toriko"]);
  expect(slugs(vistos.toReversed())).toEqual(["bleach", "karin", "toriko"]);
});
