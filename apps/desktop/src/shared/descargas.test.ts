import { animeav1, type FichaRef, jkanime } from "@rice-anime/shared";
import { expect, test } from "vitest";
import { fichasIn } from "./descargas.ts";

test("las Fichas de un Anime son las mismas desde cualquiera de ellas, o solo la suya", () => {
  const av1: FichaRef = { sitio: "animeav1", slug: "digimon-adventure" };
  const jk: FichaRef = { sitio: "jkanime", slug: "digimon-digital-monsters" };
  const activos = [animeav1, jkanime];
  const emparejados = [[av1, jk]];
  const episodio = { ...jk, number: 54, title: "Digimon Adventure" };

  expect(fichasIn(emparejados, av1, activos)).toEqual([av1, jk]);
  expect(fichasIn(emparejados, episodio, activos)).toEqual([av1, jk]);
  // El mismo slug en otro Sitio es otra Ficha, y de lo que se le pasa solo quedan sus datos.
  const other = { sitio: "jkanime" as const, slug: "digimon-adventure" };
  expect(fichasIn(emparejados, { ...other, number: 1 } as FichaRef, activos)).toEqual([other]);
});
