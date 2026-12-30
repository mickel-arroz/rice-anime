import { animeav1, jkanime } from "@rice-anime/shared";
import { expect, test } from "vitest";
import type { EpisodioApartado } from "../../shared/descargas.ts";
import * as apartados from "./apartados.ts";

const activos = [animeav1, jkanime];
const apartadoInfo = (one: EpisodioApartado) => apartados.apartadoInfo(one, activos);
const apartadoGroups = (all: EpisodioApartado[]) => apartados.apartadoGroups(all, activos);

const enJkanime = { name: "verification", sitio: "jkanime" } as const;
const elegir = { name: "choose", sitio: "jkanime" } as const;
const apartado = (
  slug: string,
  number: number,
  cause: EpisodioApartado["cause"] = enJkanime,
  enPrincipal: EpisodioApartado["enPrincipal"] = "no-episodio",
): EpisodioApartado => ({
  ...{ sitio: "animeav1", slug, title: slug.toUpperCase(), startEpisodio: 1, number },
  ...{ cause, enPrincipal },
});

test("la verificación es un solo grupo para todos, con sus Episodios por Anime", () => {
  const apartados = [apartado("a", 6), apartado("b", 17), apartado("a", 7)];

  expect(apartadoGroups(apartados)).toEqual([
    {
      id: "verification/jkanime",
      title: "jkanime pide una verificación",
      text: "Pásala una vez y siguen solos los 3. En cada Revisión miramos también si ya salieron en AnimeAV1.",
      action: { name: "verify", sitio: "jkanime" },
      animes: [
        { sitio: "animeav1", slug: "a", title: "A", startEpisodio: 1, numbers: [6, 7] },
        { sitio: "animeav1", slug: "b", title: "B", startEpisodio: 1, numbers: [17] },
      ],
    },
  ]);
  expect(apartadoGroups([apartado("a", 6)])).toMatchObject([
    {
      text: "Pásala una vez y sigue solo. En cada Revisión miramos también si ya salió en AnimeAV1.",
    },
  ]);
  expect(apartadoGroups([])).toEqual([]);
});

test("la de cada Sitio es un grupo, según cuál la pide y no de qué Ficha es el Episodio", () => {
  // Hoy AnimeAV1 es libre y no la pide: hace de otro Sitio con verificación.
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
      text: "Pásala una vez y sigue solo.",
      action: { sitio: "animeav1" },
      animes: [{ numbers: [7] }],
    },
  ]);
});

test("elegir la Ficha es un grupo por Anime", () => {
  const groups = apartadoGroups([
    ...[apartado("a", 6, elegir), apartado("b", 1124, elegir)],
    ...[apartado("a", 7, elegir), apartado("a", 8)],
  ]);

  const why = "Hay varios parecidos y no queremos bajar otro Anime.";
  expect(groups).toMatchObject([
    {
      title: "¿Cuál es A en jkanime?",
      text: `${why} Al elegirlo siguen solos sus 2 Episodios.`,
      action: { name: "choose", anime: { sitio: "animeav1", slug: "a", en: "jkanime" } },
      animes: [{ numbers: [6, 7] }],
    },
    {
      title: "¿Cuál es B en jkanime?",
      text: `${why} Al elegirlo sigue solo su Episodio 1124.`,
      animes: [{ numbers: [1124] }],
    },
    { action: { name: "verify" }, animes: [{ numbers: [8] }] },
  ]);
});

test("de uno solo dice qué espera", () => {
  expect(apartadoInfo(apartado("a", 6))).toEqual({
    title: "Espera la verificación de jkanime",
    text: "AnimeAV1 no lo tiene todavía. Al pasarla baja solo, y en cada Revisión miramos si ya salió ahí.",
    action: { name: "verify", sitio: "jkanime" },
  });
  expect(apartadoInfo(apartado("a", 6, enJkanime, "failed")).text).toBe(
    "AnimeAV1 no lo dio. Al pasarla baja solo, y en cada Revisión volvemos a probar ahí.",
  );
  // De un Anime que solo está en jkanime no hay nada que mirar en AnimeAV1.
  const solo = apartado("a", 6, enJkanime, "no-anime");
  expect(apartadoInfo(solo).text).toBe("Al pasarla baja solo.");
  expect(apartadoGroups([solo])).toMatchObject([{ text: "Pásala una vez y sigue solo." }]);
  expect(apartadoInfo(apartado("a", 6, { name: "verification", sitio: "animeav1" }))).toMatchObject(
    {
      title: "Espera la verificación de AnimeAV1",
      text: "Al pasarla baja solo.",
    },
  );
  expect(apartadoInfo(apartado("a", 6, elegir))).toEqual({
    title: "Espera que elijas la Ficha",
    text: "AnimeAV1 no lo tiene, y en jkanime hay varios Animes parecidos.",
    action: { name: "choose", anime: { sitio: "animeav1", slug: "a", title: "A", en: "jkanime" } },
  });
});
