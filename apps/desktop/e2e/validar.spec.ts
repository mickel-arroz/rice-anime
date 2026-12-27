import { readdirSync, renameSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";
import { episodiosUpTo } from "../src/main/sitios/jkanime/testing.ts";
import type { DesktopApi } from "../src/shared/ipc.ts";
import {
  card,
  casilla,
  inPanel,
  newFolder,
  type Opened,
  otherId,
  panel,
  pickFolder,
  putVideos,
  tablero,
  test,
} from "./anime-fixtures.ts";
import { episodioPage } from "./fake-jkanime.ts";
import { fakeServidor } from "./fake-servidor.ts";
import { focusLater } from "./fixtures.ts";
import { ajustes, boxOf, dock } from "./pantalla.ts";

/** Lo que encontró. */
const told = (window: Page) =>
  panel(window)
    .getByRole("status")
    .filter({ hasText: /encontramos/i });
const problem = (window: Page) => panel(window).getByRole("alert");

const upTo = (last: number) => Array.from({ length: last }, (_, index) => index + 1);

/** One Piece tiene esos Episodios, y se sigue desde el 1 con su Detalle abierto. */
async function openFollowed({ window, site }: Opened, last: number) {
  site.episodios = episodiosUpTo(last);
  await card(window).click();
  await inPanel(window, "Estoy viendo").click();
  await panel(window).getByRole("radio", { name: "Episodio 1", exact: true }).click();
  await inPanel(window, "Seguir desde el 1").click();
  await expect(inPanel(window, "Dejar de ver")).toBeVisible();
}

test("al reinstalar, Validar encuentra los 26 que ya estaban, y solo se bajan los que faltan", async ({
  opened,
  startApi,
}) => {
  const { app, api, site, window, reopen, otherDispositivo } = opened;
  const servidor = fakeServidor();
  site.episodio = episodioPage({ Mp4upload: `${await startApi(servidor.listener)}/directo` });
  const folder = newFolder("Anime");
  await pickFolder(app, folder);
  await dock(window).getByRole("button", { name: "Activar" }).click();
  await ajustes(window).getByRole("button", { name: "Elegir carpeta" }).click();
  await ajustes(window).getByRole("button", { name: "Cerrar" }).click();
  await openFollowed(opened, 28);
  await expect(panel(window)).toContainText("A esta PC le faltan 28 Episodios Del 1 al 28");

  // Al seguirlo ya se valida, con la carpeta vacía: cuando termina se pide la cola.
  const sinceFollowed = () =>
    api.requests.slice(api.requests.indexOf("PUT /seguimientos/jkanime/one-piece"));
  await expect.poll(sinceFollowed).toContain("GET /descargas");
  putVideos(folder, "One Piece", ...upTo(26));
  const visits = site.requests.length;
  await inPanel(window, "Validar").click();
  await expect(told(window)).toHaveText(
    "Encontramos 26 en tu carpeta Marcamos como descargados del 1 al 26. Faltan 2: el 27 y 28.",
  );
  await expect(inPanel(window, "Validar otra vez")).toBeFocused();
  await expect(casilla(window, 1)).toContainText("Descargado");
  await expect(casilla(window, 26)).toContainText("Descargado");
  await expect(casilla(window, 27)).toContainText("Sin descargar");
  await casilla(window, 26).click();
  const path = join(folder, "One Piece", "26.mp4");
  await expect(inPanel(window, `Abrir la carpeta del Episodio 26: ${path}`)).toBeVisible();
  // Ni una visita al Sitio, ni un video.
  expect(site.requests).toHaveLength(visits);
  expect(servidor.downloads).toBe(0);
  // Todos en una petición, y los demás Dispositivos lo ven.
  const reported = () => api.requests.filter((one) => one === "POST /descargas/terminadas");
  await expect.poll(reported).toHaveLength(1);
  await otherDispositivo("PUT", "/dispositivo", { name: "Laptop", os: "macOS 15.1" });
  const enDispositivos = await otherDispositivo("GET", "/descargas/jkanime/one-piece/dispositivos");
  const [aqui] = enDispositivos.filter(
    (one: { dispositivoId: string }) => one.dispositivoId !== otherId,
  );
  expect(aqui.episodios).toHaveLength(26);

  await inPanel(window, "Validar otra vez").click();
  await expect(told(window)).toHaveText(
    "No encontramos ninguno nuevo en tu carpeta Los 26 que hay ya estaban marcados. Faltan 2: el 27 y 28.",
  );
  expect(reported()).toHaveLength(1);

  await inPanel(window, "Descargar los que faltan aquí").click();
  await expect(casilla(window, 28)).toContainText("Descargado");
  await expect(casilla(window, 27)).toContainText("Descargado");
  await expect(inPanel(window, "Validar otra vez")).toHaveCount(0);
  await expect(inPanel(window, "Validar")).toHaveCount(0);
  expect(servidor.downloads).toBe(2);
  expect(readdirSync(join(folder, "One Piece"))).toHaveLength(28);

  const reopened = await reopen();
  await reopened.getByRole("button", { name: /^One Piece .*Desde el 1/ }).click();
  await expect(
    panel(reopened).getByRole("button", { name: /^Episodio \d+, Descargado/ }),
  ).toHaveCount(28);
});

test("sin Carpeta raíz lo dice y ofrece elegirla; si se desconecta o la API falla, también", async ({
  opened,
}) => {
  const { app, api, window } = opened;
  await openFollowed(opened, 3);
  await inPanel(window, "Validar").click();
  await expect(problem(window)).toHaveText(
    "No encontramos la Carpeta raíz No has elegido ninguna.",
  );
  await expect(casilla(window, 1)).toContainText("Sin descargar");

  // Al elegirla, valida sin tener que pedirlo otra vez, y dice lo que encontró aunque a la vez valide todos.
  const folder = newFolder("Anime");
  putVideos(folder, "One Piece", 1);
  await pickFolder(app, folder);
  await inPanel(window, "Elegir carpeta").click();
  await expect(told(window)).toHaveText(
    "Encontramos 1 en tu carpeta Marcamos como descargado el 1. Faltan 2: el 2 y 3.",
  );

  renameSync(folder, `${folder} desconectada`);
  await inPanel(window, "Validar otra vez").click();
  await expect(problem(window)).toHaveText(
    `No encontramos la Carpeta raíz ${folder} no está. Si es un disco externo, conéctalo.`,
  );
  renameSync(`${folder} desconectada`, folder);

  putVideos(folder, "One Piece", 1, 2, 3);
  api.failing = "GET /fichas";
  await inPanel(window, "Validar otra vez").click();
  await expect(problem(window)).toContainText("No pudimos validar");
  api.failing = null;
  await inPanel(window, "Validar otra vez").click();
  await expect(told(window)).toHaveText(
    "Encontramos 2 en tu carpeta Marcamos como descargados el 2 y 3. Ya no falta ninguno.",
  );
});

test("lo que encontró sigue ahí al volver de elegir algo, y no si cambia la Carpeta raíz", async ({
  opened,
}) => {
  const { app, window } = opened;
  const folder = newFolder("Anime");
  putVideos(folder, "One Piece", 1);
  await pickFolder(app, folder);
  await openFollowed(opened, 3);
  await inPanel(window, "Validar").click();
  await inPanel(window, "Elegir carpeta").click();
  const found = "Encontramos 1 en tu carpeta Marcamos como descargado el 1. Faltan 2: el 2 y 3.";
  await expect(told(window)).toHaveText(found);

  for (const eleccion of ["Cambiar el inicio", "Elegir sueltos"]) {
    await inPanel(window, eleccion).click();
    await expect(told(window)).toHaveCount(0);
    await inPanel(window, "Cancelar").click();
    await expect(told(window)).toHaveText(found);
  }

  await pickFolder(app, newFolder("Otra"));
  await window.evaluate(() =>
    (globalThis as unknown as { riceAnime: DesktopApi }).riceAnime.chooseCarpetaRaiz(),
  );
  await expect(told(window)).toHaveCount(0);
  await expect(inPanel(window, "Validar")).toBeVisible();
});

test("mientras busca, lo dice solo su botón: sigue lo que había y nada se mueve", async ({
  opened,
}) => {
  const { app, api, window } = opened;
  const folder = newFolder("Anime");
  await pickFolder(app, folder);
  await openFollowed(opened, 3);
  await inPanel(window, "Validar").click();
  await inPanel(window, "Elegir carpeta").click();
  await expect(told(window)).toContainText("No encontramos ninguno en tu carpeta");

  const { promise, resolve } = Promise.withResolvers<void>();
  api.failing = "GET /fichas";
  api.held = promise;
  const before = await boxOf(tablero(window));
  const beforeButton = await boxOf(inPanel(window, "Validar otra vez"));
  await inPanel(window, "Validar otra vez").press("Enter");
  await expect(inPanel(window, "Buscando")).toBeDisabled();
  await expect(inPanel(window, "Buscando")).toBeFocused();
  await expect(tablero(window).getByText("No encontramos ninguno en tu carpeta")).toBeVisible();
  await expect(tablero(window).getByText("Buscando en tu carpeta")).toHaveClass("visually-hidden");
  expect(await boxOf(tablero(window))).toEqual(before);
  expect(await boxOf(inPanel(window, "Buscando"))).toEqual(beforeButton);
  resolve();
  await expect(problem(window)).toContainText("No pudimos validar");
});

test("sin conexión no se puede validar, y se dice por qué", async ({ opened }) => {
  const { app, api, window } = opened;
  await openFollowed(opened, 3);
  api.offline = true;
  await focusLater(app);

  await expect(inPanel(window, "Validar")).toBeDisabled();
  await expect(panel(window)).toContainText(
    "pedir una Descarga o validar hace falta conexión con la API.",
  );
});
