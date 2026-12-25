import { expect, type Page } from "@playwright/test";
import { panel, skipToNextCheck, test } from "./anime-fixtures.ts";
import { mainWindow } from "./fixtures.ts";

// Sin esto, la primera Revisión terminaría nada más abrir la app.
test.use({ failingAtOpen: "POST /revision/lock" });

const column = (window: Page) => window.getByRole("complementary");
const items = (window: Page) => column(window).getByRole("listitem");
const strip = (window: Page) => window.getByRole("status").first();
const firstTitle = "Kikansha no Mahou wa Tokubetsu desu 2nd Season";
const image = (id: string) =>
  `https://cdn.jkdesa.com/assets/images/animes/video/image/jkvideo_${id}.jpg`;

test("antes de la primera Revisión lo explica, y al hacerla muestra la lista en orden", async ({
  opened: { site, api, app, window, reopen },
}) => {
  await expect(column(window)).toContainText("Esta lista se llena con la primera Revisión");
  // Mirar la columna no consulta jkanime.
  expect(site.homeVisits).toBe(0);

  api.failing = null;
  const restoreClock = await skipToNextCheck(app);
  await expect(items(window)).toHaveCount(70, { timeout: 20_000 });
  await restoreClock();

  await expect(items(window).first().getByRole("button")).toHaveAccessibleName(
    `${firstTitle} , Episodio 12`,
  );
  await expect(items(window).nth(1)).toContainText("Juuou Mujin Dandivine");
  await expect(items(window).first().locator("img")).toHaveAttribute(
    "src",
    image("f4cf5aea12df557d8b8556d63edfc6e1"),
  );
  // También durante una búsqueda, que ocupa la columna principal.
  await expect(window.getByRole("heading", { name: /^Resultados de/ })).toBeVisible();

  // Al volver a abrir sale de la API, aunque jkanime falle.
  site.home = { status: 503, html: "" };
  const reopened = await reopen();
  await expect(items(reopened)).toHaveCount(70);
  expect(site.homeVisits).toBe(1);
});

test("pulsar uno abre su Anime, sin hacer pasar un Episodio suelto por su lista", async ({
  opened: { site, api, app, window },
}) => {
  api.failing = null;
  const restoreClock = await skipToNextCheck(app);
  await expect(items(window)).toHaveCount(70, { timeout: 20_000 });
  await restoreClock();
  const normal = site.anime;
  site.anime = { status: 503, html: "" };

  await items(window).first().getByRole("button").click();
  const detail = window.getByRole("dialog", { name: firstTitle });
  await expect(detail.getByRole("alert")).toContainText("jkanime no respondió");
  await expect(detail).toContainText("Solo conocemos 1 Episodio");
  await expect(detail).not.toContainText("detectado");
  // Sin su lista no se puede sugerir desde dónde seguirlo.
  await expect(detail.getByRole("button", { name: "Estoy viendo" })).toHaveCount(0);
  // La imagen de la lista es la de un Episodio, no su portada.
  await expect(detail.locator("img")).toHaveCount(0);

  // El jkanime falso responde a todo con One Piece y sus 12 Episodios.
  const { promise, resolve } = Promise.withResolvers<void>();
  site.anime = normal;
  site.held = promise;
  await detail.getByRole("button", { name: "Reintentar" }).click();
  await expect(detail).toContainText("Leyendo Episodios");
  await expect(detail.getByRole("listitem")).toHaveCount(0);
  resolve();
  await expect(panel(window)).toContainText("12 Episodios, el último detectado");
  await panel(window).getByRole("button", { name: "Estoy viendo" }).click();
  await expect(panel(window).getByRole("button", { name: "Seguir desde el 12" })).toBeEnabled();
});

test("se pone al día cuando otro Dispositivo completa una Revisión", async ({
  opened: { site, api, app, window, otherDispositivo },
}) => {
  await expect(column(window)).toContainText("Esta lista se llena");
  // La app tiene que conocer cómo estaba antes de que el otro revise.
  await otherDispositivo("POST", "/revision/lock");
  api.failing = null;
  let restoreClock = await skipToNextCheck(app);
  await expect(strip(window)).toHaveText("Otro Dispositivo está revisando jkanime", {
    timeout: 20_000,
  });
  await expect(window.getByText("Sin Revisiones todavía")).toBeVisible();
  await restoreClock();
  const ultimo = { sitio: "jkanime", slug: "karin", title: "Karin", number: 6.5, imageUrl: null };
  await otherDispositivo("PUT", "/revision/ultimos-agregados", [ultimo]);
  await otherDispositivo("POST", "/revision/end", { result: "completed" });
  restoreClock = await skipToNextCheck(app);

  await expect(items(window)).toHaveCount(1, { timeout: 20_000 });
  await expect(items(window)).toContainText("6.5");
  await restoreClock();
  expect(site.homeVisits).toBe(0);
});

test("muestra Skeletons mientras carga, y si la API falla se puede reintentar", async ({
  opened: { api, reopen, otherDispositivo },
}) => {
  // El otro Dispositivo sigue revisando: si revisara la app, la lista cargaría sin "Reintentar".
  await otherDispositivo("POST", "/revision/lock");
  const ultimo = { sitio: "jkanime", slug: "karin", title: "Karin", number: 6.5, imageUrl: null };
  await otherDispositivo("PUT", "/revision/ultimos-agregados", [ultimo]);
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
