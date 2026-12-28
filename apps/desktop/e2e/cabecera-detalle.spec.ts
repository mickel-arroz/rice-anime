import { expect, type Page } from "@playwright/test";
import { card, test } from "./anime-fixtures.ts";
import { encontrados, onePiece } from "./fake-animeav1.ts";
import { button, search } from "./pantalla.ts";

/* Lo de arriba del Detalle: la portada, el título, los géneros y la descripción. */

const detalle = (window: Page) => window.getByRole("dialog");
const generos = (window: Page) =>
  detalle(window).getByRole("list", { name: "Géneros" }).getByRole("listitem");

/** Las líneas de la descripción, y la portada. */
const lineas = (window: Page) =>
  detalle(window)
    .getByText("Había una vez")
    .evaluate((text) => {
      const range = document.createRange();
      range.selectNodeContents(text);
      const cover = text.parentElement?.firstElementChild?.getBoundingClientRect();
      if (!cover) throw new Error("Sin portada");
      const lines = [...range.getClientRects()].map(({ left, top }) => ({ left, top }));
      return { lines, cover: cover.toJSON() as DOMRect };
    });

test.describe("en AnimeAV1", () => {
  test.use({ failingAtOpen: "POST /revision/lock", searchedAtOpen: false });

  test("salen los géneros, y una descripción larga rodea la portada", async ({ opened }) => {
    const { animeav1, window } = opened;
    const synopsis = "Había una vez un faro que contaba historias. ".repeat(20).trim();
    const page = onePiece(12);
    animeav1.result = encontrados([
      { id: 197, slug: "one-piece", title: "One Piece", tipo: "TV Anime" },
    ]);
    animeav1.anime = {
      ...page,
      html: page.html.replace(/synopsis:"(?:[^"\\]|\\.)*"/, `synopsis:"${synopsis}"`),
    };
    const { promise, resolve } = Promise.withResolvers<void>();
    animeav1.heldAnime = promise;
    await search(window, "one piece");
    await button(window, "One Piece").click();
    await expect(detalle(window)).toBeVisible();
    await expect(generos(window)).toHaveCount(0);

    resolve();
    await expect(generos(window)).toHaveText(["Acción", "Aventura", "Fantasía", "Shounen"]);
    for (const width of [1100, 700]) {
      await window.setViewportSize({ width, height: 900 });
      const { lines, cover } = await lineas(window);
      expect([cover.width, cover.height].map(Math.round)).toEqual([177, 252]);
      const beside = lines.filter(({ top }) => top < cover.bottom);
      const below = lines.filter(({ top }) => top > cover.bottom + 12);
      expect([beside.length, below.length].every((count) => count > 1)).toBe(true);
      expect(beside.every(({ left }) => left > cover.right)).toBe(true);
      expect(below.every(({ left }) => Math.abs(left - cover.left) < 1)).toBe(true);
    }
  });
});

test("en jkanime también salen los géneros", async ({ opened: { window } }) => {
  await card(window).click();

  await expect(generos(window)).toHaveText([
    ...["Acción", "Aventura", "Comedia", "Fantasía", "Shounen", "Super Poderes"],
  ]);
});

test("el Detalle ocupa el 40 % de una ventana ancha, y en las demás lo que necesita", async ({
  opened: { window },
}) => {
  await card(window).click();

  for (const [width, expected] of [
    [2560, 1024],
    [1920, 768],
    [1100, 680],
    [700, 644],
  ] as const) {
    await window.setViewportSize({ width, height: 900 });
    const box = await detalle(window).evaluate((panel) => panel.getBoundingClientRect().width);
    expect(box).toBeCloseTo(expected, 0);
  }
});
