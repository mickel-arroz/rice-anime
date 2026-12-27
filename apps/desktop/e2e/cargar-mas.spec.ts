import { expect, type Page } from "@playwright/test";
import { panel, test } from "./anime-fixtures.ts";
import { textosQueNoSeLeen } from "./contraste.ts";
import { encontrados, onePiece } from "./fake-animeav1.ts";
import { home, setFocused, setTheme, verificationPage } from "./fixtures.ts";
import { button, results, search, strip } from "./pantalla.ts";

test.use({ searchedAtOpen: false });

const tipos = ["TV Anime", "Película", "OVA"];
/** Los Animes de ese número a ese otro. Cada tres hay una serie, una película y una OVA. */
const animes = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, index) => {
    const id = from + index;
    return { id, slug: `faro-${id}`, title: `Faro ${id}`, tipo: tipos[(id - 1) % 3] ?? "" };
  });
const primera = encontrados(animes(1, 20), { page: 1, pages: 3 });
/** Su primer Anime ya estaba en la anterior. */
const segunda = encontrados(animes(20, 39), { page: 2, pages: 3 });
const tercera = encontrados(animes(40, 44), { page: 3, pages: 3 });

const titles = (window: Page) => results(window).getByRole("button");
/** Lo que oye un lector de pantalla. */
const count = (window: Page) => window.getByRole("main").getByRole("status");
const noHayMas = (window: Page) => window.getByText("No hay más resultados.");
const filtrarPor = async (window: Page, tipo: string) => {
  await window.getByRole("button", { name: /^Filtrar/ }).click();
  await window.getByRole("menuitemcheckbox", { name: tipo, exact: true }).click();
  await window.keyboard.press("Escape");
};
const topOf = async (window: Page, nth: number) =>
  Math.round((await results(window).nth(nth).boundingBox())?.y ?? Number.NaN);

test("carga las páginas de una en una, solo si se pide, sin repetir Animes ni perder el foco", async ({
  opened: { animeav1, window },
}) => {
  const catalogo = () => animeav1.requests.filter((url) => url.startsWith("/catalogo"));
  Object.assign(animeav1, { result: primera, morePages: { 2: segunda, 3: tercera } });
  await search(window, "faro");
  await expect(results(window)).toHaveCount(20);
  await expect(count(window)).toHaveText("20 Animes encontrados, y hay más");
  await expect(noHayMas(window)).toHaveCount(0);
  await window.evaluate(() => scrollTo(0, document.body.scrollHeight));
  expect(catalogo()).toEqual(["/catalogo?search=faro"]);

  const held = Promise.withResolvers<void>();
  animeav1.heldMorePages = held.promise;
  await button(window, "Cargar más").focus();
  const before = await topOf(window, 19);
  await window.keyboard.press("Enter");
  await expect(button(window, "Cargando")).toBeDisabled();
  await expect(button(window, "Cargando")).toBeFocused();
  await expect(count(window)).toHaveText("Cargando más resultados de AnimeAV1");
  // Mientras carga no se pide otra vez, y lo que se veía sigue ahí.
  await window.keyboard.press("Enter");
  await button(window, "Cargando").click({ force: true });
  await expect(results(window)).toHaveCount(20);
  held.resolve();

  await expect(results(window)).toHaveCount(39);
  await expect(titles(window).nth(20)).toHaveAccessibleName("Faro 21");
  await expect(count(window)).toHaveText("39 Animes encontrados, y hay más");
  await expect(button(window, "Cargar más")).toBeFocused();
  expect(await topOf(window, 19)).toBe(before);
  expect(catalogo()).toEqual(["/catalogo?search=faro", "/catalogo?search=faro&page=2"]);

  // La última: el botón se va, y el foco pasa al primero que llegó.
  await window.keyboard.press("Enter");
  await expect(results(window)).toHaveCount(44);
  await expect(button(window, "Cargar más")).toHaveCount(0);
  await expect(noHayMas(window)).toBeVisible();
  await expect(count(window)).toHaveText("44 Animes encontrados");
  await expect(titles(window).nth(39)).toBeFocused();
  await expect(titles(window).nth(39)).toHaveAccessibleName("Faro 40");
  expect(catalogo()).toHaveLength(3);
});

test("el filtro vale para lo que se carga, y dice que puede haber más", async ({
  opened: { animeav1, window },
}) => {
  const [soloSeries, conOva] = [animes(1, 20), animes(21, 40)].map((page) =>
    page.map((anime) => ({ ...anime, tipo: "TV Anime" })),
  );
  if (!soloSeries || !conOva?.[4]) throw new Error("Faltan Animes");
  conOva[4].tipo = "OVA";
  animeav1.result = encontrados(soloSeries, { page: 1, pages: 3 });
  animeav1.morePages = {
    2: encontrados(conOva, { page: 2, pages: 3 }),
    3: encontrados(animes(43, 44), { page: 3, pages: 3 }),
  };
  await search(window, "faro");
  await expect(results(window)).toHaveCount(20);
  await filtrarPor(window, "OVA");
  await expect(
    window.getByText(
      "De los 20 que cargaron, ninguno es así. Puedes cargar más o quitar los filtros.",
    ),
  ).toBeVisible();
  await expect(count(window)).toHaveText(
    "Con el filtro, 0 de 20 Animes encontrados. Puede haber más",
  );
  const puedeHaberMas = window.getByText(/^El filtro mira los \d+ que ya cargaron/);
  await expect(puedeHaberMas).toHaveText("El filtro mira los 20 que ya cargaron. Puede haber más.");

  await button(window, "Cargar más").click();
  await expect(titles(window)).toHaveText(["Faro 25 OVA"]);
  await expect(puedeHaberMas).toContainText("los 40 que ya cargaron");

  // De la última, una serie y una película, no pasa ninguno: el foco se queda en lo que dice que no hay más.
  await button(window, "Cargar más").click();
  await expect(noHayMas(window)).toBeFocused();
  await expect(titles(window)).toHaveText(["Faro 25 OVA"]);
  await expect(puedeHaberMas).toHaveCount(0);
  await expect(count(window)).toHaveText("Con el filtro, 1 de 42 Animes encontrados");
});

test("si falla, lo cargado sigue ahí y se reintenta, sin pasar a jkanime", async ({
  opened: { animeav1, site, window },
}) => {
  const down = { status: 503, html: "" };
  animeav1.result = primera;
  await search(window, "faro");
  await expect(results(window)).toHaveCount(20);

  // AnimeAV1 deja de responder entero.
  Object.assign(animeav1, { morePages: { 2: down }, home: down });
  await button(window, "Cargar más").click();
  const problem = window.getByRole("main").getByRole("alert");
  await expect(problem).toHaveText("AnimeAV1 no respondió. Lo que ya cargó sigue aquí.");
  await expect(button(window, "Reintentar")).toBeFocused();
  await expect(results(window)).toHaveCount(20);
  await expect(count(window)).toHaveText("20 Animes encontrados, y hay más");
  expect(site.requests).toEqual([]);
  for (const theme of ["dark", "light"] as const) {
    await setTheme(window, theme);
    expect(await textosQueNoSeLeen(window)).toEqual([]);
  }

  // Sigue descansando: falla igual, y lo vuelve a decir.
  await button(window, "Reintentar").click();
  await expect(problem).toBeVisible();
  await expect(results(window)).toHaveCount(20);
});

test("si solo falla esa página, al reintentar llega", async ({ opened: { animeav1, window } }) => {
  animeav1.result = primera;
  animeav1.morePages = { 2: { status: 503, html: "" } };
  await search(window, "faro");
  await button(window, "Cargar más").click();
  await expect(button(window, "Reintentar")).toBeEnabled();

  animeav1.morePages = { 2: segunda };
  await button(window, "Reintentar").click();
  await expect(results(window)).toHaveCount(39);
  await expect(window.getByRole("main").getByRole("alert")).toHaveCount(0);
  await expect(button(window, "Cargar más")).toBeFocused();
});

test("si esa página pide la verificación lo dice, y al pasarla se puede reintentar", async ({
  opened: { animeav1, app, window, animeav1Url },
}) => {
  Object.assign(animeav1, { result: primera, morePages: { 2: segunda } });
  await setFocused(app, true);
  await search(window, "faro");
  await expect(results(window)).toHaveCount(20);

  animeav1.protected = true;
  await button(window, "Cargar más").click();
  await expect(
    window.getByText("AnimeAV1 pide una verificación. Cuando la pases, vuelve a intentarlo."),
  ).toBeVisible();
  await expect(results(window)).toHaveCount(20);
  const page = await verificationPage(app, animeav1Url);
  await page.getByText("Verifique que es un ser humano").click();
  await expect(strip(window)).not.toContainText("verificación");

  await button(window, "Reintentar").click();
  await expect(results(window)).toHaveCount(39);
});

test("buscar otra cosa, pasar a jkanime o cerrar descarta la página que venía en camino", async ({
  opened: { animeav1, window },
}) => {
  const held = Promise.withResolvers<void>();
  Object.assign(animeav1, { result: primera, morePages: { 2: segunda } });
  animeav1.heldMorePages = held.promise;
  const loadMore = async () => {
    await button(window, "Cargar más").click();
    await expect(button(window, "Cargando")).toBeVisible();
  };
  await search(window, "faro");
  await loadMore();

  // jkanime no dice si tiene más.
  await button(window, "Buscar en jkanime").click();
  await expect(results(window)).toHaveCount(22);
  await expect(button(window, "Cargar más")).toHaveCount(0);
  await expect(noHayMas(window)).toHaveCount(0);
  // A AnimeAV1 le quedan páginas: no se sabe si alguno solo está aquí.
  await expect(results(window).getByText("Solo en jkanime")).toHaveCount(0);
  await button(window, "Volver a los de AnimeAV1").click();
  await expect(results(window)).toHaveCount(20);
  await expect(button(window, "Cargar más")).toBeEnabled();

  await loadMore();
  animeav1.result = encontrados(animes(60, 62));
  await search(window, "otra");
  await expect(results(window)).toHaveCount(3);
  held.resolve();
  await expect(noHayMas(window)).toBeVisible();
  // Lo que llegara tarde ya habría llegado con esto.
  animeav1.anime = onePiece(3);
  await titles(window).first().click();
  await window.getByRole("dialog").getByRole("button", { name: "Cerrar" }).click();
  await expect(results(window)).toHaveCount(3);

  const again = Promise.withResolvers<void>();
  animeav1.heldMorePages = again.promise;
  animeav1.result = primera;
  await search(window, "faro");
  await loadMore();
  await button(window, "Volver a Estoy viendo").click();
  again.resolve();
  await expect(home(window)).toBeVisible();
  await expect(panel(window)).toHaveCount(0);
  await expect(results(window)).toHaveCount(0);
});
