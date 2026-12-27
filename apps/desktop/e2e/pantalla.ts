import type { Locator, Page } from "@playwright/test";

/** Lo que el Usuario ve y hace en la ventana, igual en muchos tests. */

/** Busca en AnimeAV1, como el Usuario. */
export const search = async (window: Page, text: string) => {
  await window.getByRole("searchbox", { name: "Buscar un Anime" }).fill(text);
  await window.getByRole("button", { name: "Buscar", exact: true }).click();
};
/** Busca en AnimeAV1 y, cuando responde, en jkanime. */
export const searchInJkanime = async (window: Page, text: string) => {
  await search(window, text);
  await window.getByRole("button", { name: "Buscar en jkanime" }).click();
};
export const results = (window: Page) =>
  window.getByRole("list", { name: "Resultados" }).getByRole("listitem");

export const button = (window: Page, name: string) =>
  window.getByRole("button", { name, exact: true });

/** Dónde está y cuánto mide. Con la pantalla ampliada, Chromium da 100,000004 px por 100. */
export async function boxOf(one: Locator) {
  const box = await one.boundingBox();
  if (!box) throw new Error("No está a la vista");
  const round = (value: number) => Math.round(value * 100) / 100;
  return {
    ...{ x: round(box.x), y: round(box.y) },
    ...{ width: round(box.width), height: round(box.height) },
  };
}

/** El aviso de la franja. */
export const strip = (window: Page) => window.getByRole("status").first();

/** El pie, con la Descarga en curso. */
export const dock = (window: Page) => window.getByRole("region", { name: "Descargas" });

/** Los apartados, en Descargas. */
export const teEsperan = (window: Page) => window.getByRole("region", { name: "Te esperan" });

/** El tablero por Anime, en Descargas. */
export const board = (window: Page) => window.getByRole("region", { name: "Por Anime" });
export const casillas = (window: Page) => board(window).getByRole("button", { name: /^Episodio / });

/** Las dos opciones al elegir desde cuándo se sigue un Anime. */
export const soloNuevos = (window: Page) => window.getByRole("radio", { name: "Solo los nuevos" });
export const desdeUno = (window: Page) => window.getByRole("radio", { name: /^Desde un Episodio/ });

/** Los tramos de un Anime largo, en su Detalle. */
export const tramo = (window: Page) =>
  window.getByRole("button", { name: /^Tramo de Episodios: / });
export const chooseTramo = async (window: Page, name: string) => {
  await tramo(window).click();
  await window.getByRole("menuitemradio", { name, exact: true }).click();
};
