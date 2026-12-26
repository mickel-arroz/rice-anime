import type { FichaRef } from "@rice-anime/shared";
import { expect, test } from "vitest";
import { fichasIn } from "./descargas.ts";

test("las Fichas de un Anime son las mismas desde cualquiera de ellas, o solo la suya", () => {
  const av1: FichaRef = { sitio: "animeav1", slug: "digimon-adventure" };
  const jk: FichaRef = { sitio: "jkanime", slug: "digimon-digital-monsters" };
  const emparejados = [[av1, jk]];
  const episodio = { ...jk, number: 54, title: "Digimon Adventure" };

  expect(fichasIn(emparejados, av1)).toEqual([av1, jk]);
  expect(fichasIn(emparejados, episodio)).toEqual([av1, jk]);
  // El mismo slug en otro Sitio es otra Ficha, y de lo que se le pasa solo quedan sus datos.
  const other = { sitio: "jkanime" as const, slug: "digimon-adventure" };
  expect(fichasIn(emparejados, { ...other, number: 1 } as FichaRef)).toEqual([other]);
});
