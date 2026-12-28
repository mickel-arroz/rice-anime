import { expect, type Page } from "@playwright/test";
import { episodiosUpTo } from "../src/main/sitios/jkanime/testing.ts";
import { card, episodios, panel, test } from "./anime-fixtures.ts";
import { focusLater, home } from "./fixtures.ts";
import { boxOf, chooseTramo, desdeUno, results, soloNuevos, tramo } from "./pantalla.ts";

const button = (window: Page, name: string | RegExp) =>
  panel(window).getByRole("button", { name, exact: true });
const choices = (window: Page) => panel(window).getByRole("radio", { name: /^Episodio / });
const chosen = (window: Page) => choices(window).and(window.getByRole("radio", { checked: true }));
const choice = (window: Page, number: number) =>
  panel(window).getByRole("radio", { name: `Episodio ${number}`, exact: true });
const row = (window: Page) => home(window).getByRole("button", { name: /^One Piece/ });
const backToSeguimientos = (window: Page) =>
  window.getByRole("button", { name: "Volver a Estoy viendo" }).click();
const focusedText = (window: Page) =>
  window.evaluate(() => {
    const { activeElement } = document;
    return activeElement?.getAttribute("aria-label") ?? activeElement?.textContent;
  });

/** Doce Episodios y el 6.5, que es especial. */
const withSpecial = () =>
  [...episodiosUpTo(12), { id: 9000, number: 6.5 }].sort((a, b) => a.number - b.number);

test("sigue un Anime desde el Episodio elegido, lo muestra en la lista y lo deja de ver", async ({
  opened: { site, window },
}) => {
  site.episodios = withSpecial();
  await card(window).click();
  await button(window, "Estoy viendo").click();

  // Propone el último, y el especial no se puede elegir.
  await expect(choices(window)).toHaveCount(13);
  await expect(choice(window, 12)).toBeChecked();
  await expect.poll(() => focusedText(window)).toBe("Episodio 12");
  await expect(panel(window).getByRole("radio", { name: "Episodio 6.5, especial" })).toBeDisabled();
  await expect(desdeUno(window)).toHaveAccessibleName("Desde un Episodio: el 12");
  // Esta PC no descarga sola: no se anuncia que baje algo en ella.
  await expect(desdeUno(window)).toHaveAccessibleDescription(
    "Aquí no baja nada: esta PC no descarga sola. En las que sí, desde el 12.",
  );

  // Con el teclado: las flechas saltan el especial.
  for (let i = 0; i < 6; i++) await window.keyboard.press("ArrowLeft");
  await expect(choice(window, 6)).toBeChecked();
  await expect(desdeUno(window)).toHaveAccessibleName("Desde un Episodio: el 6");
  await choice(window, 9).click();
  await button(window, "Seguir desde el 9").click();

  await expect(button(window, "Dejar de ver")).toBeVisible();
  // Con lo que dirá mientras guarda, que no se ve.
  await expect.poll(() => focusedText(window)).toBe("Dejar de verGuardando");
  await expect(episodios(window).nth(9)).toContainText(
    "Episodio 9, Sin descargar, Episodio de inicio",
  );
  await button(window, "Cerrar").click();
  await expect(results(window).first()).toHaveText("One Piece Serie Estoy viendo");
  await backToSeguimientos(window);
  await expect(row(window)).toContainText("Desde el 9. Último conocido: 12, ahora");
  await expect(row(window).locator("img")).toHaveAttribute("src", /one-piece\.jpg$/);

  // Desde la lista se abre el detalle, y ahí se deja de ver. Volver a seguir pregunta otra vez.
  await row(window).click();
  await button(window, "Dejar de ver").click();
  await expect(button(window, "Estoy viendo")).toBeVisible();
  await expect.poll(() => focusedText(window)).toBe("Estoy viendo");
  await button(window, "Estoy viendo").click();
  await expect(choice(window, 12)).toBeChecked();
  await button(window, "Cancelar").click();
  await button(window, "Cerrar").click();
  await expect(home(window)).toContainText("Todavía no sigues ningún Anime");
});

test("si al elegir todavía se están leyendo los Episodios, el foco pasa al sugerido en cuanto se sabe", async ({
  opened: { site, window },
}) => {
  await card(window).click();
  await expect(episodios(window)).toHaveCount(12);
  await button(window, "Cerrar").click();
  const { promise, resolve } = Promise.withResolvers<void>();
  site.held = promise;
  await card(window).click();
  await button(window, "Estoy viendo").click();
  await expect(panel(window)).toContainText("Pulsa una casilla.");
  await expect.poll(() => focusedText(window)).toBe("Episodio 1");

  resolve();
  await expect(choice(window, 12)).toBeChecked();
  await expect.poll(() => focusedText(window)).toBe("Episodio 12");
});

test("solo nuevos empieza en el próximo, y sigue ahí al reabrir la app", async ({
  opened: { window, reopen },
}) => {
  await card(window).click();
  await button(window, "Estoy viendo").click();
  await choice(window, 9).click();
  await soloNuevos(window).click();
  await expect(soloNuevos(window)).toHaveAccessibleDescription(/desde el 13, cuando salga\.$/);
  await expect(chosen(window)).toHaveCount(0);
  await expect(panel(window)).toContainText("Episodio 13, Aún no sale, Episodio de inicio");
  // Al volver a la otra sigue el que había elegido.
  await desdeUno(window).click();
  await expect(choice(window, 9)).toBeChecked();
  await soloNuevos(window).click();
  await button(window, "Seguir solo los nuevos").click();
  await expect(button(window, "Dejar de ver")).toBeVisible();
  await expect(panel(window)).toContainText("Sigues solo los nuevos, desde el 13");

  const reopened = await reopen();
  await expect(row(reopened)).toContainText("Desde el 13. Último conocido: 12");
});

test("un Anime sin Episodios se sigue desde el 1", async ({ opened: { site, window } }) => {
  site.episodios = [];
  await card(window).click();
  await button(window, "Estoy viendo").click();
  await expect(panel(window)).toContainText(
    "Todavía no hay Episodios: empieza en el 1, cuando salga.",
  );
  await expect(soloNuevos(window)).toHaveCount(0);
  await button(window, "Seguir desde el 1").click();
  await button(window, "Cerrar").click();
  await backToSeguimientos(window);
  await expect(row(window)).toContainText("Desde el 1. Todavía no tiene Episodios");
});

test("mientras se leen más Episodios no sugiere un último falso, ni pierde lo elegido", async ({
  opened: { site, window },
}) => {
  await card(window).click();
  await expect(panel(window)).toContainText("el último detectado");
  await window.keyboard.press("Escape");
  site.episodios = episodiosUpTo(14);
  const { promise, resolve } = Promise.withResolvers<void>();
  site.held = promise;
  await card(window).click();

  await button(window, "Estoy viendo").click();
  await expect(chosen(window)).toHaveCount(0);
  await expect(panel(window)).toContainText("Todavía no sabemos cuál es el último Episodio");
  await expect(button(window, "Elige un Episodio")).toBeDisabled();
  await expect(soloNuevos(window)).toBeDisabled();
  await choice(window, 11).click();
  resolve();

  await expect(choices(window)).toHaveCount(14);
  await expect(choice(window, 11)).toBeChecked();
  await expect(soloNuevos(window)).toBeEnabled();
  await button(window, "Seguir desde el 11").click();
  await expect(button(window, "Dejar de ver")).toBeVisible();
});

test("si jkanime publica más, abrir el detalle pone al día la lista", async ({
  opened: { site, window },
}) => {
  await card(window).click();
  await button(window, "Estoy viendo").click();
  await button(window, "Seguir desde el 12").click();
  await button(window, "Cerrar").click();
  await backToSeguimientos(window);
  await expect(row(window)).toContainText("Último conocido: 12");

  site.episodios = episodiosUpTo(13);
  await row(window).click();
  await expect(episodios(window)).toHaveCount(13);
  await button(window, "Cerrar").click();

  await expect(row(window)).toContainText("Último conocido: 13");
});

test("con más de 100 Episodios se elige en cualquier tramo, y abre en el último", async ({
  opened: { site, window },
}) => {
  site.episodios = episodiosUpTo(124);
  await card(window).click();
  await expect(panel(window)).toContainText("124 Episodios", { timeout: 30_000 });
  await button(window, "Estoy viendo").click();
  await expect(choice(window, 124)).toBeChecked();

  await chooseTramo(window, "1 a 100");
  await choice(window, 25).click();

  await expect(choice(window, 25)).toBeChecked();
  await button(window, "Seguir desde el 25").click();

  // Al cambiarlo se abre en el tramo del que tiene.
  await button(window, "Cambiar el inicio").click();
  await expect(choice(window, 25)).toBeChecked();
  await expect(tramo(window)).toHaveAccessibleName(/1 a 100/);
});

test("sin conexión no se puede seguir ni dejar de ver, y al volver sí", async ({
  opened: { api, app, window },
}) => {
  const explanation =
    "Para seguir, cambiar el inicio, dejar de ver, cambiar una Ficha, pedir una Descarga o validar hace falta conexión con la API.";
  await card(window).click();
  await button(window, "Estoy viendo").click();
  await choice(window, 9).click();
  api.offline = true;
  await focusLater(app);

  await expect(panel(window)).toContainText(explanation);
  await expect(button(window, "Seguir desde el 9")).toBeDisabled();
  await button(window, "Cancelar").click();
  await expect(button(window, "Estoy viendo")).toBeDisabled();

  api.offline = false;
  await focusLater(app);
  await expect(panel(window)).not.toContainText(explanation);
  await button(window, "Estoy viendo").click();
  await button(window, "Seguir desde el 12").click();
  await expect(button(window, "Dejar de ver")).toBeEnabled();

  api.offline = true;
  await focusLater(app);
  await expect(button(window, "Dejar de ver")).toBeDisabled();
  await expect(panel(window)).toContainText(explanation);
  await window.keyboard.press("Escape");
  await backToSeguimientos(window);
  // Lo último cargado sigue a la vista.
  await expect(row(window)).toContainText("Desde el 12.");
});

test("si no se pudo guardar lo dice, también con el detalle ya cerrado", async ({
  opened: { api, window },
}) => {
  await card(window).click();
  await button(window, "Estoy viendo").click();
  await choice(window, 9).click();
  api.failing = "PUT /seguimientos";
  await button(window, "Seguir desde el 9").click();

  await expect(panel(window).getByRole("alert")).toContainText("No pudimos marcarlo");
  // Conserva lo elegido, para reintentar.
  await expect(choice(window, 9)).toBeChecked();
  api.failing = null;
  await button(window, "Seguir desde el 9").click();
  await expect(button(window, "Dejar de ver")).toBeVisible();
  await expect(panel(window).getByRole("alert")).toHaveCount(0);

  const { promise, resolve } = Promise.withResolvers<void>();
  api.held = promise;
  api.failing = "DELETE /seguimientos";
  const before = await boxOf(button(window, "Dejar de ver"));
  await button(window, "Dejar de ver").click();
  await expect(button(window, "Guardando")).toBeDisabled();
  expect(await boxOf(button(window, "Guardando"))).toEqual(before);
  await button(window, "Cerrar").click();
  resolve();
  const notice = window
    .getByRole("alert")
    .filter({ hasText: "No pudimos dejar de seguir “One Piece”." });
  await expect(notice).toBeVisible();
  await window.getByRole("button", { name: "Entendido" }).click();
  await expect(notice).toHaveCount(0);
});

test("si la lista no se pudo cargar lo dice, y deja reintentar", async ({
  opened: { api, reopen },
}) => {
  api.failing = "GET /seguimientos";
  const window = await reopen();
  await expect(home(window).getByRole("alert")).toHaveText(
    "No pudimos cargar los Animes que sigues.",
  );

  api.failing = null;
  await home(window).getByRole("button", { name: "Reintentar" }).click();
  await expect(home(window)).toContainText("Todavía no sigues ningún Anime");
});
