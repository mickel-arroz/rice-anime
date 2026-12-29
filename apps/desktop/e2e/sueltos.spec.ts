import { readdirSync, renameSync, rmSync } from "node:fs";
import { join, parse } from "node:path";
import { expect, type Page } from "@playwright/test";
import { episodiosUpTo } from "../src/main/sitios/jkanime/testing.ts";
import {
  activateDownloads,
  card,
  casilla,
  follow,
  inPanel,
  newFolder,
  type Opened,
  panel,
  pickFolder,
  serveHeld,
  test,
} from "./anime-fixtures.ts";
import { textosQueNoSeLeen } from "./contraste.ts";
import { busqueda, onePiece } from "./fake-animeav1.ts";
import { focusLater, setTheme } from "./fixtures.ts";
import {
  ajustes,
  boxOf,
  chooseTramo,
  desdeUno,
  dock,
  results,
  search,
  soloNuevos,
} from "./pantalla.ts";

/* Episodios sueltos: elegir los que se quieran de un Anime, y que bajen sin tener que seguirlo. */

/** Su casilla mientras se eligen. */
const suelto = (window: Page, number: number) =>
  panel(window).getByRole("checkbox", { name: new RegExp(`^Episodio ${number},`) });
const pie = (window: Page) => panel(window).locator("footer");
const pregunta = (window: Page) =>
  window.getByRole("alertdialog", { name: "¿Quieres seguirlo también?" });
const pedidos = ({ api }: Opened) =>
  api.requests.filter((one) => one.startsWith("POST /descargas/solicitudes"));

/** Doce Episodios y el 6.5, que es especial. */
const withSpecial = () =>
  [...episodiosUpTo(12), { id: 9000, number: 6.5 }].sort((a, b) => a.number - b.number);

/** Abre el Detalle de One Piece y empieza a elegir. */
async function openSueltos(window: Page) {
  await card(window).click();
  await inPanel(window, "Elegir sueltos").click();
  await expect(pie(window)).toContainText("Ninguno elegido todavía.");
}

/** Arrastra de una casilla a otra. */
async function drag(window: Page, from: number, to: number) {
  const centerOf = async (number: number) => {
    const { x, y, width, height } = await boxOf(suelto(window, number));
    return [x + width / 2, y + height / 2] as const;
  };
  await window.mouse.move(...(await centerOf(from)));
  await window.mouse.down();
  await window.mouse.move(...(await centerOf(to)), { steps: 5 });
  await window.mouse.up();
}

test("elige salteados con el ratón, bajan en una sola petición y el Anime queda sin seguir", async ({
  opened,
  startApi,
}) => {
  const { app, site, window } = opened;
  site.episodios = withSpecial();
  const { release } = await serveHeld(opened, startApi);
  const folder = newFolder("Anime");
  await pickFolder(app, folder);

  // Fuera de ese modo, pulsar una casilla enseña su detalle.
  await card(window).click();
  await casilla(window, 5).click();
  await expect(panel(window)).toContainText("Episodio 5. Sin descargar No sigues este Anime.");
  await inPanel(window, "Elegir sueltos").click();
  await expect(inPanel(window, "Elige algún Episodio")).toBeDisabled();
  await expect(panel(window)).not.toContainText("Episodio 5. Sin descargar No");

  await suelto(window, 7).click();
  await expect(suelto(window, 7)).toBeChecked();
  await expect(pie(window)).toContainText("1 elegido: el 7");
  await suelto(window, 11).click({ modifiers: ["Shift"] });
  await expect(pie(window)).toContainText("5 elegidos: del 7 al 11");
  await suelto(window, 9).click();
  await expect(inPanel(window, "Descargar 4 Episodios")).toBeVisible();

  // Arrastrar salta el especial, y desde una elegida las quita.
  await drag(window, 5, 7);
  await expect(pie(window)).toContainText("6 elegidos: del 5 al 8, 10 y 11");
  await expect(suelto(window, 6.5)).not.toBeChecked();
  await drag(window, 6, 5);
  await expect(pie(window)).toContainText("4 elegidos: el 7, 8, 10 y 11");
  // Mayús + clic vuelve a marcar, aunque lo último fuera quitar.
  await suelto(window, 5).click({ modifiers: ["Shift"] });
  await expect(pie(window)).toContainText("6 elegidos: del 5 al 8, 10 y 11");
  await drag(window, 6, 5);
  await suelto(window, 6.5).click();
  await expect(pie(window)).toContainText("5 elegidos: el 6.5, 7, 8, 10 y 11");
  await suelto(window, 6.5).click();
  expect(pedidos(opened)).toEqual([]);
  await inPanel(window, "Descargar 4 Episodios").click();

  await expect(pregunta(window)).toContainText(
    "El 7, 8, 10 y 11 ya están en la cola. Bajan igual, lo sigas o no.",
  );
  expect(pedidos(opened)).toEqual(["POST /descargas/solicitudes/sueltos"]);
  await pregunta(window).getByRole("button", { name: "No, solo estos" }).click();
  await expect(inPanel(window, "Elegir sueltos")).toBeFocused();
  await expect(inPanel(window, "Estoy viendo")).toBeVisible();
  await expect(casilla(window, 7)).toContainText("Bajando");
  for (const number of [8, 10, 11]) {
    await expect(casilla(window, number)).toContainText("En cola");
  }
  release();
  await expect(casilla(window, 11)).toContainText("Descargado");
  expect(readdirSync(join(folder, "One Piece"))).toEqual(["07.mp4", "08.mp4", "10.mp4", "11.mp4"]);

  // Esta PC sigue sin descargar sola, y el Anime sin seguir.
  await inPanel(window, "Cerrar").click();
  await expect(dock(window)).toContainText("Esta PC no descarga episodios");
  await expect(card(window)).toBeVisible();
});

test("con el teclado se marca una, se extiende el rango, y el foco no se pierde", async ({
  opened,
  startApi,
}) => {
  const { app, site, window } = opened;
  site.episodios = withSpecial();
  await serveHeld(opened, startApi);
  await pickFolder(app, newFolder("Anime"));
  await card(window).click();
  await inPanel(window, "Elegir sueltos").press("Enter");
  await expect(suelto(window, 1)).toBeFocused();
  const { keyboard } = window;

  await keyboard.press("ArrowRight");
  await keyboard.press("Space");
  await expect(suelto(window, 2)).toBeChecked();
  for (let i = 0; i < 3; i++) await keyboard.press("ArrowRight");
  await expect(suelto(window, 5)).toBeFocused();
  // El rango sale de donde está el foco, y se encoge al volver.
  for (let i = 0; i < 4; i++) await keyboard.press("Shift+ArrowRight");
  await expect(pie(window)).toContainText("5 elegidos: el 2 y del 5 al 8");
  await keyboard.press("Shift+ArrowLeft");
  await expect(pie(window)).toContainText("4 elegidos: el 2 y del 5 al 7");
  // De una fila a otra, por la misma columna.
  await keyboard.press("Home");
  await keyboard.press("ArrowDown");
  const [first, below] = [suelto(window, 1), window.locator(":focus")];
  // La misma columna: el navegador puede redondear distinto las centésimas de píxel.
  expect((await boxOf(below)).x).toBeCloseTo((await boxOf(first)).x, 0);
  expect((await boxOf(below)).y).toBeGreaterThan((await boxOf(first)).y);
  await keyboard.press("ArrowUp");
  await expect(first).toBeFocused();

  // Las casillas son una sola parada.
  await keyboard.press("Tab");
  await expect(inPanel(window, "Cancelar")).toBeFocused();
  await keyboard.press("Enter");
  await expect(inPanel(window, "Elegir sueltos")).toBeFocused();
  expect(pedidos(opened)).toEqual([]);

  await keyboard.press("Enter");
  await expect(pie(window)).toContainText("Ninguno elegido todavía.");
  await keyboard.press("End");
  await keyboard.press("Space");
  await keyboard.press("Tab");
  await keyboard.press("Tab");
  await expect(inPanel(window, "Descargar 1 Episodio")).toBeFocused();
  await keyboard.press("Enter");
  await expect(pregunta(window)).toContainText("El 12 ya está en la cola. Baja igual");
  await keyboard.press("Escape");
  await expect(pregunta(window)).toHaveCount(0);
  await expect(inPanel(window, "Elegir sueltos")).toBeFocused();
  await expect(casilla(window, 12)).toContainText(/Bajando|En cola/);
});

test("decir que sí abre la elección de desde cuándo; cancelarla no quita nada, y al seguir no los cuenta", async ({
  opened,
  startApi,
}) => {
  const { app, window } = opened;
  await serveHeld(opened, startApi);
  await activateDownloads(app, window);
  await openSueltos(window);
  await suelto(window, 10).click();
  await suelto(window, 11).click();
  await inPanel(window, "Descargar 2 Episodios").click();
  const si = pregunta(window).getByRole("button", { name: "Sí, elegir desde cuál" });
  await si.click();

  await expect(desdeUno(window)).toHaveAccessibleName("Desde un Episodio: el 12");
  await inPanel(window, "Cancelar").click();
  await expect(inPanel(window, "Estoy viendo")).toBeVisible();
  await expect(casilla(window, 11)).toContainText("En cola");

  await inPanel(window, "Estoy viendo").click();
  await panel(window).getByRole("radio", { name: "Episodio 9", exact: true }).click();
  await expect(desdeUno(window)).toHaveAccessibleDescription(
    /^Bajan 2, el 9 y 12, y los que salgan después\./,
  );
  await inPanel(window, "Seguir desde el 9").click();
  await expect(panel(window)).toContainText("Sigues desde el 9");

  // Ya se sigue: no se pregunta, y el inicio no cambia. Los de la cola no se pueden elegir.
  await inPanel(window, "Elegir sueltos").click();
  for (const number of [9, 10, 11, 12]) await expect(suelto(window, number)).toBeDisabled();
  await suelto(window, 11).click({ force: true });
  await expect(pie(window)).toContainText("Ninguno elegido todavía.");
  await suelto(window, 3).click();
  await suelto(window, 12).click({ force: true, modifiers: ["Shift"] });
  await expect(pie(window)).toContainText("6 elegidos: del 3 al 8");
  await inPanel(window, "Descargar 6 Episodios").click();
  await expect(casilla(window, 3)).toContainText("En cola");
  await expect(pregunta(window)).toHaveCount(0);
  await expect(panel(window)).toContainText("Sigues desde el 9");
});

test("no se eligen los descargados, y sí el que ya no está en la carpeta", async ({
  opened,
  startApi,
}) => {
  const { app, window } = opened;
  (await serveHeld(opened, startApi)).release();
  const folder = await activateDownloads(app, window);
  await follow(window, 11);
  const files = join(folder, "One Piece");
  await results(window).getByRole("button", { name: "One Piece Estoy viendo" }).click();
  for (const number of [11, 12]) {
    await expect(casilla(window, number)).toContainText("Descargado");
  }
  rmSync(join(files, "11.mp4"));
  await inPanel(window, "Cerrar").click();
  await results(window).getByRole("button", { name: "One Piece Estoy viendo" }).click();
  await expect(casilla(window, 11)).toContainText("No está en la carpeta");

  await inPanel(window, "Elegir sueltos").click();
  await expect(suelto(window, 12)).toBeDisabled();
  await suelto(window, 10).click();
  await suelto(window, 12).click({ force: true, modifiers: ["Shift"] });
  await expect(pie(window)).toContainText("2 elegidos: el 10 y 11");
  await inPanel(window, "Descargar 2 Episodios").click();
  await expect(casilla(window, 11)).toContainText("Descargado");
  await expect(casilla(window, 10)).toContainText("Descargado");
  expect(readdirSync(files).sort()).toEqual(["10.mp4", "11.mp4", "12.mp4"]);
});

test("la elección se conserva al cambiar de tramo, y sale en el que se estaba viendo", async ({
  opened,
  startApi,
}) => {
  const { app, site, window } = opened;
  await serveHeld(opened, startApi);
  await pickFolder(app, newFolder("Anime"));
  site.episodios = episodiosUpTo(124);
  await card(window).click();
  await expect(panel(window)).toContainText("124 Episodios", { timeout: 30_000 });
  await chooseTramo(window, "1 a 100");
  await inPanel(window, "Elegir sueltos").click();
  await suelto(window, 98).click();
  await chooseTramo(window, "101 a 124");
  await expect(suelto(window, 98)).toHaveCount(0);
  // El rango cruza de un tramo a otro.
  await suelto(window, 102).click({ modifiers: ["Shift"] });
  await suelto(window, 120).click();
  await expect(pie(window)).toContainText("6 elegidos: del 98 al 102 y 120");
  await chooseTramo(window, "1 a 100");
  await expect(suelto(window, 98)).toBeChecked();
  await expect(suelto(window, 100)).toBeChecked();

  for (const theme of ["light", "dark"] as const) {
    await setTheme(window, theme);
    expect(await textosQueNoSeLeen(window)).toEqual([]);
  }
  await inPanel(window, "Descargar 6 Episodios").click();
  await pregunta(window).getByRole("button", { name: "No, solo estos" }).click();
  await expect(casilla(window, 99)).toContainText("En cola");
});

test("sin una carpeta que sirva no pide nada, y si no se pudo guardar lo dice: lo elegido sigue ahí", async ({
  opened,
  startApi,
}) => {
  const { api, app, window } = opened;
  await serveHeld(opened, startApi);
  await openSueltos(window);
  await suelto(window, 7).click();
  await suelto(window, 9).click();
  const pedir = inPanel(window, "Descargar 2 Episodios");
  const sigueElegido = async () => {
    await expect(pie(window)).toContainText("2 elegidos: el 7 y 9");
    await expect(pedir).toBeEnabled();
    expect(pedidos(opened)).toEqual([]);
  };

  // Cancela el selector, elige una que no sirve, y la que tiene se desconecta.
  await pickFolder(app, null);
  await pedir.click();
  await sigueElegido();
  await pickFolder(app, parse(process.cwd()).root);
  await pedir.click();
  await expect(ajustes(window).getByRole("alert")).toContainText("No se puede usar");
  const folder = newFolder("Anime");
  await pickFolder(app, folder);
  await ajustes(window).getByRole("button", { name: "Elegir carpeta" }).click();
  await expect(ajustes(window)).toContainText(folder);
  await ajustes(window).getByRole("button", { name: "Cerrar" }).click();
  renameSync(folder, `${folder} desconectada`);
  await pedir.click();
  await expect(ajustes(window).getByRole("alert")).toHaveText(
    "No está. Si es un disco externo, conéctalo.",
  );
  await ajustes(window).getByRole("button", { name: "Cerrar" }).click();
  await expect(pedir).toBeFocused();
  await sigueElegido();
  renameSync(`${folder} desconectada`, folder);

  api.failing = "POST /descargas/solicitudes";
  await pedir.click();
  await expect(pie(window).getByRole("alert")).toHaveText(
    "No pudimos ponerlos en la cola. Inténtalo de nuevo.",
  );
  await expect(pie(window)).toContainText("2 elegidos: el 7 y 9");
  await expect(pregunta(window)).toHaveCount(0);
  api.failing = null;

  api.offline = true;
  await focusLater(app);
  await expect(pedir).toBeDisabled();
  await expect(pie(window)).toContainText("pedir una Descarga o validar hace falta conexión");
  api.offline = false;
  await focusLater(app);
  await pedir.click();
  await expect(pregunta(window)).toBeVisible();
  await expect(casilla(window, 9)).toContainText("En cola");
});

test("uno solo desde su casilla también pregunta, y Reintentar no", async ({
  opened,
  startApi,
}) => {
  const { app, site, window } = opened;
  site.episodios = withSpecial();
  const { release } = await serveHeld(opened, startApi);
  await pickFolder(app, newFolder("Anime"));
  await card(window).click();
  await casilla(window, 5).click();
  await inPanel(window, "Descargar solo este").click();
  await expect(pregunta(window)).toContainText("El 5 ya está en la cola.");
  await pregunta(window).getByRole("button", { name: "Sí, elegir desde cuál" }).click();
  await expect(desdeUno(window)).toHaveAccessibleName("Desde un Episodio: el 5");
  await inPanel(window, "Cancelar").click();

  // Un especial se pide igual.
  await casilla(window, 6.5).click();
  await inPanel(window, "Descargar solo este").click();
  await expect(pregunta(window)).toContainText("El 6.5 ya está en la cola.");
  await pregunta(window).getByRole("button", { name: "No, solo este", exact: true }).click();
  await expect(casilla(window, 6.5)).toContainText("En cola");

  await casilla(window, 5).click();
  await inPanel(window, "Cancelar").click();
  await expect(casilla(window, 5)).toContainText("Descarga cancelada");
  await inPanel(window, "Reintentar").click();
  await expect(casilla(window, 5)).toContainText(/Bajando|En cola/);
  await expect(pregunta(window)).toHaveCount(0);
  release();
  await expect(casilla(window, 5)).toContainText("Descargado");
  await expect(inPanel(window, "Estoy viendo")).toBeVisible();
});

test("de uno Finalizado también se pregunta, y deja elegir solo los nuevos", async ({ opened }) => {
  const { animeav1, app, window } = opened;
  animeav1.anime = onePiece(12, { isFinished: true });
  animeav1.result = busqueda(1);
  await pickFolder(app, newFolder("Anime"));
  await search(window, "one piece");
  await openSueltos(window);
  await suelto(window, 4).click();
  await inPanel(window, "Descargar 1 Episodio").click();
  await pregunta(window).getByRole("button", { name: "Sí, elegir desde cuál" }).click();
  await soloNuevos(window).click();
  await expect(soloNuevos(window)).toHaveAccessibleDescription(
    "Nada de lo publicado. Está finalizado y no se espera ninguno más.",
  );
  await inPanel(window, "Seguir solo los nuevos").click();
  await expect(panel(window)).toContainText("Sigues solo los nuevos");
  expect(pedidos(opened)).toEqual(["POST /descargas/solicitudes/sueltos"]);
});

test("al salir, el foco vuelve a su botón aunque antes se cambiara el inicio", async ({
  opened: { window },
}) => {
  await follow(window, 12);
  await results(window).getByRole("button", { name: "One Piece Estoy viendo" }).click();
  await inPanel(window, "Cambiar el inicio").click();
  await inPanel(window, "Cancelar").click();
  await expect(inPanel(window, "Cambiar el inicio")).toBeFocused();
  await inPanel(window, "Elegir sueltos").click();
  await inPanel(window, "Cancelar").click();
  await expect(inPanel(window, "Elegir sueltos")).toBeFocused();
});

test("mientras se pide uno no se empieza a elegir otra cosa: la pregunta no llega encima", async ({
  opened,
  startApi,
}) => {
  const { api, app, window } = opened;
  await serveHeld(opened, startApi);
  await pickFolder(app, newFolder("Anime"));
  const { promise, resolve } = Promise.withResolvers<void>();
  api.held = promise;
  api.slow = "POST /descargas/solicitudes";
  await card(window).click();
  await casilla(window, 5).click();
  await inPanel(window, "Descargar solo este").click();
  await expect(inPanel(window, "Elegir sueltos")).toBeDisabled();
  await expect(inPanel(window, "Estoy viendo")).toBeDisabled();
  resolve();
  await pregunta(window).getByRole("button", { name: "Sí, elegir desde cuál" }).click();
  await expect(desdeUno(window)).toHaveAccessibleName("Desde un Episodio: el 5");
  await inPanel(window, "Cancelar").click();
  await expect(inPanel(window, "Elegir sueltos")).toBeEnabled();
});

test("si otro Dispositivo lo sigue y lo deja de ver, no vuelve lo que se elegía antes", async ({
  opened: { app, window, otherDispositivo },
}) => {
  await card(window).click();
  await inPanel(window, "Estoy viendo").click();
  await otherDispositivo("PUT", "/dispositivo", { name: "Laptop", os: "macOS 15.1" });
  await otherDispositivo("PUT", "/seguimientos/jkanime/one-piece", { startEpisodio: 3 });
  await focusLater(app);
  await expect(inPanel(window, "Dejar de ver")).toBeVisible();
  await inPanel(window, "Elegir sueltos").click();
  await suelto(window, 5).click();
  // Hasta que se sabe que lo dejó de ver, la leyenda lo nombra.
  const inicio = panel(window).getByText("Episodio de inicio", { exact: true });
  await expect(inicio).not.toHaveCount(0);
  await otherDispositivo("DELETE", "/seguimientos/jkanime/one-piece");
  await focusLater(app);
  await expect(inicio).toHaveCount(0);
  await expect(suelto(window, 5)).toBeChecked();
  await inPanel(window, "Cancelar").click();
  await expect(inPanel(window, "Estoy viendo")).toBeVisible();
});
