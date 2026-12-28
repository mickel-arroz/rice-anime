import { rmSync } from "node:fs";
import { type ElectronApplication, expect, type Page } from "@playwright/test";
import { newFolder, pickFolder, test } from "./anime-fixtures.ts";
import { fakeApi } from "./fake-api.ts";
import { accountItem, home, openAccountMenu } from "./fixtures.ts";
import { expectMenuFits } from "./pantalla.ts";

test.use({ searchedAtOpen: false });

const account = (window: Page) =>
  window.getByRole("button", { name: "Tu cuenta y este Dispositivo" });
const accountMenu = (window: Page) =>
  window.getByRole("menu", { name: "Tu cuenta y este Dispositivo" });
/** La PC y su Carpeta raíz. Las demás filas no abren nada fuera de la app. */
const pcRow = (window: Page) => accountMenu(window).getByRole("menuitem").first();

/** Lo que la app abriría en el explorador de archivos del sistema. */
async function catchOpenedPaths(app: ElectronApplication) {
  await app.evaluate(({ shell }) => {
    const paths: string[] = [];
    Object.assign(globalThis, { openedPaths: paths });
    shell.openPath = async (path) => {
      paths.push(path);
      return "";
    };
  });
  return () => app.evaluate(() => (globalThis as unknown as { openedPaths: string[] }).openedPaths);
}

test("el menú del perfil se recorre con el teclado, y solo dice quién es y qué PC es esta", async ({
  openApp,
  startApi,
}) => {
  const app = await openApp(await startApi(fakeApi().listener), { sessionToken: "t" });
  const window = await app.firstWindow();
  await expect(home(window)).toBeVisible();

  await account(window).focus();
  await window.keyboard.press("Enter");
  await expect(accountMenu(window)).toHaveAccessibleDescription("Ana Pérez ana@example.com");
  await expect(accountMenu(window).getByRole("menuitem")).toHaveText([
    "PC-DE-ANAFalta elegir la carpeta",
    "Ajustes",
    "Dispositivos",
    "Cerrar sesión",
  ]);
  await expect(pcRow(window)).toBeFocused();
  await window.keyboard.press("ArrowUp");
  await expect(accountItem(window, "Cerrar sesión")).toBeFocused();
  await window.keyboard.press("Escape");
  await expect(accountMenu(window)).toHaveCount(0);
  await expect(account(window)).toBeFocused();

  await openAccountMenu(window);
  await window.getByRole("heading", { name: "Estoy viendo" }).click();
  await expect(accountMenu(window)).toHaveCount(0);
  await expect(account(window)).toBeFocused();
});

test("pulsar la PC abre su Carpeta raíz y, si no hay una que sirva, Ajustes", async ({
  opened: { app, window },
}) => {
  const openedPaths = await catchOpenedPaths(app);
  const ajustes = window.getByRole("dialog", { name: "Ajustes" });
  await openAccountMenu(window);
  await expect(pcRow(window)).toContainText("Falta elegir la carpeta");
  await expect(pcRow(window)).toHaveAccessibleDescription("Abre Ajustes");
  await pcRow(window).click();
  await expect(ajustes).toContainText("Sin elegir");

  const folder = newFolder("Anime");
  await pickFolder(app, folder);
  await ajustes.getByRole("button", { name: "Elegir carpeta" }).click();
  await expect(ajustes).toContainText(folder);
  await ajustes.getByRole("button", { name: "Cerrar" }).click();
  await expect(account(window)).toBeFocused();

  await openAccountMenu(window);
  await expect(pcRow(window)).toContainText(folder);
  await expect(pcRow(window)).toHaveAccessibleDescription("Abre la Carpeta raíz");
  await pcRow(window).click();
  await expect.poll(openedPaths).toEqual([folder]);
  await expect(ajustes).toHaveCount(0);
  await expect(account(window)).toBeFocused();

  // Un disco que se desconectó, por ejemplo.
  rmSync(folder, { recursive: true });
  await openAccountMenu(window);
  await expect(pcRow(window)).toContainText("No está.");
  await pcRow(window).click();
  await expect(ajustes).toContainText("No está.");
  expect(await openedPaths()).toEqual([folder]);
});

test("un nombre, un correo y una PC largos se cortan, y se pueden leer enteros", async ({
  openApp,
  startApi,
}) => {
  const persona = {
    name: "María de los Ángeles Fernández-Villaverde de la Santísima Trinidad",
    email: "maria.angeles.fernandez.villaverde.de.la.santisima.trinidad@example.com",
    pc: "PC-DE-LA-SALA-DE-ESTAR-DE-LA-CASA-DE-LA-PLAYA",
  };
  const app = await openApp(await startApi(fakeApi(persona).listener), { sessionToken: "t" });
  const window = await app.firstWindow();
  await expect(home(window)).toBeVisible();
  await openAccountMenu(window);

  for (const text of Object.values(persona)) {
    const line = window.getByTitle(text, { exact: true });
    await expect(line).toHaveText(text);
    const [shown, whole, height] = await line.evaluate((element) => [
      element.clientWidth,
      element.scrollWidth,
      element.clientHeight,
    ]);
    expect(shown).toBeLessThan(whole ?? 0);
    expect(height).toBeLessThan(30);
  }
  const box = await accountMenu(window).locator("..").boundingBox();
  expect(box?.width).toBeLessThanOrEqual(340);
});

test("cabe entero en cualquier ventana", async ({ opened: { window } }) => {
  await expectMenuFits(window, accountMenu(window), () => openAccountMenu(window));
});
