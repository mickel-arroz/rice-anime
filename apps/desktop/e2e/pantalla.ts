import { expect, type Locator, type Page } from "@playwright/test";
import { home } from "./fixtures.ts";

/** Lo que el Usuario ve y hace en la ventana, igual en muchos tests. */

/** Busca en AnimeAV1, como el Usuario. */
export const search = async (window: Page, text: string) => {
  await window.getByRole("searchbox", { name: "Buscar un Anime" }).fill(text);
  await window.getByRole("button", { name: "Buscar", exact: true }).click();
};
/** Busca en AnimeAV1 y, cuando responde, sigue en jkanime. */
export const searchInJkanime = async (window: Page, text: string) => {
  await search(window, text);
  await otrosSitios(window).click();
};
/** Sigue la búsqueda por los Sitios que faltan. */
export const otrosSitios = (window: Page) =>
  window.getByRole("button", { name: "Buscar en otros sitios" });
/** Los Sitios de la búsqueda, por orden, con lo que dio cada uno. */
export const recorrido = (window: Page) =>
  window.getByRole("list", { name: "Sitios, por orden" }).getByRole("listitem");
/** El que se ve. */
export const sitioQueSeVe = (window: Page) => recorrido(window).locator("[aria-current]");
/** Vuelve a los resultados de uno ya visto. */
export const viewSitio = (window: Page, name: string) =>
  recorrido(window).getByRole("button", { name }).click();
export const results = (window: Page) =>
  window.getByRole("list", { name: "Resultados" }).getByRole("listitem");

/** Las cards de "Estoy viendo". */
export const cards = (window: Page) => home(window).getByRole("listitem").getByRole("button");
export const cardOf = (window: Page, title: string) =>
  cards(window).filter({ has: window.getByTitle(title.trim(), { exact: true }) });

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

/** El panel ya terminó de entrar. */
export const entered = (panel: Locator) =>
  panel.evaluate((dialog) =>
    Promise.all(dialog.getAnimations().map(({ finished }) => finished)).then(() => {}),
  );

/** Si se ve entero en el otro o, sin otro, en la ventana. `toBeInViewport` falla dentro de dos columnas. */
export async function isInside(inner: Locator, outer: Locator | null) {
  const box = await inner.boundingBox();
  const size = await inner.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  const frame = outer ? await outer.boundingBox() : { x: 0, y: 0, ...size };
  if (!box || !frame) return false;
  return (
    box.x >= frame.x &&
    box.y >= frame.y &&
    box.x + box.width <= frame.x + frame.width &&
    box.y + box.height <= frame.y + frame.height
  );
}

/**
 * Que un desplegable quepa en cualquier ventana: entero en ella, y con sus filas al alcance del teclado. Cada fila
 * mide 44 px de alto o más. `open` lo abre.
 */
export async function expectMenuFits(window: Page, menu: Locator, open: () => Promise<void>) {
  for (const [width, height] of [
    [1100, 720],
    [520, 480],
    [1000, 300],
  ] as const) {
    await window.setViewportSize({ width, height });
    await open();
    const popover = menu.locator("..");
    await expect.poll(() => isInside(popover, null)).toBe(true);
    const items = menu.locator("[role^=menuitem]");
    for (const [key, item] of [
      ["End", items.last()],
      ["Home", items.first()],
    ] as const) {
      await window.keyboard.press(key);
      await expect(item).toBeFocused();
      await expect.poll(() => isInside(item, popover)).toBe(true);
    }
    for (const item of await items.all()) {
      expect((await boxOf(item)).height).toBeGreaterThanOrEqual(44);
    }
    await window.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
  }
}

/** El panel de Ajustes. */
export const ajustes = (window: Page) => window.getByRole("dialog", { name: "Ajustes" });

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
