import { mkdirSync } from "node:fs";
import { join, parse } from "node:path";
import { type ElectronApplication, expect, type Page } from "@playwright/test";
import { card, panel, test } from "./anime-fixtures.ts";
import { focusLater, openAccountMenu } from "./fixtures.ts";

const ajustes = (window: Page) => window.getByRole("dialog", { name: "Ajustes" });
const downloads = (window: Page) =>
  ajustes(window).getByRole("switch", { name: "Esta PC descarga episodios" });
const dock = (window: Page) => window.getByRole("region", { name: "Descargas" });
const button = (window: Page, name: string) =>
  ajustes(window).getByRole("button", { name, exact: true });

/** Lo que el Usuario elige en el selector del sistema. Sin carpeta, lo cancela. */
const pickFolder = (app: ElectronApplication, folder: string | null) =>
  app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({
      canceled: folder === null,
      filePaths: folder === null ? [] : [folder],
    });
  }, folder);

/** Una carpeta nueva y vacía, solo de este test. */
function newFolder(name: string) {
  const folder = test.info().outputPath(name);
  mkdirSync(folder);
  return folder;
}

const isWindows = process.platform === "win32";
const systemName = { win32: "Windows", darwin: "macOS" }[process.platform as string] ?? "Linux";
const systemFolder = isWindows
  ? join(process.env.ProgramFiles ?? "C:\\Program Files", "Anime")
  : join(process.platform === "darwin" ? "/Library" : "/usr", "Anime");

test("al activar la descarga pide la carpeta, y todo sigue igual al reabrir la app", async ({
  opened: { api, app, window, reopen },
}) => {
  await expect(dock(window)).toContainText("Esta PC no descarga episodios");
  await dock(window).getByRole("button", { name: "Activar" }).click();
  await expect(ajustes(window)).toContainText("Sin elegir");
  await expect(ajustes(window)).toContainText("Al activarlo te pedimos la carpeta.");

  // Sin elegir ninguna, sigue desactivado.
  await pickFolder(app, null);
  await downloads(window).click();
  await expect(downloads(window)).toBeEnabled();
  await expect(downloads(window)).not.toBeChecked();
  expect(api.requests).not.toContain("PUT /dispositivo/descarga");

  const folder = newFolder("Anime");
  await pickFolder(app, folder);
  await downloads(window).click();
  await expect(downloads(window)).toBeChecked();
  await expect(downloads(window)).toBeFocused();
  await expect(ajustes(window)).toContainText(/desde que lo activaste, hoy a las \d\d:\d\d\./);
  await expect(ajustes(window)).toContainText(/\d (MB|GB|TB) libres/);
  await button(window, "Cerrar").click();
  await expect(dock(window)).toHaveCount(0);

  const reopened = await reopen();
  await openAccountMenu(reopened);
  await expect(reopened.getByText(`Descarga en ${folder}`)).toBeVisible();
  await reopened.getByRole("button", { name: "Ajustes" }).click();
  await expect(downloads(reopened)).toBeChecked();

  await downloads(reopened).click();
  await expect(downloads(reopened)).not.toBeChecked();
  await button(reopened, "Cerrar").click();
  await expect(
    reopened.getByRole("button", { name: "Tu cuenta y este Dispositivo" }),
  ).toBeFocused();
  await expect(dock(reopened)).toBeVisible();
});

test("rechaza las carpetas del sistema y la raíz de un disco, sin quitar la que había", async ({
  opened: { app, window },
}) => {
  await dock(window).getByRole("button", { name: "Activar" }).click();
  await pickFolder(app, systemFolder);
  await downloads(window).click();
  const alert = ajustes(window).getByRole("alert");
  await expect(alert).toHaveText(
    `No se puede usar ${systemFolder} Es una carpeta de ${systemName} y la app no escribe en ellas.`,
  );
  await expect(downloads(window)).not.toBeChecked();
  await expect(ajustes(window)).toContainText("Sin elegir");

  const folder = newFolder("Anime");
  await pickFolder(app, folder);
  await button(window, "Elegir carpeta").click();
  await expect(alert).toHaveCount(0);
  const { root } = parse(folder);
  await pickFolder(app, root);
  await button(window, "Cambiar carpeta").click();
  await expect(alert).toContainText(`No se puede usar ${root}`);
  await expect(alert).toContainText("Es la raíz de un disco. Crea una carpeta dentro y elige esa");
  await expect(alert).toContainText(`Seguimos en ${folder}.`);

  await pickFolder(app, newFolder("Series"));
  await button(window, "Cambiar carpeta").click();
  await expect(alert).toHaveCount(0);
  await expect(ajustes(window).getByRole("status")).toContainText(
    `Carpeta raíz cambiada Lo que ya bajaste sigue en ${folder}: la app no mueve archivos.`,
  );
});

test("si no se pudo guardar lo dice y deja reintentar; sin conexión, solo se cambia la carpeta", async ({
  opened: { api, app, window },
}) => {
  await pickFolder(app, newFolder("Anime"));
  await dock(window).getByRole("button", { name: "Activar" }).click();
  api.failing = "PUT /dispositivo/descarga";
  await downloads(window).click();
  await expect(ajustes(window).getByRole("alert")).toContainText(
    "La API no respondió y esta PC sigue sin descargar.",
  );
  await expect(downloads(window)).not.toBeChecked();

  api.failing = null;
  await button(window, "Reintentar").click();
  await expect(downloads(window)).toBeChecked();
  await expect(ajustes(window).getByRole("alert")).toHaveCount(0);

  api.offline = true;
  await focusLater(app);
  await expect(ajustes(window)).toContainText("Sin conexión con la API no se puede cambiar.");
  await expect(downloads(window)).toBeDisabled();
  const series = newFolder("Series");
  await pickFolder(app, series);
  await button(window, "Cambiar carpeta").click();
  await expect(ajustes(window)).toContainText(series);
});

test("el Detalle avisa que esta PC no descarga, y Ajustes se abre encima", async ({
  opened: { app, window },
}) => {
  await pickFolder(app, newFolder("Anime"));
  await card(window).click();
  await expect(panel(window)).toContainText(
    "Lo que sigues bajará en tus otras PC que sí descargan.",
  );
  await panel(window).getByRole("button", { name: "Activar" }).click();
  await downloads(window).click();
  await expect(downloads(window)).toBeChecked();

  await window.keyboard.press("Escape");

  await expect(ajustes(window)).toHaveCount(0);
  await expect(panel(window)).toBeVisible();
  await expect(panel(window)).not.toContainText("Esta PC no descarga episodios");
});
