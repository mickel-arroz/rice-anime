import { readdirSync } from "node:fs";
import { join, parse } from "node:path";
import { expect, type Page } from "@playwright/test";
import { card, newFolder, type Opened, panel, pickFolder, test } from "./anime-fixtures.ts";
import { episodioPage } from "./fake-jkanime.ts";
import { fakeServidor } from "./fake-servidor.ts";
import { focusLater } from "./fixtures.ts";
import { dock } from "./pantalla.ts";

const inPanel = (window: Page, name: string) =>
  panel(window).getByRole("button", { name, exact: true });
const casilla = (window: Page, number: number) =>
  panel(window).getByRole("button", { name: new RegExp(`^Episodio ${number},`) });
const told = (window: Page) =>
  panel(window)
    .getByRole("status")
    .filter({ hasText: /^Episodio / });
const elsewhere = (window: Page) =>
  panel(window).getByRole("list", { name: "En tus otros Dispositivos" }).getByRole("listitem");
const ajustes = (window: Page) => window.getByRole("dialog", { name: "Ajustes" });

/** Algo que ya pasó con un Episodio en el otro Dispositivo. */
const finishThere = (
  { otherDispositivo }: Opened,
  number: number,
  result: "completed" | "failed",
) =>
  otherDispositivo("POST", "/descargas", {
    sitio: "jkanime",
    slug: "one-piece",
    ...{ number, result, reason: null, videoServer: null, attempts: 1, sizeBytes: null },
    startedAt: new Date().toISOString(),
  });

/** Sigue el Anime desde el 10, y la Laptop ya bajó el 9 y el 11, y no pudo con el 12. */
async function openFollowed(opened: Opened) {
  const { window, app, otherDispositivo } = opened;
  await card(window).click();
  await inPanel(window, "Estoy viendo").click();
  await panel(window).getByRole("radio", { name: "Episodio 10", exact: true }).click();
  await inPanel(window, "Seguir desde el 10").click();
  await expect(inPanel(window, "Dejar de ver")).toBeVisible();
  await otherDispositivo("PUT", "/dispositivo", { name: "Laptop", os: "macOS 15.1" });
  await finishThere(opened, 9, "completed");
  await finishThere(opened, 11, "completed");
  await finishThere(opened, 12, "failed");
  // Llega con la Sincronización, con el Detalle abierto.
  await focusLater(app);
  await expect(casilla(window, 11)).toContainText("también en Laptop");
}

/** El selector de carpetas del sistema se queda abierto hasta que se cancele. */
async function holdPicker(app: Opened["app"]) {
  await app.evaluate(({ dialog }) => {
    dialog.showOpenDialog = () =>
      new Promise((resolve) => {
        const cancel = () => resolve({ canceled: true, filePaths: [] });
        Object.assign(globalThis, { cancelPicker: cancel });
      });
  });
  return {
    cancel: () =>
      app.evaluate(() => (globalThis as unknown as { cancelPicker(): void }).cancelPicker()),
  };
}

/** Los Episodios se bajan de verdad, de un Servidor de video falso. */
async function serveVideos(
  { site }: Opened,
  startApi: (listener: ReturnType<typeof fakeServidor>["listener"]) => Promise<string>,
) {
  const servidor = fakeServidor();
  site.episodio = episodioPage({ Mp4upload: `${await startApi(servidor.listener)}/directo` });
  return servidor;
}

test("dice dónde está cada Episodio, y lo baja también aquí sin activar la descarga", async ({
  opened,
  startApi,
}) => {
  const { app, api, window } = opened;
  await serveVideos(opened, startApi);
  await openFollowed(opened);
  await expect(panel(window)).toContainText(
    "Esta PC no descarga sola. Puedes pedirle Episodios a mano.",
  );
  await expect(casilla(window, 9)).toHaveText(/^Episodio 9, Sin descargar, también en Laptop/);
  await expect(casilla(window, 12)).not.toContainText("también en");
  await expect(panel(window)).toContainText("Descargado en Laptop");

  await casilla(window, 12).click();
  await expect(told(window)).toContainText("Episodio 12. Sin descargar");
  await expect(elsewhere(window)).toHaveText(["LaptopDescarga fallida, ahora"]);
  await casilla(window, 10).click();
  await expect(elsewhere(window)).toHaveText(["LaptopNo lo tiene"]);
  await expect(inPanel(window, "Descargar también aquí")).toHaveCount(0);
  await casilla(window, 9).click();
  await expect(told(window)).toHaveText(
    "Episodio 9. No está en esta PC Se descargó en otro Dispositivo.",
  );
  await expect(elsewhere(window)).toHaveText(["LaptopDescargado, ahora"]);

  // Sin Carpeta raíz, primero la pide. Si se cancela, no se pide nada.
  const asked = () => api.requests.filter((one) => one === "POST /descargas/solicitudes").length;
  await pickFolder(app, null);
  await inPanel(window, "Descargar también aquí").click();
  await expect(inPanel(window, "Descargar también aquí")).toBeEnabled();
  expect(asked()).toBe(0);

  const folder = newFolder("Anime");
  await pickFolder(app, folder);
  await inPanel(window, "Descargar también aquí").click();
  await expect(told(window)).toContainText("Episodio 9. Descargado Bajó");
  expect(asked()).toBe(1);
  expect(readdirSync(join(folder, "One Piece"))).toEqual(["09.mp4"]);

  // Sigue sin descargar sola.
  await inPanel(window, "Cerrar").click();
  await expect(dock(window)).toContainText("Esta PC no descarga episodios");
});

test("Descargar los que faltan aquí los pide en orden, y el pie y Descargas muestran la cola", async ({
  opened,
  startApi,
}) => {
  const { app, window } = opened;
  const servidor = await serveVideos(opened, startApi);
  const video = Promise.withResolvers<void>();
  servidor.held = video.promise;
  await openFollowed(opened);
  await expect(panel(window)).toContainText(
    "A esta PC le faltan 3 Episodios Del 10 al 12, desde tu Episodio de inicio.",
  );
  const folder = newFolder("Anime");
  await pickFolder(app, folder);
  await inPanel(window, "Descargar los que faltan aquí").click();

  await expect(casilla(window, 10)).toContainText("Bajando");
  await expect(casilla(window, 11)).toContainText("En cola");
  await expect(casilla(window, 12)).toContainText("En cola");
  await expect(inPanel(window, "Descargar los que faltan aquí")).toHaveCount(0);
  await inPanel(window, "Cerrar").click();
  await expect(dock(window)).toContainText("2 en cola");
  await window.getByRole("button", { name: "Ver Descargas" }).click();
  await expect(window.getByRole("region", { name: "Descarga en curso" })).toContainText("50 %");
  video.resolve();

  await expect(window.getByRole("region", { name: "Por Anime" })).toContainText("Al día");
  expect(readdirSync(join(folder, "One Piece"))).toEqual(["10.mp4", "11.mp4", "12.mp4"]);
  // Lo que bajó sigue a la vista, y se vuelve a ofrecer activarla.
  await expect(window.getByRole("main")).toContainText("Esta PC no descarga episodios");
});

test("una carpeta que no sirve abre Ajustes con el motivo, y no pide nada", async ({ opened }) => {
  const { app, api, window } = opened;
  await openFollowed(opened);
  await pickFolder(app, parse(process.cwd()).root);
  await inPanel(window, "Descargar los que faltan aquí").click();

  await expect(ajustes(window).getByRole("alert")).toContainText("No se puede usar");
  expect(api.requests.some((one) => one.startsWith("POST /descargas/solicitudes"))).toBe(false);
  await ajustes(window).getByRole("button", { name: "Cerrar" }).click();
  await expect(panel(window)).toBeVisible();
  await expect(casilla(window, 10)).toContainText("Sin descargar");
});

test("si no se pudo pedir lo dice; si no se sabe lo de los demás, también; y sin conexión no deja", async ({
  opened,
}) => {
  const { app, api, window } = opened;
  await pickFolder(app, newFolder("Anime"));
  await openFollowed(opened);
  await casilla(window, 11).click();
  api.failing = "POST /descargas/solicitudes";
  await inPanel(window, "Descargar también aquí").click();
  await expect(panel(window).getByRole("alert")).toHaveText(
    "No pudimos ponerla en la cola. Inténtalo de nuevo.",
  );
  await inPanel(window, "Descargar los que faltan aquí").click();
  await expect(panel(window).getByRole("alert")).toHaveText(
    "No pudimos poner en la cola los que faltan. Inténtalo de nuevo.",
  );
  api.failing = null;

  api.offline = true;
  await focusLater(app);
  await expect(panel(window)).toContainText(
    "Para seguir, cambiar el inicio, dejar de ver, cambiar una Ficha, pedir una Descarga o validar hace falta conexión con la API.",
  );
  await expect(inPanel(window, "Descargar también aquí")).toBeDisabled();
  await expect(inPanel(window, "Descargar los que faltan aquí")).toBeDisabled();

  // Lo último que se supo sigue a la vista.
  await inPanel(window, "Cerrar").click();
  await window.getByRole("button", { name: "One Piece Estoy viendo", exact: true }).click();
  await expect(casilla(window, 11)).toContainText("también en Laptop");
});

test("al pedir una Descarga con el teclado, el foco no se pierde", async ({ opened, startApi }) => {
  const { app, api, window } = opened;
  await serveVideos(opened, startApi);
  await openFollowed(opened);
  await casilla(window, 9).click();
  const one = inPanel(window, "Descargar también aquí");
  const faltan = inPanel(window, "Descargar los que faltan aquí");

  for (const button of [one, faltan]) {
    // Mientras el selector de carpetas está abierto, y al cancelarlo.
    const picker = await holdPicker(app);
    await button.press("Enter");
    await expect(button).toBeDisabled();
    await expect(button).toBeFocused();
    await picker.cancel();
    await expect(button).toBeEnabled();
    await expect(button).toBeFocused();

    // Con una carpeta que no sirve, al cerrar Ajustes.
    await pickFolder(app, parse(process.cwd()).root);
    await button.press("Enter");
    await ajustes(window).getByRole("button", { name: "Cerrar" }).click();
    await expect(button).toBeEnabled();
    await expect(button).toBeFocused();
  }

  await pickFolder(app, newFolder("Anime"));
  api.failing = "POST /descargas/solicitudes";
  for (const button of [one, faltan]) {
    await button.press("Enter");
    await expect(panel(window).getByRole("alert")).toBeVisible();
    await expect(button).toBeEnabled();
    await expect(button).toBeFocused();
  }
  api.failing = null;

  // Si sale bien, el botón desaparece: el foco queda en lo que se dice de ese Episodio, o en todos.
  await one.press("Enter");
  await expect(one).toHaveCount(0);
  await expect(window.locator(":focus")).toHaveText(/^Episodio 9\. /);
  await faltan.press("Enter");
  await expect(faltan).toHaveCount(0);
  await expect(panel(window).getByRole("region", { name: "Episodios" })).toBeFocused();
});

test.describe("sin poder saber qué tienen los demás", () => {
  test.use({ failingAtOpen: "GET /descargas/jkanime/one-piece/dispositivos" });

  test("lo dice, en vez de decir que no lo tienen", async ({ opened }) => {
    const { app, window, otherDispositivo } = opened;
    await otherDispositivo("PUT", "/dispositivo", { name: "Laptop", os: "macOS 15.1" });
    await focusLater(app);
    await card(window).click();
    await inPanel(window, "Estoy viendo").click();
    await inPanel(window, "Seguir desde el 12").click();
    await casilla(window, 12).click();
    await expect(elsewhere(window)).toHaveText(["LaptopNo pudimos comprobarlo"]);
  });
});
