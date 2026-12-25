import { expect, type Page } from "@playwright/test";
import { type Opened, skipToNextCheck } from "./anime-fixtures.ts";
import { type AnimeAgregado, inicio, type Publicado, paginaDe } from "./fake-animeav1.ts";

/* La sección Animes nuevos del Inicio, y cómo llegan a ella. */

export const seccion = (window: Page) => window.getByRole("region", { name: "Animes nuevos" });
export const cards = (window: Page) =>
  window.getByRole("list", { name: "Animes nuevos" }).getByRole("listitem");

/** El nombre de cada uno, sin sus etiquetas. */
export const titulos = (window: Page) => cards(window).getByRole("button").locator("[title]");

/** AnimeAV1 los añadió, y cada uno tiene ya tantos Episodios. `ultimos`: los que acaba de publicar. */
export function agregar(
  { animeav1 }: Pick<Opened, "animeav1">,
  animes: [AnimeAgregado, number][],
  ultimos: Publicado[] = [],
) {
  animeav1.home = inicio(
    animes.map(([anime]) => anime),
    ultimos,
  );
  for (const [anime, last] of animes) animeav1.otherAnimes[anime.slug] = paginaDe(anime, last);
}

/** La app hace una Revisión entera. */
export async function revisar({ api, app }: Pick<Opened, "api" | "app">) {
  const ends = () => api.requests.filter((one) => one === "POST /revision/end").length;
  const before = ends();
  api.failing = null;
  const restoreClock = await skipToNextCheck(app);
  await expect.poll(ends, { timeout: 60_000 }).toBe(before + 1);
  await restoreClock();
}
