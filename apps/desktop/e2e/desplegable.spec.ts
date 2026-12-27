import { expect, type Locator, type Page } from "@playwright/test";
import { card, episodios, type Opened, panel, test } from "./anime-fixtures.ts";
import { busqueda, onePiece } from "./fake-animeav1.ts";
import { search, tramo } from "./pantalla.ts";

test.use({ searchedAtOpen: false });

const tramos = (window: Page) => window.getByRole("menu", { name: "Tramo de Episodios" });
const opcion = (window: Page, name: string) =>
  tramos(window).getByRole("menuitemradio", { name, exact: true });

/** Si se ve entero en el otro o, sin otro, en la ventana. `toBeInViewport` falla dentro de dos columnas. */
async function isInside(inner: Locator, outer: Locator | null) {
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

/** Abre el Detalle de One Piece, con esa cantidad de Episodios. */
async function openLargo({ animeav1, window }: Opened, count: number) {
  animeav1.result = busqueda(1);
  animeav1.anime = onePiece(count);
  await search(window, "one piece");
  await card(window).click();
  await expect(tramo(window)).toBeVisible();
}

test("el tramo se elige con el teclado, y el lector de pantalla sabe cuál está puesto", async ({
  opened,
}) => {
  const { window } = opened;
  await openLargo(opened, 1180);
  await expect(tramo(window)).toHaveAccessibleName("Tramo de Episodios: 1101 a 1180");
  await expect(tramo(window)).toHaveAttribute("aria-haspopup", "menu");
  await expect(tramo(window)).toHaveAttribute("aria-expanded", "false");

  await tramo(window).focus();
  await window.keyboard.press("Enter");
  await expect(tramo(window)).toHaveAttribute("aria-expanded", "true");
  await expect(opcion(window, "1101 a 1180")).toBeFocused();
  await expect(opcion(window, "1101 a 1180")).toBeChecked();
  await expect(opcion(window, "1 a 100")).not.toBeChecked();

  // Desde el último, sigue por el primero.
  await window.keyboard.press("ArrowDown");
  await expect(opcion(window, "1 a 100")).toBeFocused();
  await window.keyboard.press("ArrowDown");
  await expect(opcion(window, "101 a 200")).toBeFocused();
  await window.keyboard.press("ArrowUp");
  await window.keyboard.press("ArrowUp");
  await expect(opcion(window, "1101 a 1180")).toBeFocused();
  await window.keyboard.press("Home");
  await expect(opcion(window, "1 a 100")).toBeFocused();
  // El que tiene al lado, en la otra columna.
  await window.keyboard.press("ArrowRight");
  await expect(opcion(window, "601 a 700")).toBeFocused();
  await window.keyboard.press("ArrowLeft");
  await expect(opcion(window, "1 a 100")).toBeFocused();
  await window.keyboard.press("End");
  await expect(opcion(window, "1101 a 1180")).toBeFocused();
  // Escribir el principio de una lleva a ella.
  await window.keyboard.type("30");
  await expect(opcion(window, "301 a 400")).toBeFocused();

  await window.keyboard.press("Enter");
  await expect(tramos(window)).toHaveCount(0);
  await expect(tramo(window)).toBeFocused();
  await expect(tramo(window)).toHaveAccessibleName("Tramo de Episodios: 301 a 400");
  await expect(episodios(window).first()).toContainText("301");

  // Cerrado, la flecha y escribir también lo abren.
  await window.keyboard.press("ArrowDown");
  await expect(opcion(window, "301 a 400")).toBeFocused();
  await window.keyboard.press("Escape");
  await window.keyboard.type("5");
  await expect(opcion(window, "501 a 600")).toBeFocused();
  await window.keyboard.press("Space");
  await expect(episodios(window).first()).toContainText("501");
});

test("se cierra con Escape, pulsando fuera o al salir, sin cerrar el Detalle", async ({
  opened,
}) => {
  const { window } = opened;
  await openLargo(opened, 1180);

  await tramo(window).click();
  await expect(opcion(window, "1101 a 1180")).toBeFocused();
  await window.keyboard.press("Escape");
  await expect(tramos(window)).toHaveCount(0);
  await expect(tramo(window)).toBeFocused();
  await expect(panel(window)).toBeVisible();

  // Su botón también lo cierra.
  await tramo(window).click();
  await tramo(window).click();
  await expect(tramos(window)).toHaveCount(0);
  await expect(tramo(window)).toBeFocused();

  // Al pulsar algo que no recibe el foco, vuelve al botón.
  await tramo(window).click();
  await panel(window).getByRole("heading", { name: "One Piece" }).click();
  await expect(tramos(window)).toHaveCount(0);
  await expect(tramo(window)).toBeFocused();
  await expect(panel(window)).toBeVisible();

  // Lo que sí lo recibe, se lo queda.
  await tramo(window).click();
  await episodios(window).first().getByRole("button").click();
  await expect(tramos(window)).toHaveCount(0);
  await expect(episodios(window).first().getByRole("button")).toBeFocused();

  // Tab sigue desde el botón.
  await tramo(window).click();
  await expect(opcion(window, "1101 a 1180")).toBeFocused();
  await window.keyboard.press("Tab");
  await expect(tramos(window)).toHaveCount(0);
  await expect(tramo(window)).not.toBeFocused();
  await window.keyboard.press("Shift+Tab");
  await expect(tramo(window)).toBeFocused();

  await window.keyboard.press("Escape");
  await expect(panel(window)).toHaveCount(0);
});

test("con muchos tramos cabe entero en cualquier ventana", async ({ opened }) => {
  const { window } = opened;
  await openLargo(opened, 6000);

  for (const [width, height] of [
    [1100, 720],
    [520, 480],
    [1000, 300],
  ] as const) {
    await window.setViewportSize({ width, height });
    await tramo(window).click();
    const popover = tramos(window).locator("..");
    await expect.poll(() => isInside(popover, null)).toBe(true);
    await expect.poll(() => isInside(opcion(window, "5901 a 6000"), popover)).toBe(true);
    await window.keyboard.press("Home");
    await expect.poll(() => isInside(opcion(window, "1 a 100"), popover)).toBe(true);
    await window.keyboard.press("Escape");
  }
});
