import type { EstadoDeAnime, TipoDeAnime } from "@rice-anime/shared";
import { expect, test } from "vitest";
import { countOfFiltros, filtrar, sinFiltros, toggled } from "./filtros.ts";

const animes: { title: string; tipo?: TipoDeAnime; estado?: EstadoDeAnime }[] = [
  { title: "Karin", tipo: "series", estado: "airing" },
  { title: "Bleach", tipo: "series", estado: "finished" },
  { title: "Ajin", tipo: "movie", estado: "finished" },
  { title: "Sin tipo", estado: "airing" },
  { title: "Sin estado", tipo: "movie" },
];
const titles = (tipo: TipoDeAnime[], estado: EstadoDeAnime[]) =>
  filtrar(animes, { tipo: new Set(tipo), estado: new Set(estado) }).map(({ title }) => title);

test("varios del mismo grupo suman, y entre Tipo y Estado se cumplen los dos", () => {
  expect(filtrar(animes, sinFiltros)).toEqual(animes);
  expect(titles(["movie"], [])).toEqual(["Ajin", "Sin estado"]);
  expect(titles(["movie", "series"], [])).toEqual(["Karin", "Bleach", "Ajin", "Sin estado"]);
  expect(titles(["movie", "series"], ["finished"])).toEqual(["Bleach", "Ajin"]);
  expect(titles(["ova"], [])).toEqual([]);
});

test("uno del que no se sabe el Tipo o el Estado no pasa un filtro de eso", () => {
  expect(titles([], ["airing"])).toEqual(["Karin", "Sin tipo"]);
  expect(titles([], ["airing", "finished"])).toEqual(["Karin", "Bleach", "Ajin", "Sin tipo"]);
});

test("marcar uno lo añade y volver a marcarlo lo quita, y se cuentan los de los dos grupos", () => {
  const tipo = toggled(toggled(sinFiltros.tipo, "movie"), "ova");
  expect(countOfFiltros({ tipo, estado: toggled(sinFiltros.estado, "airing") })).toBe(3);
  expect([...toggled(tipo, "movie")]).toEqual(["ova"]);
  expect(countOfFiltros(sinFiltros)).toBe(0);
});
