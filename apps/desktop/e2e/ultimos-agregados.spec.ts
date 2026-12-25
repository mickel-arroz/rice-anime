import { expect, type Page } from "@playwright/test";
import { panel, skipToNextCheck, test } from "./anime-fixtures.ts";
import { mainWindow } from "./fixtures.ts";
import { strip } from "./pantalla.ts";

// Sin esto, la primera Revisión terminaría nada más abrir la app.
test.use({ failingAtOpen: "POST /revision/lock" });

const column = (window: Page) => window.getByRole("complementary");
const items = (window: Page) => column(window).getByRole("listitem");
const firstTitle = "Hyouken no Majutsushi ga Sekai wo Suberu II";

test("antes de la primera Revisión lo explica, y al hacerla muestra la lista en orden", async ({
  opened: { animeav1, site, api, app, window, reopen },
}) => {
  await expect(column(window)).toContainText("Esta lista se llena con la primera Revisión");
  // Mirar la columna no consulta ningún Sitio.
  expect(animeav1.homeVisits).toBe(0);

  api.failing = null;
  const restoreClock = await skipToNextCheck(app);
  await expect(items(window)).toHaveCount(20, { timeout: 20_000 });
  await restoreClock();

  await expect(items(window).first().getByRole("button")).toHaveAccessibleName(
    `${firstTitle} , Episodio 12`,
  );
  await expect(items(window).nth(1)).toContainText("Tetsuryou! Meet with Tetsudou Musume");
  await expect(items(window).first().locator("img")).toHaveAttribute(
    "src",
    "https://cdn.animeav1.com/thumbnails/4487.jpg",
  );
  // También durante una búsqueda, que ocupa la columna principal.
  await expect(window.getByRole("heading", { name: /^Resultados de/ })).toBeVisible();

  // Al volver a abrir sale de la API, aunque AnimeAV1 falle.
  animeav1.home = { status: 503, html: "" };
  const reopened = await reopen();
  await expect(items(reopened)).toHaveCount(20);
  expect(animeav1.homeVisits).toBe(1);
  // La lista es solo de AnimeAV1.
  expect(site.homeVisits).toBe(0);
});

test("pulsar uno abre su Anime, sin hacer pasar un Episodio suelto por su lista", async ({
  opened: { animeav1, api, app, window },
}) => {
  api.failing = null;
  const restoreClock = await skipToNextCheck(app);
  await expect(items(window)).toHaveCount(20, { timeout: 20_000 });
  await restoreClock();
  const normal = animeav1.anime;
  animeav1.anime = { status: 503, html: "" };

  await items(window).first().getByRole("button").click();
  const detail = window.getByRole("dialog", { name: firstTitle });
  await expect(detail.getByRole("alert")).toContainText("AnimeAV1 no respondió");
  await expect(detail).toContainText("Solo conocemos 1 Episodio");
  await expect(detail).not.toContainText("detectado");
  // Sin su lista no se puede sugerir desde dónde seguirlo.
  await expect(detail.getByRole("button", { name: "Estoy viendo" })).toHaveCount(0);
  // La imagen de la lista es la de un Episodio, no su portada.
  await expect(detail.locator("img")).toHaveCount(0);

  // El AnimeAV1 falso responde a todo con One Piece y sus 1180 Episodios.
  const { promise, resolve } = Promise.withResolvers<void>();
  animeav1.anime = normal;
  animeav1.heldAnime = promise;
  await detail.getByRole("button", { name: "Reintentar" }).click();
  await expect(detail).toContainText("Leyendo el Anime en AnimeAV1");
  const tablero = detail.getByRole("region", { name: "Episodios", exact: true });
  await expect(tablero.getByRole("listitem")).toHaveCount(0);
  await expect(detail.getByRole("region", { name: "Fichas" })).toContainText(
    /Solo conocemos el Episodio \d+/,
  );
  resolve();
  await expect(panel(window)).toContainText("1180 Episodios, el último detectado");
  await expect(panel(window)).toContainText("Episodios del 1 al 1180.");
  await panel(window).getByRole("button", { name: "Estoy viendo" }).click();
  await expect(panel(window).getByRole("button", { name: "Seguir desde el 1180" })).toBeEnabled();
});

test("se pone al día cuando otro Dispositivo completa una Revisión", async ({
  opened: { animeav1, api, app, window, otherDispositivo },
}) => {
  await expect(column(window)).toContainText("Esta lista se llena");
  // La app tiene que conocer cómo estaba antes de que el otro revise.
  await otherDispositivo("POST", "/revision/lock");
  api.failing = null;
  let restoreClock = await skipToNextCheck(app);
  await expect(strip(window)).toContainText("Otro Dispositivo está revisando", {
    timeout: 20_000,
  });
  await expect(window.getByText("Sin Revisiones todavía")).toBeVisible();
  await restoreClock();
  const ultimo = { sitio: "jkanime", slug: "karin", title: "Karin", number: 6.5, imageUrl: null };
  await otherDispositivo("PUT", "/revision/ultimos-agregados", {
    ultimos: [ultimo],
    nuevos: [],
  });
  await otherDispositivo("POST", "/revision/end", { result: "completed" });
  restoreClock = await skipToNextCheck(app);

  await expect(items(window)).toHaveCount(1, { timeout: 20_000 });
  await expect(items(window)).toContainText("6.5");
  await restoreClock();
  expect(animeav1.homeVisits).toBe(0);
});

test("muestra Skeletons mientras carga, y si la API falla se puede reintentar", async ({
  opened: { api, reopen, otherDispositivo },
}) => {
  // El otro Dispositivo sigue revisando: si revisara la app, la lista cargaría sin "Reintentar".
  await otherDispositivo("POST", "/revision/lock");
  const ultimo = { sitio: "jkanime", slug: "karin", title: "Karin", number: 6.5, imageUrl: null };
  await otherDispositivo("PUT", "/revision/ultimos-agregados", {
    ultimos: [ultimo],
    nuevos: [],
  });
  const { promise, resolve } = Promise.withResolvers<void>();
  api.failing = "GET /ultimos-agregados";
  api.held = promise;
  const window = await reopen();
  await expect(column(window).locator("[aria-busy=true]")).toBeVisible();
  await expect(column(window).getByText("Cargando los Últimos agregados")).toBeAttached();

  resolve();
  await expect(column(window).getByRole("alert")).toHaveText(
    "No pudimos cargar los Últimos agregados.",
  );
  api.failing = null;
  await column(window).getByRole("button", { name: "Reintentar" }).click();
  await expect(items(window)).toHaveCount(1);

  // Sin conexión sigue a la vista lo que ya cargó.
  api.offline = true;
  await window.waitForTimeout(500);
  await expect(items(window)).toHaveCount(1);
});

test("en una ventana estrecha se encoge y, si no cabe, va debajo", async ({
  opened: { app, window },
}) => {
  const own = await mainWindow(app);
  const resize = (width: number) =>
    own.evaluate((own, width) => own.setContentSize(width, 700), width);
  const boxes = async () => {
    const [main, aside] = await Promise.all([
      window.getByRole("main").boundingBox(),
      column(window).boundingBox(),
    ]);
    if (!main || !aside) throw new Error("Falta una columna");
    return { main, aside };
  };

  await resize(1100);
  await expect.poll(async () => (await boxes()).aside.width).toBe(320);
  await resize(800);
  await expect.poll(async () => (await boxes()).aside.width).toBeLessThan(260);
  const { main, aside } = await boxes();
  expect(aside.x).toBeGreaterThan(main.x + main.width);
  await resize(600);
  await expect.poll(async () => (await boxes()).aside.x).toBe(32);
  const narrow = await boxes();
  expect(narrow.aside.y).toBeGreaterThanOrEqual(narrow.main.y + narrow.main.height);
  // Nada se sale de lado.
  expect(
    await window.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0);
});
