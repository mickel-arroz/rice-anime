import { renameSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";
import { episodiosUpTo } from "../src/main/sitios/jkanime/testing.ts";
import {
  follow,
  followElsewhere,
  newFolder,
  type Opened,
  pickFolder,
  putVideos,
  test,
} from "./anime-fixtures.ts";
import { episodioPage } from "./fake-jkanime.ts";
import { fakeServidor } from "./fake-servidor.ts";
import { focusLater, killApp } from "./fixtures.ts";
import { ajustes, boxOf, dock } from "./pantalla.ts";

/* "Validar todos", en Ajustes, y cuándo valida la app sola. */

const button = (window: Page, name: string) =>
  ajustes(window).getByRole("button", { name, exact: true });
const validar = (window: Page) => ajustes(window).getByRole("region", { name: /^Validar/ });
const status = (window: Page) => validar(window).getByRole("status");
const rows = (window: Page) => validar(window).getByRole("listitem");
const openAjustes = (window: Page) => dock(window).getByRole("button", { name: "Activar" }).click();

/** Sigue en jkanime esos Animes desde otro Dispositivo, con cuatro Episodios cada uno. */
async function followAll(opened: Opened, ...titles: string[]) {
  const { app, window } = opened;
  const episodios = [1, 2, 3, 4].map((number) => ({ number }));
  for (const title of titles) {
    const slug = title.toLowerCase().replaceAll(" ", "-");
    await followElsewhere(opened, { sitio: "jkanime", slug, title, episodios, start: 1 });
  }
  await focusLater(app);
  for (const title of titles) {
    await expect(window.getByRole("button", { name: new RegExp(`^${title} `) })).toBeVisible();
  }
}

test.describe("con lo que ya se seguía", () => {
  // En el Inicio, donde están sus cards, y sin una Revisión que los lea a la vez.
  test.use({ searchedAtOpen: false, failingAtOpen: "POST /revision/lock" });

  test("al elegir la carpeta valida todos sin pedirlo, y al volver a Ajustes se ve qué encontró", async ({
    opened,
  }) => {
    const { app, api, window, reopen } = opened;
    await followAll(opened, "Bleach", "Karin", "Trigun");
    await openAjustes(window);
    await expect(validar(window)).toContainText("Para validar, elige antes la Carpeta raíz.");
    await expect(button(window, "Validar todos")).toBeDisabled();

    // Cancelar no valida.
    await pickFolder(app, null);
    await button(window, "Elegir carpeta").click();
    await expect(status(window)).toHaveCount(0);

    const folder = newFolder("Anime");
    putVideos(folder, "Bleach", 1, 2, 3, 4);
    putVideos(folder, "Karin", 2);
    await pickFolder(app, folder);
    let answer = () => {};
    api.held = new Promise((resolve) => {
      answer = () => resolve();
    });
    api.failing = "GET /fichas/jkanime/trigun/anime";
    await button(window, "Elegir carpeta").click();
    await expect(status(window)).toHaveText(/^Buscando: \d de 3 Animes$/);
    // Se ve solo en el botón.
    await expect(status(window)).toHaveClass("visually-hidden");
    const searching = validar(window).getByRole("button", { name: /^Buscando \d de 3$/ });
    await expect(searching).toBeDisabled();

    // Sigue aunque se cierren, y al volver se ve cómo va.
    await button(window, "Cerrar").click();
    await openAjustes(window);
    await expect(status(window)).toHaveText(/^Buscando: \d de 3 Animes$/);
    await button(window, "Cerrar").click();
    answer();
    await openAjustes(window);

    // El que falló no detuvo a los demás.
    await expect(status(window)).toHaveText(
      "Encontramos 5 Episodios en 2 Animes. Faltan 3 en 1 Anime. No pudimos validar 1 Anime.",
    );
    await expect(rows(window)).toHaveCount(3);
    await expect(rows(window).filter({ hasText: "Bleach" })).toHaveText(
      "BleachEncontramos del 1 al 4.No falta ninguno",
    );
    await expect(rows(window).filter({ hasText: "Karin" })).toHaveText(
      "KarinEncontramos el 2.Faltan 3",
    );
    await expect(rows(window).filter({ hasText: "Trigun" })).toContainText("No pudimos validarlo.");

    // Al buscar otra vez, lo de antes sigue a la vista y nada se mueve hasta el resultado.
    const retry = Promise.withResolvers<void>();
    api.failing = null;
    api.slow = "GET /fichas/jkanime/trigun/anime";
    api.held = retry.promise;
    // Antes de medir, a la vista: pulsarlo desplaza el panel.
    await button(window, "Validar otra vez").hover();
    const cardBox = await boxOf(validar(window));
    const buttonBox = await boxOf(button(window, "Validar otra vez"));
    await button(window, "Validar otra vez").click();
    await expect(searching).toBeDisabled();
    await expect(validar(window).getByText(/^Encontramos 5 Episodios/)).toBeVisible();
    expect(await boxOf(validar(window))).toEqual(cardBox);
    expect(await boxOf(searching)).toEqual(buttonBox);
    retry.resolve();
    await expect(status(window)).toHaveText(
      "No encontramos ninguno nuevo en tu carpeta. Faltan 7 en 2 Animes.",
    );
    await expect(button(window, "Validar otra vez")).toBeFocused();

    // Con un disco que se desconecta, lo dice.
    renameSync(folder, `${folder} fuera`);
    await button(window, "Validar otra vez").click();
    await expect(validar(window)).toContainText(`${folder} no está.`);
    renameSync(`${folder} fuera`, folder);

    // Al abrir la app no valida sola.
    const asked = () => api.requests.filter((one) => /^GET \/fichas\/.*\/anime$/.test(one)).length;
    const before = asked();
    const reopened = await reopen();
    await openAjustes(reopened);
    await expect(button(reopened, "Validar todos")).toBeEnabled();
    await expect(status(reopened)).toHaveCount(0);
    expect(asked()).toBe(before);
  });

  test("si su proceso termina de golpe a media validación, lo encontrado queda y no sigue sola al abrir", async ({
    opened,
  }) => {
    const { api, reopenApp, reopen } = opened;
    // La primera vez que se abre, Chromium tarda unos segundos en guardar la clave con la que se cifra la
    // sesión: si termina antes, hay que volver a entrar. Al cerrarla bien ya está guardada.
    const app = await reopenApp();
    const window = await app.firstWindow();
    // Karin va en medio, se empiece por donde se empiece.
    await followAll({ ...opened, app, window }, "Bleach", "Karin", "Trigun");
    const folder = newFolder("Anime");
    putVideos(folder, "Bleach", 1, 2);
    putVideos(folder, "Karin", 1);
    putVideos(folder, "Trigun", 1, 2);
    api.held = new Promise(() => {});
    api.failing = "GET /fichas/jkanime/karin/anime";
    await openAjustes(window);
    await pickFolder(app, folder);
    await button(window, "Elegir carpeta").click();
    await expect(status(window)).toHaveText("Buscando: 1 de 3 Animes");
    await killApp(app);

    api.failing = null;
    const asked = () => api.requests.filter((one) => /^GET \/fichas\/.*\/anime$/.test(one)).length;
    const before = asked();
    const reopened = await reopen();
    await openAjustes(reopened);
    await expect(button(reopened, "Validar todos")).toBeEnabled();
    await expect(status(reopened)).toHaveCount(0);
    expect(asked()).toBe(before);

    // Los 2 del que terminó ya están: solo encuentra los otros.
    await button(reopened, "Validar todos").click();
    await expect(status(reopened)).toHaveText(
      "Encontramos 3 Episodios en 2 Animes. Faltan 7 en 3 Animes.",
    );
  });

  test("al cambiar de carpeta busca en la nueva, y dice qué encontró en ella", async ({
    opened,
  }) => {
    const { app, window } = opened;
    await followAll(opened, "One Piece");
    const [primera, segunda] = [newFolder("Primera"), newFolder("Segunda")];
    putVideos(primera, "One Piece", 1);
    putVideos(segunda, "One Piece", 1, 2);
    await openAjustes(window);
    await pickFolder(app, primera);
    await button(window, "Elegir carpeta").click();
    await expect(status(window)).toHaveText(
      "Encontramos 1 Episodio en 1 Anime. Faltan 3 en 1 Anime.",
    );

    await pickFolder(app, segunda);
    await button(window, "Cambiar carpeta").click();
    await expect(status(window)).toHaveText(
      "Encontramos 1 Episodio en 1 Anime. Faltan 2 en 1 Anime.",
    );
    await button(window, "Cerrar").click();
    await window.getByRole("button", { name: /^One Piece / }).click();
    const detalle = window.getByRole("dialog", { name: "One Piece" });
    // El 1 ya estaba descargado: solo cambió dónde está.
    await detalle.getByRole("button", { name: /^Episodio 1, Descargado/ }).click();
    const path = join(segunda, "One Piece", "01.mp4");
    await expect(
      detalle.getByRole("button", { name: `Abrir la carpeta del Episodio 1: ${path}` }),
    ).toBeVisible();
  });

  test("sin conexión no se puede, tampoco al cambiar de carpeta, y se dice por qué", async ({
    opened,
  }) => {
    const { app, api, window } = opened;
    await followAll(opened, "Bleach");
    await openAjustes(window);
    api.offline = true;
    await focusLater(app);
    await expect(validar(window)).toContainText("Sin conexión con la API no se puede validar.");
    await expect(button(window, "Validar todos")).toBeDisabled();

    const folder = newFolder("Anime");
    putVideos(folder, "Bleach", 1);
    await pickFolder(app, folder);
    await button(window, "Elegir carpeta").click();
    await expect(status(window)).toContainText("No buscamos en la carpeta que elegiste");

    api.offline = false;
    await focusLater(app);
    await button(window, "Validar todos").click();
    await expect(status(window)).toHaveText(
      "Encontramos 1 Episodio en 1 Anime. Faltan 3 en 1 Anime.",
    );
  });
});

test("al empezar a seguir un Anime no se vuelve a bajar lo que ya estaba", async ({
  opened,
  startApi,
}) => {
  const { app, site, window, reopen } = opened;
  const servidor = fakeServidor();
  site.episodio = episodioPage({ Mp4upload: `${await startApi(servidor.listener)}/directo` });
  site.episodios = episodiosUpTo(3);
  const folder = newFolder("Anime");
  putVideos(folder, "One Piece", 1, 2, 3);
  await pickFolder(app, folder);
  await openAjustes(window);
  await expect(validar(window)).toContainText("Para validar, elige antes la Carpeta raíz.");
  await button(window, "Elegir carpeta").click();
  await expect(validar(window)).toContainText("Todavía no sigues ningún Anime.");
  await button(window, "Cerrar").click();

  await follow(window, 1);

  const reopened = await reopen();
  await reopened.getByRole("button", { name: /^One Piece .*Desde el 1/ }).click();
  await expect(
    reopened
      .getByRole("dialog", { name: "One Piece" })
      .getByRole("button", { name: /^Episodio \d, Descargado/ }),
  ).toHaveCount(3);
  expect(servidor.downloads).toBe(0);
});
