import { mkdirSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";
import { episodiosUpTo } from "../src/main/sitios/jkanime/testing.ts";
import {
  card,
  newFolder,
  type Opened,
  otherId,
  panel,
  pickFolder,
  test,
} from "./anime-fixtures.ts";
import { episodioPage } from "./fake-jkanime.ts";
import { fakeServidor } from "./fake-servidor.ts";
import { focusLater } from "./fixtures.ts";
import { dock } from "./pantalla.ts";

const inPanel = (window: Page, name: string) =>
  panel(window).getByRole("button", { name, exact: true });
const casilla = (window: Page, number: number) =>
  panel(window).getByRole("button", { name: new RegExp(`^Episodio ${number},`) });
/** Lo que encontró. */
const told = (window: Page) =>
  panel(window)
    .getByRole("status")
    .filter({ hasText: /encontramos/i });
const problem = (window: Page) => panel(window).getByRole("alert");
const ajustes = (window: Page) => window.getByRole("dialog", { name: "Ajustes" });

/** Pone en una Carpeta raíz los videos de One Piece que ya estaban. */
function putVideos(folder: string, ...numbers: number[]) {
  mkdirSync(join(folder, "One Piece"), { recursive: true });
  for (const number of numbers) {
    writeFileSync(join(folder, "One Piece", `${String(number).padStart(2, "0")}.mp4`), "un video");
  }
}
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

  // Al seguirlo ya se validó, y la carpeta estaba vacía.
  putVideos(folder, ...upTo(26));
  const visits = site.requests.length;
  await inPanel(window, "Validar").click();
  await expect(told(window)).toHaveText(
    "Encontramos 26 en tu carpeta Marcamos como descargados del 1 al 26. Faltan 2: el 27 y 28.",
  );
  await expect(inPanel(window, "Validar otra vez")).toBeFocused();
  await expect(casilla(window, 1)).toContainText("Descargado");
  await expect(casilla(window, 26)).toContainText("Descargado");
  await expect(casilla(window, 27)).toContainText("No se descarga");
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
  await expect(casilla(window, 1)).toContainText("No se descarga");

  // Al elegirla, valida sin tener que pedirlo otra vez, y dice lo que encontró aunque a la vez valide todos.
  const folder = newFolder("Anime");
  putVideos(folder, 1);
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

  putVideos(folder, 1, 2, 3);
  api.failing = "GET /fichas";
  await inPanel(window, "Validar otra vez").click();
  await expect(problem(window)).toContainText("No pudimos validar");
  api.failing = null;
  await inPanel(window, "Validar otra vez").click();
  await expect(told(window)).toHaveText(
    "Encontramos 2 en tu carpeta Marcamos como descargados el 2 y 3. Ya no falta ninguno.",
  );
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
