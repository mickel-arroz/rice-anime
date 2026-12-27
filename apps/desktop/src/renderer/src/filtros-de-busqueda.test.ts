import type { TipoDeAnime } from "@rice-anime/shared";
import { expect, test } from "vitest";
import {
  countOfFiltrosDeBusqueda,
  type FiltrosDeBusqueda,
  pasaFiltrosDeBusqueda,
  sinFiltrosDeBusqueda,
} from "./filtros-de-busqueda.ts";

const animes: { name: string; tipo?: TipoDeAnime | null; isFollowed: boolean }[] = [
  { name: "serie que sigo", tipo: "series", isFollowed: true },
  { name: "serie", tipo: "series", isFollowed: false },
  { name: "película que sigo", tipo: "movie", isFollowed: true },
  { name: "ova", tipo: "ova", isFollowed: false },
  { name: "tipo desconocido", tipo: null, isFollowed: true },
  { name: "sin tipo", isFollowed: false },
];
const shown = (filtros: Partial<FiltrosDeBusqueda>) =>
  animes
    .filter(({ isFollowed, ...anime }) =>
      pasaFiltrosDeBusqueda({ ...sinFiltrosDeBusqueda, ...filtros }, anime, isFollowed),
    )
    .map(({ name }) => name);

test("sin filtro pasan todos, en su orden", () => {
  expect(shown({})).toEqual(animes.map(({ name }) => name));
});

test("solo los que sigo, o solo los que no", () => {
  expect(shown({ sigo: "following" })).toEqual([
    "serie que sigo",
    "película que sigo",
    "tipo desconocido",
  ]);
  expect(shown({ sigo: "not-following" })).toEqual(["serie", "ova", "sin tipo"]);
});

test("varios Tipos suman, y uno que no se sabe no pasa", () => {
  expect(shown({ tipos: ["movie"] })).toEqual(["película que sigo"]);
  expect(shown({ tipos: ["ova", "movie"] })).toEqual(["película que sigo", "ova"]);
});

test("con un Tipo y si lo sigo, tienen que cumplirse los dos", () => {
  expect(shown({ sigo: "following", tipos: ["series", "ova"] })).toEqual(["serie que sigo"]);
  expect(shown({ sigo: "following", tipos: ["ova"] })).toEqual([]);
});

test("cuenta cada Tipo, y si lo sigo cuando no son todos", () => {
  expect(countOfFiltrosDeBusqueda(sinFiltrosDeBusqueda)).toBe(0);
  expect(countOfFiltrosDeBusqueda({ sigo: "not-following", tipos: [] })).toBe(1);
  expect(countOfFiltrosDeBusqueda({ sigo: "following", tipos: ["ova", "movie"] })).toBe(3);
});
