import { expect, test } from "vitest";
import type { EpisodioApartado } from "../../shared/descargas.ts";
import { apartadoGroups, apartadoInfo } from "./apartados.ts";

const enJkanime = { name: "verification", sitio: "jkanime" } as const;
const apartado = (
  slug: string,
  number: number,
  cause: EpisodioApartado["cause"] = enJkanime,
): EpisodioApartado => ({
  ...{ sitio: "jkanime", slug, title: slug.toUpperCase(), startEpisodio: 1, number },
  cause,
});

test("la verificación es un solo grupo para todos, con sus Episodios por Anime", () => {
  const apartados = [apartado("a", 6), apartado("b", 17), apartado("a", 7)];

  expect(apartadoGroups(apartados)).toEqual([
    {
      id: "verification/jkanime",
      title: "jkanime pide una verificación",
      text: "Pásala una vez y siguen solos los 3.",
      action: { name: "verify", sitio: "jkanime" },
      animes: [
        { sitio: "jkanime", slug: "a", title: "A", startEpisodio: 1, numbers: [6, 7] },
        { sitio: "jkanime", slug: "b", title: "B", startEpisodio: 1, numbers: [17] },
      ],
    },
  ]);
  expect(apartadoGroups([apartado("a", 6)])).toMatchObject([
    { text: "Pásala una vez y sigue solo." },
  ]);
  expect(apartadoGroups([])).toEqual([]);
});

test("la de cada Sitio es un grupo, según cuál la pide y no de qué Ficha es el Episodio", () => {
  const enAnimeAV1 = { name: "verification", sitio: "animeav1" } as const;
  const groups = apartadoGroups([apartado("a", 6), apartado("a", 7, enAnimeAV1)]);

  expect(groups).toMatchObject([
    {
      title: "jkanime pide una verificación",
      action: { sitio: "jkanime" },
      animes: [{ numbers: [6] }],
    },
    {
      title: "AnimeAV1 pide una verificación",
      action: { sitio: "animeav1" },
      animes: [{ numbers: [7] }],
    },
  ]);
});

test("de uno solo dice qué espera", () => {
  expect(apartadoInfo(enJkanime)).toEqual({
    title: "Espera la verificación de jkanime",
    text: "Al pasarla baja solo.",
    action: { name: "verify", sitio: "jkanime" },
  });
});
