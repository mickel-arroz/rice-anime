import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";
import { episodiosUpTo } from "../src/main/sitios/jkanime/testing.ts";
import {
  activateDownloads,
  card,
  casilla,
  episodios,
  follow,
  inPanel,
  panel,
  saveInPlace,
  serveHeld,
  test,
} from "./anime-fixtures.ts";
import { focusLater } from "./fixtures.ts";
import { desdeUno, results, soloNuevos } from "./pantalla.ts";

/* Elegir desde cuándo se sigue un Anime, con lo que baja de verdad, y cambiarlo después. */

const choice = (window: Page, number: number) =>
  panel(window).getByRole("radio", { name: `Episodio ${number}`, exact: true });
const noSeRepite = "No se repite lo que ya bajó, está en camino o tienes en tu carpeta.";

/** Abre One Piece, que ya se sigue, desde la búsqueda. */
const openFollowed = async (window: Page) => {
  await results(window).getByRole("button", { name: "One Piece Estoy viendo" }).click();
  await expect(inPanel(window, "Dejar de ver")).toBeVisible();
};

test("“Estoy viendo” propone la casilla que pulsó, y cancelar la deja como estaba", async ({
  opened: { site, window },
}) => {
  site.episodios = [...episodiosUpTo(12), { id: 9000, number: 6.5 }].sort(
    (a, b) => a.number - b.number,
  );
  await card(window).click();
  // La abre la app, no el Usuario.
  await expect(casilla(window, 12)).toHaveAttribute("aria-pressed", "true");
  await casilla(window, 5).click();
  await inPanel(window, "Estoy viendo").click();
  await expect(choice(window, 5)).toBeChecked();
  await expect(choice(window, 5)).toBeFocused();
  await expect(inPanel(window, "Seguir desde el 5")).toBeVisible();

  await choice(window, 8).click();
  await inPanel(window, "Cancelar").click();
  await expect(inPanel(window, "Estoy viendo")).toBeFocused();
  await expect(casilla(window, 5)).toHaveAttribute("aria-pressed", "true");

  // Un especial no puede ser el de inicio.
  await panel(window)
    .getByRole("button", { name: /^Episodio 6\.5,/ })
    .click();
  await inPanel(window, "Estoy viendo").click();
  await expect(choice(window, 12)).toBeChecked();
});

test("en el Detalle, pulsar el Episodio elegido lo cierra, también con el teclado", async ({
  opened: { window },
}) => {
  await card(window).click();
  const last = casilla(window, 12);
  const told = panel(window)
    .getByRole("status")
    .filter({ hasText: /^Episodio 12\./ });
  // La primera vez cierra el que abrió la app.
  for (const press of [() => last.click(), () => last.press("Enter")]) {
    await expect(last).toHaveAttribute("aria-pressed", "true");
    await press();
    await expect(last).toBeFocused();
    await expect(panel(window).locator("[aria-pressed=true]")).toHaveCount(0);
    await expect(told).toHaveCount(0);
    await press();
    await expect(told).toBeVisible();
  }
});

test("al seguirlo y al cambiar el inicio, mientras guarda lo dice su botón y el pie no se mueve", async ({
  opened,
}) => {
  const { window } = opened;
  const guardar = { beside: "Cancelar", request: "PUT /seguimientos" };
  await card(window).click();
  await inPanel(window, "Estoy viendo").click();
  await choice(window, 5).click();
  await saveInPlace(opened, { ...guardar, name: "Seguir desde el 5" });
  await expect(panel(window)).toContainText("Sigues desde el 5");

  await inPanel(window, "Cambiar el inicio").click();
  await choice(window, 8).click();
  await saveInPlace(opened, { ...guardar, name: "Guardar desde el 8" });
  await expect(panel(window)).toContainText("Sigues desde el 8");
});

test("lo que se anuncia al seguir es lo que baja, sin lo que ya está en la carpeta", async ({
  opened,
  startApi,
}) => {
  const { app, window } = opened;
  const { servidor, release } = await serveHeld(opened, startApi);
  release();
  const folder = await activateDownloads(app, window);
  mkdirSync(join(folder, "One Piece"));
  for (const number of ["10", "11"]) {
    writeFileSync(join(folder, "One Piece", `${number}.mp4`), "un video");
  }
  await card(window).click();
  await casilla(window, 10).click();
  await inPanel(window, "Estoy viendo").click();
  await expect(desdeUno(window)).toHaveAccessibleDescription(
    `Bajan 3, del 10 al 12, y los que salgan después. ${noSeRepite}`,
  );
  await expect(soloNuevos(window)).toHaveAccessibleDescription(
    "Nada de lo publicado. Empieza en el 13, cuando salga.",
  );
  await expect(choice(window, 9)).toHaveAccessibleDescription("Sin descargar");
  await expect(choice(window, 10)).toHaveAccessibleDescription("Bajará");
  await inPanel(window, "Seguir desde el 10").click();

  for (const number of [10, 11, 12]) {
    await expect(casilla(window, number)).toContainText("Descargado");
  }
  await expect(casilla(window, 9)).toContainText("Sin descargar");
  expect(servidor.downloads).toBe(1);
  expect(readdirSync(join(folder, "One Piece"))).toEqual(["10.mp4", "11.mp4", "12.mp4"]);
});

test("adelantar el inicio saca de la Cola los anteriores, y no lo pedido a mano", async ({
  opened,
  startApi,
}) => {
  const { app, window, otherDispositivo } = opened;
  const { release } = await serveHeld(opened, startApi);
  await activateDownloads(app, window);
  await follow(window, 8);
  await openFollowed(window);
  await expect(casilla(window, 8)).toContainText("Bajando");
  // El 5 se pide a mano: lo tiene otro Dispositivo.
  await otherDispositivo("PUT", "/dispositivo", { name: "Laptop", os: "macOS 15.1" });
  await otherDispositivo("POST", "/descargas", {
    ...{ sitio: "jkanime", slug: "one-piece", number: 5, result: "completed", reason: null },
    ...{ videoServer: null, attempts: 1, sizeBytes: null, startedAt: new Date().toISOString() },
  });
  await focusLater(app);
  await expect(casilla(window, 5)).toContainText("también en Laptop");
  await casilla(window, 5).click();
  await inPanel(window, "Descargar también aquí").click();
  await expect(casilla(window, 5)).toContainText("En cola");

  await expect(panel(window)).toContainText("Sigues desde el 8");
  await inPanel(window, "Cambiar el inicio").click();
  await expect(choice(window, 8)).toBeFocused();
  await expect(choice(window, 8)).toHaveAccessibleDescription("Bajando, tu inicio actual");
  await expect(desdeUno(window)).toHaveAccessibleDescription(
    `Por ahora no baja ninguno, solo los que salgan después. ${noSeRepite}`,
  );
  await choice(window, 11).click();
  // El que tiene sigue marcado, y las casillas enseñan cómo quedaría la Cola.
  await expect(panel(window)).toContainText("Tu inicio actual");
  await expect(choice(window, 5)).toHaveAccessibleDescription("En cola");
  await expect(choice(window, 9)).toHaveAccessibleDescription("Sin descargar");
  await expect(choice(window, 11)).toHaveAccessibleDescription("En cola");
  await inPanel(window, "Guardar desde el 11").click();

  await expect(inPanel(window, "Cambiar el inicio")).toBeFocused();
  await expect(panel(window)).toContainText("Sigues desde el 11");
  for (const number of [8, 9, 10]) {
    await expect(casilla(window, number)).toContainText("Sin descargar");
  }
  await expect(casilla(window, 5)).toContainText(/En cola|Bajando/);
  await expect(casilla(window, 12)).toContainText("En cola");
  release();
  for (const number of [5, 11, 12]) {
    await expect(casilla(window, number)).toContainText("Descargado");
  }

  // Lo que bajó sigue ahí, aunque el inicio pase a ser posterior.
  await inPanel(window, "Cambiar el inicio").click();
  await soloNuevos(window).click();
  await inPanel(window, "Guardar solo los nuevos").click();
  await expect(panel(window)).toContainText("Sigues solo los nuevos, desde el 13");
  await expect(casilla(window, 11)).toContainText("Descargado");
});

test("atrasarlo deja en los que faltan lo que ya estaba cuando esta PC empezó a descargar", async ({
  opened,
  startApi,
}) => {
  const { app, window } = opened;
  const { servidor, release } = await serveHeld(opened, startApi);
  release();
  await follow(window, 12);
  await activateDownloads(app, window);
  await openFollowed(window);
  await inPanel(window, "Cambiar el inicio").click();
  await choice(window, 10).click();
  await expect(desdeUno(window)).toHaveAccessibleDescription(
    "Por ahora no baja ninguno, solo los que salgan después. Del 10 al 12 no bajan solos: quedan en los que faltan.",
  );
  await expect(choice(window, 10)).toHaveAccessibleDescription("Sin descargar");
  await inPanel(window, "Guardar desde el 10").click();

  await expect(panel(window)).toContainText("A esta PC le faltan 3 Episodios Del 10 al 12");
  expect(servidor.downloads).toBe(0);
});

test("seguir uno finalizado baja lo publicado desde su inicio, y no anuncia ninguno más", async ({
  opened,
  startApi,
}) => {
  const { app, site, window } = opened;
  const html = site.anime.html.replaceAll("enemision currently", "enemision finished");
  site.anime = { status: 200, html };
  const { servidor, release } = await serveHeld(opened, startApi);
  release();
  await activateDownloads(app, window);
  await card(window).click();
  await casilla(window, 11).click();
  await inPanel(window, "Estoy viendo").click();
  await expect(panel(window)).toContainText(
    `Desde el Episodio 11 Bajan 2, el 11 y 12. ${noSeRepite}`,
  );
  await inPanel(window, "Seguir desde el 11").click();
  for (const number of [11, 12]) {
    await expect(casilla(window, number)).toContainText("Descargado");
  }
  await expect(casilla(window, 13)).toHaveCount(0);
  expect(servidor.downloads).toBe(2);

  await inPanel(window, "Cambiar el inicio").click();
  await expect(panel(window)).toContainText(`Desde el Episodio 11 No baja ninguno. ${noSeRepite}`);
  await choice(window, 12).click();
  await inPanel(window, "Guardar desde el 12").click();
  await expect(panel(window)).toContainText("Sigues desde el 12");
});

test("lo que se canceló no se anuncia al cambiar el inicio, ni baja", async ({
  opened,
  startApi,
}) => {
  const { app, window } = opened;
  const { servidor, release } = await serveHeld(opened, startApi);
  await activateDownloads(app, window);
  await follow(window, 12);
  await openFollowed(window);
  await expect(casilla(window, 12)).toContainText("Bajando");
  await expect.poll(() => servidor.downloads).toBe(1);
  await inPanel(window, "Cancelar").click();
  await expect(casilla(window, 12)).toContainText("Descarga cancelada");

  await inPanel(window, "Cambiar el inicio").click();
  await choice(window, 10).click();
  await expect(desdeUno(window)).toHaveAccessibleDescription(
    `Bajan 2, el 10 y 11, y los que salgan después. El 12 no baja solo: queda en los que faltan. ${noSeRepite}`,
  );
  await expect(choice(window, 11)).toHaveAccessibleDescription("Bajará");
  await expect(choice(window, 12)).toHaveAccessibleDescription(
    "Descarga cancelada, tu inicio actual",
  );
  release();
  await inPanel(window, "Guardar desde el 10").click();
  for (const number of [10, 11]) {
    await expect(casilla(window, number)).toContainText("Descargado");
  }
  await expect(casilla(window, 12)).toContainText("Descarga cancelada");
  await expect(panel(window)).toContainText("A esta PC le falta 1 Episodio");
  expect(servidor.downloads).toBe(3);
});

test("si no se puede cambiar lo dice y conserva lo elegido, también con el Detalle ya cerrado", async ({
  opened: { api, app, window },
}) => {
  await follow(window, 9);
  await openFollowed(window);
  await inPanel(window, "Cambiar el inicio").click();
  await choice(window, 4).click();
  api.failing = "PUT /seguimientos";
  await inPanel(window, "Guardar desde el 4").click();
  await expect(panel(window).getByRole("alert")).toContainText(
    "No pudimos cambiar tu Episodio de inicio.",
  );
  await expect(choice(window, 4)).toBeChecked();
  await inPanel(window, "Cancelar").click();
  await expect(panel(window).getByRole("alert")).toHaveCount(0);
  await expect(inPanel(window, "Cambiar el inicio")).toBeFocused();
  await expect(episodios(window).nth(8)).toContainText("Episodio de inicio");

  await inPanel(window, "Cambiar el inicio").click();
  await choice(window, 4).click();
  const { promise, resolve } = Promise.withResolvers<void>();
  api.held = promise;
  await inPanel(window, "Guardar desde el 4").click();
  await window.keyboard.press("Escape");
  resolve();
  const notice = window
    .getByRole("alert")
    .filter({ hasText: "No pudimos cambiar tu Episodio de inicio de “One Piece”." });
  await expect(notice).toBeVisible();
  await window.getByRole("button", { name: "Entendido" }).click();

  // Sin conexión no se puede, y se dice por qué.
  api.failing = null;
  await openFollowed(window);
  api.offline = true;
  await focusLater(app);
  await expect(inPanel(window, "Cambiar el inicio")).toBeDisabled();
  await expect(panel(window)).toContainText("hace falta conexión con la API.");
});

test("el inicio se cambia solo con el teclado", async ({ opened: { window } }) => {
  await follow(window, 12);
  await openFollowed(window);
  await inPanel(window, "Cambiar el inicio").focus();
  await window.keyboard.press("Enter");
  await expect(choice(window, 12)).toBeFocused();
  await window.keyboard.press("ArrowLeft");
  await expect(choice(window, 11)).toBeChecked();
  // De las casillas a las dos opciones, y de ahí a confirmar.
  await window.keyboard.press("Tab");
  await expect(desdeUno(window)).toBeFocused();
  // En cuanto termina de leer cuáles hay.
  await expect(soloNuevos(window)).toBeEnabled();
  await window.keyboard.press("ArrowDown");
  await expect(soloNuevos(window)).toBeChecked();
  await window.keyboard.press("Tab");
  await expect(inPanel(window, "Cancelar")).toBeFocused();
  await window.keyboard.press("Tab");
  await window.keyboard.press("Enter");
  await expect(panel(window)).toContainText("Sigues solo los nuevos, desde el 13");
  await expect(inPanel(window, "Cambiar el inicio")).toBeFocused();

  // Con “Solo los nuevos”, el foco empieza en esa opción.
  await window.keyboard.press("Enter");
  await expect(soloNuevos(window)).toBeFocused();
  await expect(panel(window)).toContainText("Episodio 13, Aún no sale, Episodio de inicio");
});
