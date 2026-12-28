import { expect, type Locator, type Page } from "@playwright/test";
import { card, episodios, follow, panel, test } from "./anime-fixtures.ts";
import { textosQueNoSeLeen } from "./contraste.ts";
import { encontrados, onePiece } from "./fake-animeav1.ts";
import { setTheme } from "./fixtures.ts";
import { button, expectMenuFits, results, search } from "./pantalla.ts";

test.use({ searchedAtOpen: false });

const animes = [
  { id: 197, slug: "one-piece", title: "One Piece", tipo: "TV Anime" },
  { id: 2, slug: "faro", title: "Faro de Sal", tipo: "Película" },
  { id: 3, slug: "bruma", title: "Bruma", tipo: "OVA" },
  { id: 4, slug: "coro", title: "Coro de Grillos", tipo: "TV Anime" },
  { id: 5, slug: "raro", title: "Raro", tipo: "Corto" },
];

const filtrar = (window: Page) => window.getByRole("button", { name: /^Filtrar/ });
const menu = (window: Page) => window.getByRole("menu", { name: "Filtrar" });
const tipo = (window: Page, name: string) =>
  menu(window).getByRole("menuitemcheckbox", { name, exact: true });
const sigo = (window: Page, name: string) =>
  menu(window).getByRole("menuitemradio", { name, exact: true });
const quitar = (window: Page) => menu(window).getByRole("menuitem", { name: "Quitar filtros" });
const titles = (window: Page) => results(window).getByRole("button");
/** Cuántos resultados hay, para un lector de pantalla. */
const count = (window: Page) => window.getByRole("main").getByRole("status");
/** El punto que avisa de un filtro puesto. */
const dot = (window: Page) => filtrar(window).locator("span");

const sizeOf = async (one: Locator) => {
  const { width = 0, height = 0 } = (await one.boundingBox()) ?? {};
  return { width: Math.round(width), height: Math.round(height) };
};

test("cada resultado dice su Tipo, y sin imagen la portada sigue siendo 2:3", async ({
  opened: { animeav1, window },
}) => {
  await window.route("https://cdn.animeav1.com/covers/2.jpg", (route) => route.abort());
  const { html, status } = encontrados(animes);
  animeav1.result = { status, html: html.replaceAll(/<img[^>]*\/3\.jpg"[^>]*>/g, "") };
  await search(window, "una");
  await expect(results(window)).toHaveText([
    "One Piece Serie",
    "Faro de Sal Película",
    "Bruma OVA",
    "Coro de Grillos Serie",
    "Raro",
  ]);
  await expect(card(window)).toHaveAccessibleDescription("Serie");
  await expect(count(window)).toHaveText("5 Animes encontrados");
  await expect(results(window).nth(1).locator("img")).toHaveCount(0);
  await expect(results(window).nth(2).locator("img")).toHaveCount(0);
  for (const one of await results(window).all()) {
    const cover = one.locator("[aria-hidden=true]").first();
    expect(await sizeOf(cover)).toEqual({ width: 88, height: 132 });
  }
});

test("se filtra por varios Tipos y por si lo sigo, y se quitan todos de una vez", async ({
  opened: { animeav1, window },
}) => {
  animeav1.result = encontrados(animes);
  animeav1.anime = onePiece(12);
  await search(window, "una");
  await follow(window, 12);
  await expect(filtrar(window)).toHaveAccessibleName("Filtrar");
  await expect(dot(window)).toHaveCount(0);

  // Con el teclado: marcar un Tipo deja el menú abierto.
  await filtrar(window).focus();
  await window.keyboard.press("Enter");
  await expect(sigo(window, "Todos")).toBeFocused();
  await expect(sigo(window, "Todos")).toBeChecked();
  await expect(menu(window).getByRole("group", { name: "Tipo" })).toBeVisible();
  await expect(quitar(window)).toHaveCount(0);
  await window.keyboard.type("ova");
  await expect(tipo(window, "OVA")).toBeFocused();
  await window.keyboard.press("Space");
  await expect(tipo(window, "OVA")).toBeChecked();
  await expect(titles(window)).toHaveText(["Bruma OVA"]);
  await tipo(window, "Serie").click();
  await expect(titles(window)).toHaveText([
    "One Piece Serie Estoy viendo",
    "Bruma OVA",
    "Coro de Grillos Serie",
  ]);
  await expect(filtrar(window)).toHaveAccessibleName("Filtrar: 2 activos");
  await expect(dot(window)).toHaveCount(1);
  await expect(count(window)).toHaveText("Con el filtro, 3 de 5 Animes encontrados");

  await sigo(window, "Sin seguir").click();
  await expect(menu(window)).toHaveCount(0);
  await expect(filtrar(window)).toBeFocused();
  await expect(filtrar(window)).toHaveAccessibleName("Filtrar: 3 activos");
  await expect(titles(window)).toHaveText(["Bruma OVA", "Coro de Grillos Serie"]);

  await filtrar(window).click();
  await sigo(window, "Estoy viendo").click();
  await expect(titles(window)).toHaveText(["One Piece Serie Estoy viendo"]);

  await filtrar(window).click();
  await quitar(window).click();
  await expect(filtrar(window)).toBeFocused();
  await expect(filtrar(window)).toHaveAccessibleName("Filtrar");
  await expect(results(window)).toHaveCount(5);
});

test("si ninguno pasa el filtro lo dice y ofrece quitarlo, sin perder el foco", async ({
  opened: { animeav1, window },
}) => {
  animeav1.result = encontrados(animes);
  await search(window, "una");
  await filtrar(window).click();
  await tipo(window, "ONA").click();
  await window.keyboard.press("Escape");
  await expect(filtrar(window)).toHaveAccessibleName("Filtrar: 1 activo");
  await expect(window.getByRole("heading", { name: "Ninguno pasa el filtro" })).toBeVisible();
  await expect(count(window)).toHaveText("Con el filtro, 0 de 5 Animes encontrados");
  await expect(window.getByRole("heading", { name: "¿No es ninguno de estos?" })).toBeVisible();
  for (const theme of ["dark", "light"] as const) {
    await setTheme(window, theme);
    expect(await textosQueNoSeLeen(window)).toEqual([]);
  }

  await button(window, "Quitar filtros").click();
  await expect(results(window)).toHaveCount(5);
  await expect(window.getByRole("heading", { name: "Resultados de “una”" })).toBeFocused();
});

test("al dejar de seguir uno en su Detalle, el filtro quita su card y el foco no se pierde", async ({
  opened: { animeav1, window },
}) => {
  animeav1.result = encontrados(animes);
  animeav1.anime = onePiece(12);
  await search(window, "una");
  await follow(window, 12);
  await filtrar(window).click();
  await sigo(window, "Estoy viendo").click();
  await expect(results(window)).toHaveCount(1);

  await results(window).getByRole("button").click();
  await expect(episodios(window)).not.toHaveCount(0);
  await button(window, "Dejar de ver").click();
  await expect(button(window, "Estoy viendo")).toBeVisible();
  await expect(results(window)).toHaveCount(0);
  await panel(window).getByRole("button", { name: "Cerrar" }).click();
  await expect(window.getByRole("heading", { name: "Resultados de “una”" })).toBeFocused();
});

test("los filtros siguen al pasar a jkanime, y una búsqueda nueva empieza sin ellos", async ({
  opened: { animeav1, window },
}) => {
  animeav1.result = encontrados(animes);
  await search(window, "una");
  await filtrar(window).click();
  await tipo(window, "Película").click();
  await window.keyboard.press("Escape");
  await expect(results(window)).toHaveCount(1);

  await button(window, "Buscar en jkanime").click();
  await expect(count(window)).toHaveText("Con el filtro, 4 de 22 Animes encontrados");
  await expect(results(window)).toHaveCount(4);
  await button(window, "Volver a los de AnimeAV1").click();
  await expect(results(window)).toHaveCount(1);

  await search(window, "otra");
  await expect(results(window)).toHaveCount(5);
  await expect(filtrar(window)).toHaveAccessibleName("Filtrar");
});

test("el desplegable cabe entero en cualquier ventana", async ({
  opened: { animeav1, window },
}) => {
  animeav1.result = encontrados(animes);
  await search(window, "una");
  await filtrar(window).click();
  await tipo(window, "OVA").click();
  await window.keyboard.press("Escape");
  await expectMenuFits(window, menu(window), () => filtrar(window).click());
});
