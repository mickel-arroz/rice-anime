import { estadoDeAnime, tipoDeAnime } from "@rice-anime/shared";
import { expect, test } from "vitest";
import { etiquetasDe } from "./etiquetas.ts";

const texts = (anime: Parameters<typeof etiquetasDe>[0]) =>
  etiquetasDe(anime).map(({ text }) => text);

test("primero su estado, después su tipo, y al final en qué Sitio está, si es el único", () => {
  const solo = { sitio: "jkanime", isSoloEnRespaldo: true } as const;
  expect(texts({ tipo: "ova", estado: "airing", ...solo })).toEqual([
    "En emisión",
    "OVA",
    "Solo en jkanime",
  ]);
  expect(texts({ sitio: "animeav1", isSoloEnRespaldo: true })).toEqual(["Solo en AnimeAV1"]);
});

test("si no tiene ningún Sitio disponible va antes que todo, en ámbar", () => {
  expect(etiquetasDe({ estado: "airing", tipo: "ona", isSinSitio: true })).toEqual([
    { text: "Sin sitio disponible", tone: "alert" },
    { text: "En emisión", tone: "airing" },
    { text: "ONA", tone: "quiet" },
  ]);
  expect(texts({ tipo: "ona", isSinSitio: false })).toEqual(["ONA"]);
});

test("el tipo es tranquilo, salvo donde se pida destacarlo", () => {
  expect(etiquetasDe({ tipo: "ona" })).toEqual([{ text: "ONA", tone: "quiet" }]);
  expect(etiquetasDe({ tipo: "ona" }, "accent")).toEqual([{ text: "ONA", tone: "accent" }]);
});

test("lo que no se sabe no lleva etiqueta", () => {
  expect(texts({ isSoloEnRespaldo: false })).toEqual([]);
  expect(texts({ tipo: "movie" })).toEqual(["Película"]);
  expect(texts({ estado: "finished" })).toEqual(["Finalizado"]);
});

test("cada estado y cada tipo se distinguen por su texto", () => {
  const all = [
    ...estadoDeAnime.options.map((estado) => texts({ estado })),
    ...tipoDeAnime.options.map((tipo) => texts({ tipo })),
  ].flat();
  expect(all).toEqual(["En emisión", "Finalizado", "Serie", "Película", "OVA", "ONA", "Especial"]);
});
