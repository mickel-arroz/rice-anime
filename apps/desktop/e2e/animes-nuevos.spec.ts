import { expect, type Page } from "@playwright/test";
import { activateDownloads, type Opened, skipToNextCheck, test } from "./anime-fixtures.ts";
import { type AnimeAgregado, inicio, paginaDe } from "./fake-animeav1.ts";
import { openAccountMenu } from "./fixtures.ts";
import { button, search } from "./pantalla.ts";

// La primera Revisión espera a que AnimeAV1 tenga lo que dice cada test.
test.use({ failingAtOpen: "POST /revision/lock", searchedAtOpen: false });

const seccion = (window: Page) => window.getByRole("region", { name: "Animes nuevos" });
const cards = (window: Page) =>
  window.getByRole("list", { name: "Animes nuevos" }).getByRole("listitem");
const detalle = (window: Page, title: string) => window.getByRole("dialog", { name: title });

const gravedad = { id: 9001, slug: "cero-gravedad", title: "Cero Gravedad", daysAgo: 1 };
const sastre = { id: 9002, slug: "sastre-de-nubes", title: "El Sastre de Nubes", daysAgo: 3 };
const farero = {
  ...{ id: 9003, slug: "farero", daysAgo: 6.9 },
  title: "Reencarné como el farero más débil del reino, ".repeat(5).trim(),
};
const anunciado = { id: 9004, slug: "anunciado", title: "Todavía sin Episodios", daysAgo: 0.5 };
const antiguo = { id: 9005, slug: "antiguo", title: "De hace dos meses", daysAgo: 60 };

/** AnimeAV1 los añadió, y cada uno tiene ya tantos Episodios. */
function agregar({ animeav1 }: Opened, animes: [AnimeAgregado, number][]) {
  animeav1.home = inicio(animes.map(([anime]) => anime));
  for (const [anime, last] of animes) animeav1.otherAnimes[anime.slug] = paginaDe(anime, last);
}

/** La app hace una Revisión entera. */
async function revisar({ api, app }: Opened) {
  const ends = () => api.requests.filter((one) => one === "POST /revision/end").length;
  const before = ends();
  api.failing = null;
  const restoreClock = await skipToNextCheck(app);
  await expect.poll(ends, { timeout: 60_000 }).toBe(before + 1);
  await restoreClock();
}

test("tras una Revisión salen los de los últimos 7 días que ya tienen Episodios, y abren su Detalle", async ({
  opened,
}) => {
  const { animeav1, window, reopen } = opened;
  await expect(seccion(window)).toHaveCount(0);
  agregar(opened, [
    [anunciado, 0],
    [sastre, 13],
    [gravedad, 1],
    [antiguo, 12],
  ]);
  await revisar(opened);

  await expect(cards(window)).toHaveText([gravedad.title, sastre.title]);
  await expect(cards(window).first().locator("img")).toHaveAttribute(
    "src",
    "https://cdn.animeav1.com/covers/9001.jpg",
  );
  // Todo salió de una sola visita al inicio.
  expect(animeav1.homeVisits).toBe(1);

  await button(window, gravedad.title).click();
  await expect(detalle(window, gravedad.title)).toContainText("1 Episodio");
  await detalle(window, gravedad.title).getByRole("button", { name: "Cerrar" }).click();

  // Los guarda la API.
  await expect(cards(await reopen())).toHaveCount(2);
});

test("solo se ve en “Estoy viendo”", async ({ opened }) => {
  const { app, window } = opened;
  agregar(opened, [[gravedad, 1]]);
  await revisar(opened);
  await expect(seccion(window)).toBeVisible();
  // Con esto hay cómo ir a Descargas.
  await activateDownloads(app, window);

  await search(window, "one piece");
  await expect(window.getByRole("heading", { name: /^Resultados de/ })).toBeVisible();
  await expect(seccion(window)).toHaveCount(0);

  const home = button(window, "rice-anime, ir a Estoy viendo");
  await home.click();
  await expect(seccion(window)).toBeVisible();
  await button(window, "Ver Descargas").click();
  await expect(window.getByRole("heading", { name: "Descargas", exact: true })).toBeVisible();
  await expect(seccion(window)).toHaveCount(0);

  await home.click();
  await expect(seccion(window)).toBeVisible();
  await openAccountMenu(window);
  await button(window, "Dispositivos").click();
  await expect(
    window.getByRole("heading", { name: "Dispositivos", exact: true, level: 1 }),
  ).toBeVisible();
  await expect(seccion(window)).toHaveCount(0);
});

test("al seguir uno sale en el momento, vuelve si no se pudo guardar, y también al dejar de seguirlo", async ({
  opened,
}) => {
  const { api, window } = opened;
  agregar(opened, [
    [gravedad, 1],
    [sastre, 13],
  ]);
  await revisar(opened);
  await expect(cards(window)).toHaveCount(2);

  // La API todavía no contestó, y ya no está.
  const { promise, resolve } = Promise.withResolvers<void>();
  api.failing = "PUT /seguimientos";
  api.held = promise;
  const detail = detalle(window, gravedad.title);
  await cards(window).first().getByRole("button").click();
  await detail.getByRole("button", { name: "Estoy viendo" }).click();
  await detail.getByRole("button", { name: "Seguir desde el 1" }).click();
  await expect(cards(window)).toHaveText([sastre.title]);
  resolve();
  await expect(detail.getByRole("alert")).toBeVisible();
  await expect(cards(window)).toHaveText([gravedad.title, sastre.title]);

  api.failing = null;
  await detail.getByRole("button", { name: /^(Seguir desde el 1|Reintentar)$/ }).click();
  await expect(detail.getByRole("button", { name: "Dejar de ver" })).toBeEnabled();
  await expect(cards(window)).toHaveText([sastre.title]);

  await detail.getByRole("button", { name: "Dejar de ver" }).click();
  await expect(cards(window)).toHaveText([gravedad.title, sastre.title]);
});

test("sin conexión se ven los últimos que cargó, y si no cargaron no se pinta nada", async ({
  opened,
}) => {
  const { api, app, window, reopen } = opened;
  agregar(opened, [[gravedad, 1]]);
  await revisar(opened);
  await expect(cards(window)).toHaveCount(1);

  api.offline = true;
  const restoreClock = await skipToNextCheck(app, 2);
  await expect(window.getByText("Sin conexión", { exact: true })).toBeVisible();
  await restoreClock();
  await expect(cards(window)).toHaveCount(1);

  api.offline = false;
  api.failing = "GET /animes-nuevos";
  const reopened = await reopen();
  await expect(reopened.getByRole("complementary").getByRole("listitem")).toHaveCount(20);
  await expect(seccion(reopened)).toHaveCount(0);
  await expect(reopened.getByRole("main")).not.toContainText("Animes nuevos");
});

test("se pone al día con lo que hizo otro Dispositivo: los suyos aparecen, y el que se sigue ahí sale", async ({
  opened: { api, app, window, otherDispositivo },
}) => {
  // La app tiene que conocer cómo estaba antes de que el otro revise.
  await otherDispositivo("POST", "/revision/lock");
  api.failing = null;
  let restoreClock = await skipToNextCheck(app);
  await expect(window.getByText("Otro Dispositivo está revisando").first()).toBeVisible();
  await restoreClock();
  const { slug, title, daysAgo } = gravedad;
  const imageUrl = "https://cdn.animeav1.com/covers/9001.jpg";
  const addedAt = new Date(Date.now() - daysAgo * 86_400_000).toISOString();
  const ficha = { sitio: "animeav1", slug, title };
  await otherDispositivo("PUT", "/revision/ultimos-agregados", {
    ultimos: [{ ...ficha, number: 1, imageUrl: null }],
    nuevos: [{ ...ficha, imageUrl, addedAt }],
  });
  await otherDispositivo("POST", "/revision/end", { result: "completed" });
  restoreClock = await skipToNextCheck(app, 2);
  await expect(cards(window)).toHaveText([title]);
  await restoreClock();

  await otherDispositivo("PUT", `/seguimientos/animeav1/${slug}`, { startEpisodio: 1 });
  restoreClock = await skipToNextCheck(app, 3);
  await expect(seccion(window)).toHaveCount(0);
  await restoreClock();
});

test("un nombre de más de 200 letras se corta en dos líneas, sin tapar la carátula ni agrandar la card", async ({
  opened,
}) => {
  const { window } = opened;
  expect(farero.title.length).toBeGreaterThan(200);
  agregar(opened, [
    [gravedad, 1],
    [farero, 1],
  ]);
  await revisar(opened);
  await expect(cards(window)).toHaveCount(2);

  const card = cards(window).nth(1);
  const name = card.getByTitle(farero.title);
  await expect(name).toHaveText(farero.title);
  const box = async (locator: typeof card) => {
    const found = await locator.boundingBox();
    if (!found) throw new Error("No está a la vista");
    return found;
  };
  const [corta, larga] = [await box(cards(window).first()), await box(card)];
  expect({ width: larga.width, height: larga.height }).toEqual({ width: 300, height: 100 });
  expect({ width: corta.width, height: corta.height }).toEqual({ width: 300, height: 100 });
  const [image, text] = [await box(card.locator("img")), await box(name)];
  expect(text.x).toBeGreaterThanOrEqual(image.x + image.width);
  // Dos líneas de 14 px, con su interlineado.
  expect(text.height).toBeLessThan(42);
});

test("la fila se desplaza de lado sin mover la página, y sin carátula queda el hueco de siempre", async ({
  opened,
}) => {
  const { window } = opened;
  await window.route("https://cdn.animeav1.com/covers/9100.jpg", (route) => route.abort());
  const varios = Array.from({ length: 6 }, (_, index) => ({
    ...{ id: 9100 + index, slug: `nuevo-${index}`, title: `Nuevo ${index}` },
    daysAgo: 1 + index / 10,
  }));
  agregar(
    opened,
    varios.map((anime) => [anime, 1]),
  );
  await revisar(opened);
  await expect(cards(window)).toHaveCount(6);
  await expect(cards(window).first().locator("img")).toHaveCount(0);
  await expect(cards(window).nth(1).locator("img")).toHaveCount(1);

  await expect(cards(window).last()).not.toBeInViewport();
  await window.getByRole("list", { name: "Animes nuevos" }).hover();
  await window.mouse.wheel(3000, 0);
  await expect(cards(window).last()).toBeInViewport({ ratio: 1 });
  expect(
    await window.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0);
});
