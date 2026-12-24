import { hostname } from "node:os";
import { expect, type Page } from "@playwright/test";
import { activateDownloads, type Opened, otherId, test } from "./anime-fixtures.ts";
import { results } from "./fake-jkanime.ts";
import { focusLater, home, loginButton, openAccountMenu } from "./fixtures.ts";

const thisName = hostname().replace(/\.local$/, "");

const title = (window: Page) =>
  window.getByRole("heading", { name: "Dispositivos", exact: true, level: 1 });
const rows = (window: Page) =>
  window.getByRole("list", { name: "Tus Dispositivos" }).getByRole("listitem");
const button = (window: Page, name: string) =>
  window.getByRole("main").getByRole("button", { name, exact: true });
const nameField = (window: Page) => window.getByRole("textbox", { name: "Nombre del Dispositivo" });
const homeButton = (window: Page) =>
  window.getByRole("button", { name: "rice-anime, ir a Estoy viendo" });

/** Los abre desde el menú del avatar. */
async function openDispositivos(window: Page) {
  await openAccountMenu(window);
  await window.getByRole("button", { name: "Dispositivos", exact: true }).click();
  await expect(title(window)).toBeVisible();
}

/** Otra computadora del mismo Usuario entra en la app. */
const registerLaptop = ({ otherDispositivo }: Opened) =>
  otherDispositivo("PUT", "/dispositivo", { name: "PORTATIL", os: "macOS 15.1" });

test("lista mis Dispositivos y renombra cualquiera, y el nombre se ve igual en los demás", async ({
  opened,
}) => {
  const { window, otherDispositivo } = opened;
  await openDispositivos(window);
  await expect(rows(window)).toHaveCount(1);
  await expect(window.getByRole("heading", { name: "Solo tienes este Dispositivo" })).toBeVisible();

  await registerLaptop(opened);
  await button(window, "Actualizar").click();
  await expect(rows(window)).toHaveCount(2);
  await expect(window.getByText("Solo tienes este Dispositivo")).toHaveCount(0);
  await expect(window.getByRole("main")).toContainText(
    "Un Dispositivo está activo si se usó en las últimas 24 horas. Actualizado ahora.",
  );
  const [mine, laptop] = [rows(window).nth(0), rows(window).nth(1)];
  await expect(mine).toContainText(`${thisName}Este DispositivoActivo`);
  await expect(mine).toContainText("En uso ahoraNo descarga episodios");
  await expect(laptop).toContainText("PORTATILActivomacOS 15.1Visto: AhoraNo descarga episodios");

  // Escape, o un nombre vacío, no cambian nada.
  await button(window, "Renombrar PORTATIL").click();
  await expect(nameField(window)).toBeFocused();
  expect(await window.evaluate(() => getSelection()?.toString())).toBe("PORTATIL");
  await nameField(window).fill("  ");
  await expect(button(window, "Guardar")).toBeDisabled();
  await nameField(window).press("Enter");
  await button(window, "Guardar").press("Enter");
  expect(opened.api.requests).not.toContain(`PATCH /dispositivos/${otherId}`);
  await nameField(window).press("Escape");
  await expect(button(window, "Renombrar PORTATIL")).toBeFocused();

  await window.keyboard.press("Enter");
  await window.keyboard.type("Laptop");
  await window.keyboard.press("Enter");
  await expect(button(window, "Renombrar Laptop")).toBeFocused();
  expect(await otherDispositivo("GET", "/dispositivos")).toMatchObject([
    { name: "Laptop", current: true },
    { name: thisName, current: false },
  ]);

  // El otro le cambia el nombre a este, y aquí se ve con la Sincronización.
  const [, seen] = await otherDispositivo("GET", "/dispositivos");
  await otherDispositivo("PATCH", `/dispositivos/${seen.id}`, { name: "PC del estudio" });
  await focusLater(opened.app);
  await expect(mine).toContainText("PC del estudioEste Dispositivo");

  await button(window, "Renombrar PC del estudio").click();
  await nameField(window).fill("PC del cuarto");
  await button(window, "Guardar").click();
  await expect(mine).toContainText("PC del cuartoEste Dispositivo");
  await openAccountMenu(window);
  await expect(window.getByRole("region", { name: "Este Dispositivo" })).toContainText(
    "PC del cuarto",
  );
});

test("si no se pudo renombrar lo dice y conserva lo escrito, y sin conexión no deja", async ({
  opened,
}) => {
  const { api, app, window } = opened;
  await registerLaptop(opened);
  await openDispositivos(window);
  await button(window, "Actualizar").click();
  await button(window, "Renombrar PORTATIL").click();
  await nameField(window).fill("Laptop");

  api.failing = `PATCH /dispositivos/${otherId}`;
  await nameField(window).press("Enter");
  await expect(window.getByRole("alert")).toHaveText(
    "No pudimos cambiar el nombre de PORTATIL La API no respondió. Inténtalo de nuevo.",
  );
  await expect(nameField(window)).toHaveValue("Laptop");
  await expect(nameField(window)).toBeFocused();

  api.failing = null;
  await button(window, "Guardar").click();
  await expect(rows(window).nth(1)).toContainText("Laptop");
  await expect(window.getByRole("alert")).toHaveCount(0);

  api.offline = true;
  await focusLater(app);
  await expect(window.getByRole("main")).toContainText(
    "Sin conexión con la API: ves lo último que cargó, y no puedes renombrar ni desvincular.",
  );
  await expect(button(window, "Renombrar Laptop")).toBeDisabled();
  await expect(button(window, "Actualizar")).toBeDisabled();
});

test("al actualizar con el teclado, el foco no se pierde", async ({ opened: { api, window } }) => {
  await openDispositivos(window);
  await expect(rows(window)).toHaveCount(1);
  const { promise, resolve } = Promise.withResolvers<void>();
  // Solo se retienen las que fallan.
  api.failing = "GET /dispositivos";
  api.held = promise;
  await button(window, "Actualizar").press("Enter");
  await expect(button(window, "Actualizando")).toBeDisabled();
  await expect(button(window, "Actualizando")).toBeFocused();
  resolve();
  await expect(button(window, "Actualizar")).toBeEnabled();
  await expect(button(window, "Actualizar")).toBeFocused();
});

const confirmation = (window: Page) =>
  window.getByRole("alertdialog", { name: "¿Desvincular PORTATIL?" });

test("desvincula otro después de confirmarlo, y este no se puede", async ({ opened }) => {
  const { api, app, window, otherDispositivo } = opened;
  await registerLaptop(opened);
  await openDispositivos(window);
  await button(window, "Actualizar").click();
  await expect(rows(window)).toHaveCount(2);
  await expect(window.getByRole("button", { name: /^Desvincular/ })).toHaveCount(1);

  // Cancelar, o Escape, no cambian nada.
  await button(window, "Desvincular PORTATIL").click();
  const cancel = confirmation(window).getByRole("button", { name: "Cancelar" });
  await expect(cancel).toBeFocused();
  await expect(confirmation(window)).toContainText(
    "Se cierra la sesión en esa computadora y deja de recibir Descargas. No se borra ningún archivo, y su historial se conserva.",
  );
  await cancel.click();
  await expect(button(window, "Desvincular PORTATIL")).toBeFocused();
  await window.keyboard.press("Enter");
  await window.keyboard.press("Escape");
  await expect(confirmation(window)).toHaveCount(0);
  await expect(rows(window)).toHaveCount(2);

  const confirm = confirmation(window).getByRole("button", { name: "Desvincular" });
  api.failing = `DELETE /dispositivos/${otherId}`;
  await button(window, "Desvincular PORTATIL").click();
  await confirm.click();
  await expect(window.getByRole("alert")).toHaveText(
    "No pudimos desvincular PORTATIL La API no respondió. Inténtalo de nuevo.",
  );
  await expect(button(window, "Desvincular PORTATIL")).toBeFocused();

  api.failing = null;
  await window.keyboard.press("Enter");
  await expect(window.getByRole("alert")).toHaveCount(0);
  await confirm.click();
  await expect(rows(window)).toHaveCount(1);
  await expect(confirmation(window)).toHaveCount(0);
  await expect(window.getByRole("list", { name: "Tus Dispositivos" })).toBeFocused();
  expect(await otherDispositivo("GET", "/me")).toEqual({ reason: "Dispositivo desvinculado" });

  await focusLater(app);
  await expect(rows(window)).toHaveCount(1);
});

test("al desvincular esta PC desde otra vuelve al login, y al entrar es un Dispositivo nuevo", async ({
  opened,
  seedSession,
}) => {
  const { app, window, reopen, otherDispositivo } = opened;
  await registerLaptop(opened);
  const [, before] = await otherDispositivo("GET", "/dispositivos");
  await otherDispositivo("DELETE", `/dispositivos/${before.id}`);

  await focusLater(app);
  await expect(loginButton(window)).toBeVisible();
  await expect(window.getByRole("status")).toHaveText(
    "Desvinculaste esta computadora Lo hiciste desde otro de tus Dispositivos. Tus archivos siguen aquí. Si vuelves a entrar, contará como un Dispositivo nuevo y no bajará lo anterior.",
  );

  await expect(home(await reopen(await seedSession()))).toBeVisible();
  const after = await otherDispositivo("GET", "/dispositivos");
  expect(after).toMatchObject([{ id: otherId }, { name: thisName, downloadsSince: null }]);
  expect(after[1].id).not.toBe(before.id);
});

test.describe("con la lista fallando al abrir", () => {
  test.use({ failingAtOpen: "GET /dispositivos" });

  test("lo dice, y al reintentar se ve el Skeleton y después la lista", async ({
    opened: { api, window },
  }) => {
    await openDispositivos(window);
    await expect(window.getByRole("alert")).toHaveText("No pudimos cargar tus Dispositivos.");

    const { promise, resolve } = Promise.withResolvers<void>();
    api.held = promise;
    await button(window, "Reintentar").click();
    await expect(window.getByRole("status").getByText("Cargando tus Dispositivos")).toBeAttached();
    resolve();
    await expect(window.getByRole("alert")).toBeVisible();

    api.failing = null;
    await button(window, "Reintentar").click();
    await expect(rows(window)).toHaveCount(1);
  });
});

test("el título de la cabecera lleva a Estoy viendo desde la búsqueda, Descargas y Dispositivos", async ({
  opened: { app, window },
}) => {
  // La búsqueda ya está hecha, y es larga.
  await window.evaluate(() => scrollTo(0, 500));
  await homeButton(window).focus();
  await window.keyboard.press("Enter");
  await expect(home(window)).toBeVisible();
  await expect(results(window)).toHaveCount(0);
  await expect(window.getByRole("searchbox")).toHaveValue("");
  expect(await window.evaluate(() => scrollY)).toBe(0);

  await openDispositivos(window);
  await expect(home(window)).toHaveCount(0);
  await homeButton(window).click();
  await expect(home(window)).toBeVisible();
  await expect(title(window)).toHaveCount(0);

  await activateDownloads(app, window);
  await window.getByRole("button", { name: "Ver Descargas" }).click();
  await expect(window.getByRole("heading", { name: "Descargas", level: 1 })).toBeVisible();
  await homeButton(window).click();
  await expect(home(window)).toBeVisible();
});
