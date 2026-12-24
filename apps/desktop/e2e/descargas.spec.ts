import { expect, type Page } from "@playwright/test";
import {
  activateDownloads,
  card,
  newFolder,
  panel,
  pickFolder,
  skipToNextCheck,
  test,
} from "./anime-fixtures.ts";
import { search } from "./fake-jkanime.ts";
import { focusLater, home } from "./fixtures.ts";

const dock = (window: Page) => window.getByRole("region", { name: "Descargas" });
const title = (window: Page) => window.getByRole("heading", { name: "Descargas", exact: true });
const board = (window: Page) => window.getByRole("region", { name: "Por Anime" });
const casillas = (window: Page) => board(window).getByRole("button", { name: /^Episodio / });
const button = (window: Page, name: string) => window.getByRole("button", { name, exact: true });

async function follow(window: Page, start: number) {
  await card(window).click();
  await panel(window).getByRole("button", { name: "Estoy viendo" }).click();
  await panel(window)
    .getByRole("radio", { name: `Episodio ${start}`, exact: true })
    .click();
  await panel(window)
    .getByRole("button", { name: `Seguir desde el ${start}` })
    .click();
  await expect(panel(window).getByRole("button", { name: "Dejar de ver" })).toBeVisible();
  await panel(window).getByRole("button", { name: "Cerrar" }).click();
}

const upload = (...numbers: number[]) => ({
  title: "One Piece",
  imageUrl: null,
  description: null,
  episodios: numbers.map((number) => ({ number })),
});

test("al seguir un Anime sus Episodios entran en la cola, del más antiguo al más nuevo", async ({
  opened: { app, window, reopen },
}) => {
  const folder = await activateDownloads(app, window);
  await expect(dock(window)).toContainText("Al día");
  await follow(window, 9);

  await expect(dock(window)).toContainText("One Piece");
  await expect(dock(window)).toContainText("4 en cola");
  await expect(dock(window)).toContainText("Episodio 9, En cola, Episodio de inicio");
  // Con unos resultados a la vista, los reemplaza.
  await button(window, "Ver Descargas").click();
  await expect(title(window)).toBeVisible();
  await expect(dock(window)).toHaveCount(0);
  const main = window.getByRole("main");
  await expect(main).toContainText(`En ${folder}, `);
  await expect(main).toContainText("libres. Actualizado ahora. Ajustes");
  await expect(casillas(window)).toHaveText([
    /^Episodio 9, En cola, Episodio de inicio/,
    /^Episodio 10, En cola/,
    /^Episodio 11, En cola/,
    /^Episodio 12, En cola/,
  ]);

  await casillas(window).nth(1).click();
  await expect(casillas(window).nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(board(window).getByRole("status")).toHaveText(
    "Episodio 10. En cola Baja en cuanto terminen los anteriores.",
  );
  await button(window, "One Piece").click();
  await panel(window).getByRole("button", { name: "Dejar de ver" }).click();
  await panel(window).getByRole("button", { name: "Cerrar" }).click();
  await expect(main).toContainText("Todavía no hay nada que descargar");
  await button(window, "Volver a Estoy viendo").click();
  await expect(home(window)).toBeVisible();
  await expect(dock(window)).toContainText("Al día");

  await search(window, "one piece");
  await follow(window, 12);
  const reopened = await reopen();
  await expect(dock(reopened)).toContainText("1 en cola");
});

test("Actualizar y la Sincronización periódica refrescan la cola sin abrir jkanime", async ({
  opened: { site, api, app, window, otherDispositivo },
}) => {
  await activateDownloads(app, window);
  await follow(window, 12);
  await button(window, "Ver Descargas").click();
  await expect(casillas(window)).toHaveCount(1);
  // La Revisión que empieza al abrir también lee jkanime: que termine antes de contar.
  await expect.poll(() => api.requests).toContain("POST /revision/end");
  const visits = site.requests.length;

  await otherDispositivo("PUT", "/animes/one-piece", upload(13));
  await button(window, "Actualizar").click();
  await expect(casillas(window)).toHaveCount(2);
  await expect(button(window, "Actualizar")).toBeEnabled();

  await otherDispositivo("PUT", "/animes/one-piece", upload(14, 14.5));
  const restoreClock = await skipToNextCheck(app);
  await expect(casillas(window)).toHaveCount(3, { timeout: 15_000 });
  await restoreClock();

  expect(site.requests).toHaveLength(visits);
});

test("sin conexión conserva la cola y lo dice; si la API falla, deja actualizar", async ({
  opened: { api, app, window },
}) => {
  await activateDownloads(app, window);
  await follow(window, 11);
  await button(window, "Ver Descargas").click();
  await expect(casillas(window)).toHaveCount(2);
  const main = window.getByRole("main");

  api.failing = "GET /descargas";
  await button(window, "Actualizar").click();
  await expect(main).toContainText("No sabemos si hay Episodios nuevos.");
  api.failing = null;
  await button(window, "Actualizar").click();
  await expect(main).toContainText("Actualizado ahora.");

  api.offline = true;
  await focusLater(app);
  await expect(main).toContainText("Lo que ya está en cola sigue bajando.");
  await expect(main).toContainText("No sabemos si hay Episodios nuevos.");
  await expect(button(window, "Actualizar")).toBeDisabled();
  await expect(casillas(window)).toHaveCount(2);
});

test("mientras carga muestra Skeletons, y si no se pudo cargar lo dice", async ({
  opened: { api, app, window, reopen },
}) => {
  await activateDownloads(app, window);
  const { promise, resolve } = Promise.withResolvers<void>();
  api.held = promise;
  api.failing = "GET /descargas";

  const reopened = await reopen();
  await expect(home(reopened)).toBeVisible();
  await expect(dock(reopened)).toHaveCount(0);
  resolve();
  await expect(dock(reopened)).toContainText("No pudimos comprobar qué le toca a esta PC.");
  await button(reopened, "Ver Descargas").click();
  await expect(reopened.getByRole("alert")).toHaveText(
    "No pudimos comprobar qué le toca a esta PC.",
  );

  api.failing = null;
  await button(reopened, "Actualizar").click();
  await expect(reopened.getByRole("main")).toContainText("Todavía no hay nada que descargar");
});

test("si se desactiva la descarga, Descargas ofrece activarla", async ({
  opened: { app, window },
}) => {
  await activateDownloads(app, window);
  await follow(window, 12);
  await button(window, "Ver Descargas").click();
  await button(window, "Ajustes").click();
  await window.getByRole("switch", { name: "Esta PC descarga episodios" }).click();
  await window.keyboard.press("Escape");

  await expect(title(window)).toBeVisible();
  await expect(window.getByRole("main")).toContainText("Esta PC no descarga episodios");
  await expect(casillas(window)).toHaveCount(0);
  await pickFolder(app, newFolder("Series"));
  await button(window, "Activar en Ajustes").click();
  await expect(window.getByRole("dialog", { name: "Ajustes" })).toBeVisible();
});
