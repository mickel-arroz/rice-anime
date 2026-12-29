import { readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";
import { activateDownloads, card, episodios, panel, saveInPlace, test } from "./anime-fixtures.ts";
import { busqueda, episodioWith, onePiece } from "./fake-animeav1.ts";
import { episodioPage } from "./fake-jkanime.ts";
import { fakeServidor } from "./fake-servidor.ts";
import { catchLinks, home } from "./fixtures.ts";
import { button, search, searchInJkanime, soloNuevos } from "./pantalla.ts";

// Las Fichas solo cambian a mano: la app no llega a saber qué hay que emparejar.
test.use({ failingAtOpen: "GET /emparejamientos", searchedAtOpen: false });

const fichas = (window: Page) => panel(window).getByRole("region", { name: "Fichas" });
const fila = (window: Page, sitio: string) =>
  fichas(window)
    .getByRole("listitem")
    .filter({ has: window.getByRole("heading", { name: sitio }) });
const elegir = (window: Page, sitio: string) =>
  window.getByRole("dialog", { name: `Elegir la Ficha de ${sitio}` });
const candidatas = (window: Page) => window.getByRole("radiogroup").getByRole("radio");
const usar = (window: Page) => button(window, "Usar esta Ficha");
const offline = "hace falta conexión con la API.";

test("elige la Ficha de jkanime aunque numere distinto, y antes de guardarla elige otra vez el inicio", async ({
  opened: { animeav1, site, api, app, window },
}) => {
  animeav1.result = busqueda(1);
  animeav1.anime = onePiece(30);
  await search(window, "one piece");
  await card(window).click();
  await expect(fila(window, "AnimeAV1")).toContainText("Episodios del 1 al 30.");
  await expect(fila(window, "jkanime")).toContainText("Todavía no ha hecho falta.");
  // Con una sola no se puede cambiar ni quitar.
  await expect(
    fila(window, "AnimeAV1").getByRole("button", { name: /Cambiar|Quitar|Elegir/ }),
  ).toHaveCount(0);
  // Aunque no lo siga, lleva a su página, y a la de cada Episodio, donde se conoce.
  const urls = await catchLinks(app);
  await button(window, "AnimeAV1: ver el Anime y sus Episodios, en el navegador").click();
  await button(window, "Ver el Episodio 30 en AnimeAV1, en el navegador").click();
  await expect
    .poll(urls)
    .toEqual(["https://animeav1.com/media/one-piece", "https://animeav1.com/media/one-piece/30"]);
  await expect(fila(window, "jkanime").getByRole("button", { name: /navegador/ })).toHaveCount(0);
  await button(window, "Estoy viendo").click();
  await button(window, "Seguir desde el 30").click();
  await expect(button(window, "Dejar de ver")).toBeVisible();

  await button(window, "Elegir la Ficha de jkanime").click();
  await expect(
    window.getByRole("heading", { name: "¿Cuál es este Anime en jkanime?" }),
  ).toBeFocused();
  await expect(elegir(window, "jkanime")).toContainText("En AnimeAV1 hay Episodios del 1 al 30.");
  await expect(window.getByRole("searchbox", { name: "Buscar este Anime en jkanime" })).toHaveValue(
    "One Piece",
  );
  await expect(candidatas(window)).toHaveCount(22);
  expect(site.searches).toEqual(["/buscar/One Piece/"]);
  // Ninguna viene elegida.
  await expect(window.getByRole("radio", { checked: true })).toHaveCount(0);
  await expect(usar(window)).toHaveAttribute("aria-disabled", "true");
  await candidatas(window).first().click();
  await expect(elegir(window, "jkanime")).toContainText(
    "Episodios del 1 al 12. En AnimeAV1 llega al 30: puede ser otra temporada.",
  );

  // Hasta aquí no se ha guardado nada.
  const saves = () => api.requests.filter((one) => /^PUT .*\/anime\//.test(one));
  await usar(window).click();
  await expect(elegir(window, "jkanime")).toContainText(
    "La Ficha de jkanime llega al Episodio 12, y tú empiezas en el 30. Nada cambia hasta que guardes.",
  );
  await expect(window.getByRole("radio", { name: "Episodio 12", exact: true })).toBeFocused();
  await expect(window.getByRole("radio", { name: "Episodio 12", exact: true })).toBeChecked();
  await button(window, "Volver").click();
  await expect(candidatas(window).first()).toBeChecked();
  await expect(usar(window)).toBeFocused();
  expect(saves()).toEqual([]);

  await usar(window).click();
  await soloNuevos(window).click();
  await expect(button(window, "Guardar solo los nuevos")).toBeVisible();
  await window.getByRole("radio", { name: "Episodio 11", exact: true }).click();
  await saveInPlace(
    { api, window },
    {
      name: "Guardar desde el 11",
      beside: "Volver",
      request: "PUT /fichas/animeav1/one-piece/anime/",
    },
  );
  await expect(fichas(window).getByRole("heading", { name: "Fichas" })).toBeFocused();
  await expect(fila(window, "jkanime")).toContainText("Episodios del 1 al 12. La elegiste tú.");
  await expect(fichas(window)).toContainText("Si una es de otro, cámbiala o quítala.");
  expect(saves()).toHaveLength(1);
  // La página de la candidata se leyó una sola vez.
  expect(site.requests.filter((url) => url === "/one-piece/")).toHaveLength(1);
  await panel(window).getByRole("button", { name: "Cerrar" }).click();
  await button(window, "Volver a Estoy viendo").click();
  await expect(home(window)).toContainText("Desde el 11.");
});

test("al elegir otra vez el inicio manda el estado de AnimeAV1, aunque se siguiera por la de jkanime", async ({
  opened: { animeav1, window },
}) => {
  animeav1.result = busqueda(1);
  animeav1.anime = onePiece(12, { isFinished: true });
  // En jkanime sigue en emisión.
  await searchInJkanime(window, "one piece");
  await card(window).click();
  await button(window, "Estoy viendo").click();
  await soloNuevos(window).click();
  await button(window, "Seguir solo los nuevos").click();
  await expect(button(window, "Dejar de ver")).toBeVisible();
  await panel(window).getByRole("button", { name: "Cerrar" }).click();

  await search(window, "one piece");
  await card(window).click();
  await button(window, "Elegir la Ficha de jkanime").click();
  await candidatas(window).first().click();
  await usar(window).click();
  await expect(elegir(window, "jkanime")).toContainText("tú empiezas en el 13.");
  // Está finalizado: no hay nuevos entre lo que elegir.
  await expect(elegir(window, "jkanime")).toContainText("Desde el Episodio 12");
  await expect(soloNuevos(window)).toHaveCount(0);
});

test("sin la API no se guarda, se dice por qué y sigue lo elegido", async ({
  opened: { animeav1, api, window },
}) => {
  animeav1.result = busqueda(1);
  animeav1.anime = onePiece(12);
  await search(window, "one piece");
  await card(window).click();
  await button(window, "Elegir la Ficha de jkanime").click();
  await candidatas(window).first().click();
  await expect(elegir(window, "jkanime")).toContainText(
    "Episodios del 1 al 12, igual que en AnimeAV1.",
  );

  api.failing = "PUT /fichas/animeav1/one-piece/anime/";
  await usar(window).click();
  await expect(window.getByRole("alert")).toContainText(
    "No pudimos guardar la Ficha La API no respondió. Inténtalo de nuevo.",
  );
  await expect(candidatas(window).first()).toBeChecked();

  api.offline = true;
  await usar(window).click();
  await expect(elegir(window, "jkanime")).toContainText(offline);
  await expect(usar(window)).toHaveAttribute("aria-disabled", "true");
  await expect(candidatas(window).first()).toBeChecked();
  await button(window, "Volver").click();
  await expect(button(window, "Elegir la Ficha de jkanime")).toBeFocused();
  await expect(button(window, "Elegir la Ficha de jkanime")).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await expect(panel(window)).toContainText(offline);
  await expect(fila(window, "jkanime")).toContainText("Todavía no ha hecho falta.");
});

test("un Anime con las dos Fichas se ve con la de AnimeAV1 aunque no se siga y se abra desde jkanime", async ({
  opened: { animeav1, window },
}) => {
  animeav1.result = busqueda(1);
  animeav1.anime = onePiece(11);
  await search(window, "one piece");
  await card(window).click();
  await button(window, "Elegir la Ficha de jkanime").click();
  await candidatas(window).first().click();
  await usar(window).click();
  await expect(fila(window, "jkanime")).toContainText("La elegiste tú.");
  // El 12 solo está en jkanime.
  await expect(episodios(window)).toHaveCount(12);
  await panel(window).getByRole("button", { name: "Cerrar" }).click();
  const reads = () => animeav1.requests.filter((url) => url === "/media/one-piece");
  expect(reads()).toHaveLength(1);

  await searchInJkanime(window, "one piece");
  await card(window).click();
  await expect.poll(reads).toHaveLength(2);
  await expect(episodios(window)).toHaveCount(12);
});

test("lo que bajó de la Ficha que se quita se ofrece otra vez, y solo se baja si se pide", async ({
  opened: { animeav1, site, app, window },
  startApi,
}) => {
  const servidor = fakeServidor();
  const player = `${await startApi(servidor.listener)}/directo`;
  site.episodio = episodioPage({ VOE: player });
  animeav1.episodio = episodioWith({ MP4Upload: player });
  animeav1.result = busqueda(1);
  animeav1.anime = onePiece(12);
  const folder = await activateDownloads(app, window);
  await searchInJkanime(window, "one piece");
  await card(window).click();
  await expect(fichas(window)).toContainText("El nombre y la portada salen de jkanime.");
  await button(window, "Estoy viendo").click();
  await button(window, "Seguir desde el 12").click();
  await expect(panel(window)).toContainText("En esta PC: 1 descargado");
  expect(servidor.downloads).toBe(1);

  // Al elegir la de AnimeAV1, todo sale de ella, con el panel abierto.
  await button(window, "Elegir la Ficha de AnimeAV1").click();
  await candidatas(window).first().click();
  await usar(window).click();
  await expect(fila(window, "AnimeAV1")).toContainText("La elegiste tú.");
  await expect(fichas(window).getByRole("heading", { name: "Fichas" })).toBeFocused();
  await expect(panel(window).locator("img").first()).toHaveAttribute(
    "src",
    /^https:\/\/cdn\.animeav1\.com\//,
  );
  const offer = panel(window).getByText("1 Episodio salió de la Ficha que quitaste");
  await expect(offer).toHaveCount(0);

  await button(window, "Quitar la Ficha de jkanime").click();
  const dialog = window.getByRole("alertdialog", { name: "¿Quitar la Ficha de jkanime?" });
  await expect(dialog.getByRole("button", { name: "Cancelar" })).toBeFocused();
  await window.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(button(window, "Quitar la Ficha de jkanime")).toBeFocused();
  await button(window, "Quitar la Ficha de jkanime").click();
  await dialog.getByRole("button", { name: "Quitar Ficha" }).click();
  await expect(fila(window, "jkanime")).toContainText("Dijiste que no está aquí.");
  await expect(fichas(window).getByRole("heading", { name: "Fichas" })).toBeFocused();

  // La oferta sigue al cerrar y abrir el Detalle, y nada baja solo.
  await expect(offer).toBeVisible();
  await panel(window).getByRole("button", { name: "Cerrar" }).click();
  await button(window, "Volver a Estoy viendo").click();
  await home(window)
    .getByRole("button", { name: /One Piece/ })
    .first()
    .click();
  await expect(offer).toBeVisible();
  expect(servidor.downloads).toBe(1);
  expect(animeav1.requests).not.toContain("/media/one-piece/12");

  await button(window, "Volver a descargarlo").click();
  await expect(offer).toHaveCount(0);
  await expect.poll(() => servidor.downloads).toBe(2);
  await expect(panel(window)).toContainText("En esta PC: 1 descargado");
  expect(animeav1.requests).toContain("/media/one-piece/12");
  expect(readdirSync(folder)).toEqual(["One Piece"]);
  expect(readdirSync(join(folder, "One Piece"))).toEqual(["12.mp4"]);
  await expect(episodios(window).first()).toBeVisible();
});
