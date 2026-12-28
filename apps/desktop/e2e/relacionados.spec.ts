import { expect, type Locator, type Page } from "@playwright/test";
import { fixture as jkanimeFixture } from "../src/main/sitios/jkanime/testing.ts";
import { card, type Opened, test } from "./anime-fixtures.ts";
import {
  conRelacionados,
  type EnRelacionados,
  encontrados,
  onePiece,
  paginaDe,
} from "./fake-animeav1.ts";
import { button, search } from "./pantalla.ts";

/* La línea de tiempo del Detalle, con los Animes relacionados. */

test.use({ failingAtOpen: "POST /revision/lock", searchedAtOpen: false });

const detalle = (window: Page, title: string) =>
  window.getByRole("dialog", { name: title, exact: true });
const linea = (window: Page) => window.getByRole("region", { name: "Relacionados" });
const enLinea = (window: Page) => linea(window).getByRole("listitem");
/** Lo que se lee en cada uno, en el orden en que se ve. */
const textos = async (window: Page) =>
  (await enLinea(window).allInnerTexts()).map((text) => text.replace(/\s+/g, " ").trim());

const [precuela, sequel] = [1, 2];
const primera = { id: 9101, slug: "faro", title: "Faro de Sal", startDate: "2019-04-05" };
const pelicula = { id: 9102, slug: "faro-pelicula", title: "La Marea", startDate: "2021-08-20" };
const segunda = { id: 9103, slug: "faro-2", title: "Faro de Sal 2", startDate: "2023-01-10" };
const tercera = { id: 9104, slug: "faro-3", title: "Faro de Sal 3", startDate: "2025-10-03" };
const anunciada = { id: 9105, slug: "faro-4", title: "Faro de Sal 4", startDate: "2999-01-01" };
const sinFecha = { id: 9106, slug: "faro-corto", title: "Faro de Sal: Corto", startDate: null };

/** El panel ya terminó de entrar. */
const entered = (panel: Locator) =>
  panel.evaluate((dialog) =>
    Promise.all(dialog.getAnimations().map(({ finished }) => finished)).then(() => {}),
  );

type Obra = Omit<EnRelacionados, "relation">;
const pagina = ({ id, slug, title, startDate }: Obra, relacionados: EnRelacionados[] = []) =>
  conRelacionados(paginaDe({ id, slug, title, daysAgo: 0 }, 12), startDate ?? "", relacionados);

/** AnimeAV1 tiene esas obras. La segunda es la que nombra a todas las demás. */
function publicar({ animeav1 }: Pick<Opened, "animeav1">) {
  animeav1.otherAnimes = {
    faro: pagina(primera, [{ ...segunda, relation: sequel }]),
    "faro-pelicula": pagina(pelicula),
    "faro-3": pagina(tercera),
    "faro-2": pagina(segunda, [
      { ...anunciada, relation: sequel },
      { ...sinFecha, relation: 99 },
      { ...tercera, relation: sequel },
      { ...pelicula, relation: 5 },
      { ...primera, relation: precuela },
    ]),
  };
  animeav1.result = encontrados([
    { ...segunda, tipo: "TV Anime" },
    { ...primera, tipo: "TV Anime" },
    { ...pelicula, tipo: "Película" },
    { ...tercera, tipo: "ONA" },
  ]);
}

async function abrir(window: Page, title: string) {
  await search(window, "faro de sal");
  await button(window, title).click();
  await expect(detalle(window, title)).toContainText("12 Episodios");
}

test("van del más antiguo al más nuevo con el abierto en su lugar, y se pasa de uno a otro", async ({
  opened,
}) => {
  const { animeav1, window } = opened;
  publicar(opened);
  await abrir(window, segunda.title);

  // El tipo llega después, con una sola búsqueda. El que no se estrenó no sale.
  await expect(enLinea(window).nth(1)).toContainText("Película");
  expect(await textos(window)).toEqual([
    "2019 Precuela Faro de Sal Serie",
    "2021 Historia paralela La Marea Película",
    "2023 Este Anime Faro de Sal 2 Serie",
    "2025 Secuela Faro de Sal 3 ONA",
    "Faro de Sal: Corto",
  ]);
  expect(animeav1.searches).toHaveLength(2);
  const abierto = enLinea(window).nth(2);
  await expect(abierto.locator("[aria-current=true]")).toHaveCount(1);
  await expect(abierto.getByRole("button")).toHaveCount(0);
  await expect(button(window, primera.title).last()).toHaveAccessibleDescription(
    "Precuela 2019 Serie",
  );

  await enLinea(window).getByRole("button", { name: primera.title, exact: true }).click();
  await expect(detalle(window, primera.title)).toContainText("12 Episodios");
  await expect(window.getByRole("dialog")).toHaveCount(1);
  expect(await textos(window)).toEqual([
    "2019 Este Anime Faro de Sal Serie",
    "2023 Secuela Faro de Sal 2 Serie",
  ]);

  // Se vuelve por el mismo camino, y al cerrar se está donde se empezó.
  await enLinea(window).getByRole("button", { name: segunda.title, exact: true }).click();
  await expect(detalle(window, segunda.title)).toBeVisible();
  await expect(enLinea(window)).toHaveCount(5);
  await detalle(window, segunda.title).getByRole("button", { name: "Cerrar" }).click();
  await expect(window.getByRole("dialog")).toHaveCount(0);
  expect(await window.evaluate(() => document.activeElement?.textContent)).toContain(segunda.title);
});

test("uno que ya se sigue se abre como desde “Estoy viendo”, y desde él se puede seguir otro", async ({
  opened,
}) => {
  const { window } = opened;
  publicar(opened);
  const seguir = async (title: string) => {
    const own = detalle(window, title);
    await own.getByRole("button", { name: "Estoy viendo", exact: true }).click();
    // Mientras se elige el Episodio de inicio solo se pregunta eso.
    await expect(linea(window)).toHaveCount(0);
    await own.getByRole("button", { name: "Seguir desde el 12" }).click();
    await expect(own.getByRole("button", { name: "Dejar de ver" })).toBeVisible();
    await expect(linea(window)).toBeVisible();
  };
  await abrir(window, segunda.title);
  await seguir(segunda.title);

  await enLinea(window).getByRole("button", { name: primera.title, exact: true }).click();
  await expect(detalle(window, primera.title)).toContainText("12 Episodios");
  await seguir(primera.title);

  await enLinea(window).getByRole("button", { name: segunda.title, exact: true }).click();
  await expect(
    detalle(window, segunda.title).getByRole("button", { name: "Dejar de ver" }),
  ).toBeVisible();
});

test("sin relacionados, o si la página no se pudo leer, no hay sección", async ({ opened }) => {
  const { animeav1, window } = opened;
  publicar(opened);
  await abrir(window, pelicula.title);
  await expect(detalle(window, pelicula.title)).not.toContainText("Buscando");
  await expect(window.getByText("Relacionados")).toHaveCount(0);
  await window.keyboard.press("Escape");

  // Lo guardado está a la vista, con su aviso y nada más.
  await button(window, segunda.title).click();
  await expect(enLinea(window)).toHaveCount(5);
  await window.keyboard.press("Escape");
  animeav1.otherAnimes[segunda.slug] = { status: 503, html: "" };
  await button(window, segunda.title).click();
  await expect(detalle(window, segunda.title).getByRole("alert")).toBeVisible();
  await expect(detalle(window, segunda.title)).toContainText("12 Episodios");
  await expect(window.getByText("Relacionados")).toHaveCount(0);
});

test("mientras se leen hay un hueco con su forma, que se quita si no tiene ninguno", async ({
  opened,
}) => {
  const { animeav1, window } = opened;
  publicar(opened);
  await window.setViewportSize({ width: 1100, height: 1300 });
  await search(window, "faro de sal");
  for (const [{ title }, count] of [
    [segunda, 5],
    [pelicula, 0],
  ] as const) {
    const { promise, resolve } = Promise.withResolvers<void>();
    animeav1.heldAnime = promise;
    await button(window, title).click();
    const cargando = detalle(window, title).locator("[aria-busy=true]").filter({
      hasText: "Buscando los relacionados",
    });
    await expect(cargando.getByRole("heading", { name: "Relacionados" })).toBeVisible();
    await expect(linea(window)).toHaveCount(0);
    await entered(detalle(window, title));
    const hueco = await cargando.boundingBox();

    resolve();
    await expect(detalle(window, title)).toContainText("12 Episodios");
    await expect(cargando).toHaveCount(0);
    await expect(enLinea(window)).toHaveCount(count);
    if (count > 0) {
      const now = await linea(window).boundingBox();
      expect([now?.x, now?.width]).toEqual([hueco?.x, hueco?.width]);
      // Con títulos de una o dos líneas mide algo menos, pero nunca más: no empuja nada.
      expect(now?.height).toBeLessThanOrEqual(hueco?.height ?? 0);
    } else await expect(window.getByText("Relacionados")).toHaveCount(0);
    await window.keyboard.press("Escape");
  }
});

test("aparece sin mover lo que ya se veía, y si no se pueden buscar los tipos no se dice", async ({
  opened,
}) => {
  const { animeav1, window } = opened;
  publicar(opened);
  await abrir(window, segunda.title);
  await window.keyboard.press("Escape");
  const { promise, resolve } = Promise.withResolvers<void>();
  animeav1.heldAnime = promise;
  // Los tipos no se guardan entre una vez que se abre la app y otra.
  const later = await opened.reopen();
  await later.setViewportSize({ width: 1100, height: 960 });
  await search(later, "faro de sal");
  await expect(button(later, segunda.title)).toBeVisible();
  // La primera vez se cerró sin esperar a sus tipos: pudieron pedirse o no.
  const searches = animeav1.searches.length;
  animeav1.result = { status: 503, html: "" };
  await button(later, segunda.title).click();
  const panel = detalle(later, segunda.title);
  const casilla = panel.getByRole("region", { name: "Episodios" }).getByRole("listitem").first();
  const elegir = panel.getByRole("button", { name: "Elegir la Ficha de jkanime" });
  await expect(elegir).toBeVisible();
  await expect(linea(later)).toHaveCount(0);
  await entered(panel);
  const scrollbar = () =>
    casilla.evaluate((item) => {
      let body = item.parentElement;
      while (body && getComputedStyle(body).overflowY !== "auto") body = body.parentElement;
      return body && body.scrollHeight > body.clientHeight;
    });
  const [before, hadScrollbar] = [await casilla.boundingBox(), await scrollbar()];

  resolve();
  await expect(enLinea(later)).toHaveCount(5);
  // Va debajo de todo lo demás, y su hueco ya hacía que hubiera que desplazarse.
  expect([hadScrollbar, await scrollbar()]).toEqual([true, true]);
  const now = await casilla.boundingBox();
  expect([now?.x, now?.width]).toEqual([before?.x, before?.width]);
  const [last, section] = [await elegir.boundingBox(), await linea(later).boundingBox()];
  expect(section?.y).toBeGreaterThan((last?.y ?? 0) + (last?.height ?? 0));
  await expect.poll(() => animeav1.searches.length).toBe(searches + 1);

  await expect(panel.getByRole("alert")).toHaveCount(0);
  expect((await textos(later)).slice(0, 2)).toEqual([
    "2019 Precuela Faro de Sal",
    "2021 Historia paralela La Marea",
  ]);
  // Sigue siendo ese AnimeAV1 que responde: la franja no dice lo contrario.
  await expect(later.getByRole("status").first()).not.toContainText("AnimeAV1");
});

test("con decenas, el abierto queda a la vista, y se recorre y se salta con el teclado", async ({
  opened,
}) => {
  const { animeav1, window } = opened;
  publicar(opened);
  // Los de One Piece, que son 29, para un Anime que salió en medio.
  animeav1.otherAnimes[segunda.slug] = {
    ...onePiece(12),
    html: pagina(segunda).html.replace(
      "relations:[]",
      () => /relations:\[.*?\](?=\}\},uses)/s.exec(onePiece(12).html)?.[0] ?? "",
    ),
  };
  // Las Fichas van encima: al llegar miden más que su hueco, y mueven lo de debajo.
  const abrirEntero = async () => {
    await abrir(window, segunda.title);
    await expect(
      detalle(window, segunda.title).getByRole("button", { name: "Elegir la Ficha de jkanime" }),
    ).toBeVisible();
  };
  for (const width of [1100, 700]) {
    await window.setViewportSize({ width, height: 720 });
    await abrirEntero();
    await expect(enLinea(window)).toHaveCount(30);
    const abierto = enLinea(window).filter({ hasText: "Este Anime" });
    await abierto.scrollIntoViewIfNeeded();
    await expect(abierto).toBeInViewport({ ratio: 1 });
    // Tiene a la vista el de antes y el de después.
    const anterior = await linea(window).evaluate((section) =>
      [...section.querySelectorAll("li")].findIndex((item) => item.querySelector("[aria-current]")),
    );
    expect(anterior).toBeGreaterThan(5);
    await expect(enLinea(window).nth(anterior - 1)).toBeInViewport({ ratio: 0.5 });
    await expect(enLinea(window).nth(anterior + 1)).toBeInViewport({ ratio: 0.5 });

    // La fila se mueve sola: el panel no se desplaza a lo ancho.
    expect(
      await window
        .getByRole("dialog")
        .evaluate((dialog) => dialog.scrollWidth - dialog.clientWidth),
    ).toBe(0);
    await window.keyboard.press("Escape");
  }

  await abrirEntero();
  await linea(window).getByRole("button", { name: "Relacionados siguientes" }).focus();
  await window.keyboard.press("Tab");
  // La primera, que estaba fuera, pasa a verse entera.
  await expect(enLinea(window).first().getByRole("button")).toBeFocused();
  await expect(enLinea(window).first()).toBeInViewport({ ratio: 1 });
  await window.keyboard.press("Shift+Tab");
  await window.keyboard.press("Shift+Tab");
  await window.keyboard.press("Shift+Tab");
  await expect(button(window, "Saltar los relacionados")).toBeFocused();
  await window.keyboard.press("Enter");
  await window.keyboard.press("Tab");
  await expect(
    detalle(window, segunda.title).getByRole("button", { name: "Cerrar" }),
  ).toBeFocused();
});

test.describe("en jkanime", () => {
  // La búsqueda ya está hecha.
  test.use({ searchedAtOpen: true });

  test("van en su orden, sin fechas ni carátulas, y se abren igual", async ({ opened }) => {
    const { site, window } = opened;
    await card(window).click();

    await expect(enLinea(window)).toHaveCount(22);
    await expect(linea(window)).toContainText("Su Sitio no da las fechas");
    expect((await textos(window)).slice(0, 3)).toEqual([
      "Este Anime One Piece Serie",
      "Adicional One Piece: Taose! Kaizoku Ganzack OVA",
      "Adicional One Piece: Romance Dawn OVA",
    ]);
    expect(await linea(window).locator("img").count()).toBe(0);

    site.anime = {
      status: 200,
      html: jkanimeFixture("anime-corto.html").replace("/episodes/4956/", "/episodes/201/"),
    };
    await linea(window).getByRole("button", { name: "One Piece Recap" }).click();
    await expect(enLinea(window)).toHaveCount(2);
    expect(await textos(window)).toEqual([
      "Precuela Kikansha no Mahou wa Tokubetsu desu Serie",
      "Este Anime Kikansha no Mahou wa Tokubetsu desu 2nd Season Serie",
    ]);
    // La búsqueda de tipos es solo de AnimeAV1, que esta vez no se ha usado.
    expect(site.searches).toHaveLength(1);
  });
});
