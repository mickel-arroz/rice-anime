import { expect, type Page } from "@playwright/test";
import { dayMs, type InicioUpload } from "@rice-anime/shared";
import { type Opened, skipToNextCheck } from "./anime-fixtures.ts";
import { type Alta, coverUrl, inicio, type Publicado, paginaDe } from "./fake-animeav1.ts";
import { answerImages } from "./fixtures.ts";
import { button } from "./pantalla.ts";

/* La sección Animes nuevos del Inicio, y cómo llegan a ella. */

export const seccion = (window: Page) => window.getByRole("region", { name: "Animes nuevos" });
export const cards = (window: Page) =>
  window.getByRole("list", { name: "Animes nuevos" }).getByRole("listitem");
/** La que se acaba de quitar, difuminada. */
export const quitada = (window: Page, title: string) =>
  cards(window).filter({ hasText: `Quitaste ${title}` });
/** Los botones que abren su Detalle, con su nombre. El de una difuminada no cuenta: Playwright no mira `inert`. */
export const titulos = (window: Page) =>
  cards(window)
    .getByRole("button", { name: /^(?!No me interesa:|Deshacer:)/ })
    .and(window.locator(":not([inert])"));
/** El nombre que se ve en cada uno, sin su etiqueta. */
export const nombres = (window: Page) => titulos(window).locator("[title]");
export const noMeInteresa = (window: Page, title: string) =>
  button(window, `No me interesa: ${title}`);
export const deshacer = (window: Page, title: string) => button(window, `Deshacer: ${title}`);

/** AnimeAV1 los añadió, y cada uno tiene ya tantos Episodios. `ultimos`: los que acaba de publicar. */
export function agregar(
  { animeav1 }: Pick<Opened, "animeav1">,
  animes: [Alta, number][],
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

/** Lo que lee otro Dispositivo en el inicio de AnimeAV1 si tiene esos, cada uno con su Episodio 1. */
export const inicioLeido = (animes: Alta[]): InicioUpload => ({
  ultimos: animes.map(({ slug, title }) => ({
    ...{ sitio: "animeav1", slug, title, number: 1, imageUrl: null },
  })),
  nuevos: animes.map(({ id, slug, title, daysAgo }) => ({
    ...{ sitio: "animeav1", slug, title, imageUrl: coverUrl(id) },
    addedAt: new Date(Date.now() - daysAgo * dayMs).toISOString(),
  })),
});

/** Otro Dispositivo completó una Revisión en la que AnimeAV1 tenía esos. */
export async function revisarEnOtro(
  { otherDispositivo }: Pick<Opened, "otherDispositivo">,
  animes: Alta[],
) {
  await otherDispositivo("POST", "/revision/lock/manual");
  await otherDispositivo("PUT", "/revision/inicio", inicioLeido(animes));
  await otherDispositivo("POST", "/revision/end", { result: "completed" });
}

export const seguirEnOtro = (
  { otherDispositivo }: Pick<Opened, "otherDispositivo">,
  { slug }: Pick<Alta, "slug">,
) => otherDispositivo("PUT", `/seguimientos/animeav1/${slug}`, { startEpisodio: 1 });

/** La app, con esos Animes nuevos. Los de `seguidos` ya los sigue el Usuario: no están en la fila. */
export async function abrirConNuevos(opened: Opened, animes: Alta[], seguidos: Alta[] = []) {
  const { animeav1, api, reopenApp } = opened;
  for (const anime of animes) animeav1.otherAnimes[anime.slug] = paginaDe(anime, 1);
  await revisarEnOtro(opened, animes);
  for (const anime of seguidos) await seguirEnOtro(opened, anime);
  api.failing = null;
  const app = await reopenApp();
  const window = await app.firstWindow();
  // Sin esto las pide a AnimeAV1 y, al fallar, se van de la card a mitad del test.
  await answerImages(window);
  await expect(cards(window)).toHaveCount(animes.length - seguidos.length);
  return { app, window };
}
