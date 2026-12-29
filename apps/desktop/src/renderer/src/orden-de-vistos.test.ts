import type { Visto } from "@rice-anime/shared";
import { expect, test } from "vitest";
import type { OrdenDeVistos } from "../../shared/vistos.ts";
import { ordenarVistos } from "./orden-de-vistos.ts";

/** Marcado ese día de diciembre. */
const marcado = (slug: string, day: string, more: Partial<Visto> = {}): Visto => {
  const ficha = { sitio: "animeav1", slug } as const;
  return {
    ...{ ...ficha, fichas: [ficha], title: slug, imageUrl: null, calificacion: 4 },
    markedAt: `2026-12-${day}T10:00:00.000Z`,
    ...more,
  };
};
const slugs = (vistos: Visto[], orden: OrdenDeVistos = "marked") =>
  ordenarVistos(vistos, orden).map(({ slug }) => slug);

test("los últimos marcados van primero, lleguen como lleguen", () => {
  const vistos = [marcado("karin", "05"), marcado("bleach", "20"), marcado("toriko", "12")];
  expect(slugs(vistos)).toEqual(["bleach", "toriko", "karin"]);
});

test("los que se marcaron a la vez tienen siempre el mismo orden", () => {
  const vistos = [marcado("toriko", "05"), marcado("bleach", "05"), marcado("karin", "05")];
  expect(slugs(vistos)).toEqual(["bleach", "karin", "toriko"]);
  expect(slugs(vistos.toReversed())).toEqual(["bleach", "karin", "toriko"]);
});

test("los mejor calificados van primero, y los empates, por nombre", () => {
  const vistos = [
    marcado("a", "20", { title: "Toriko", calificacion: 4.5 }),
    marcado("b", "05", { title: "Karin", calificacion: 5 }),
    marcado("c", "12", { title: "Ajin", calificacion: 4.5 }),
    marcado("d", "25", { title: "Bleach", calificacion: 1 }),
  ];
  expect(slugs(vistos, "rated")).toEqual(["b", "c", "a", "d"]);
  expect(slugs(vistos.toReversed(), "rated")).toEqual(["b", "c", "a", "d"]);
});

test("por nombre siguen las reglas del español: la ñ tras la n, y sin mirar tildes ni mayúsculas", () => {
  const vistos = ["Oban", "élite", "Ñandú", "Nube", "Eureka", "ajin"].map((title) =>
    marcado(title, "05"),
  );
  expect(slugs(vistos, "az")).toEqual(["ajin", "élite", "Eureka", "Nube", "Ñandú", "Oban"]);
});

test("los que se llaman y se calificaron igual tienen siempre el mismo orden", () => {
  const vistos = [
    marcado("ranma-2", "20", { title: "Ranma" }),
    marcado("ranma-1", "05", { title: "Ranma" }),
  ];
  for (const orden of ["rated", "az"] as const) {
    expect(slugs(vistos, orden)).toEqual(["ranma-1", "ranma-2"]);
    expect(slugs(vistos.toReversed(), orden)).toEqual(["ranma-1", "ranma-2"]);
  }
});
