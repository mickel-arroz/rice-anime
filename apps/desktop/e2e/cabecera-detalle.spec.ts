import { expect, type Page } from "@playwright/test";
import { card, follow, inPanel, type Opened, test } from "./anime-fixtures.ts";
import { busqueda, encontrados, noEsta, onePiece } from "./fake-animeav1.ts";
import { setTheme } from "./fixtures.ts";
import { boxOf, button, cards, entered, results, search, searchInJkanime } from "./pantalla.ts";

/* Lo de arriba del Detalle: la portada, el título, las etiquetas, los géneros y la descripción. */

const detalle = (window: Page) => window.getByRole("dialog");
const generos = (window: Page) =>
  detalle(window).getByRole("list", { name: "Géneros" }).getByRole("listitem");

/** Su Estado, su Tipo y si solo está en jkanime. */
const etiquetas = (window: Page) =>
  detalle(window).getByRole("list", { name: "Sobre este Anime" }).getByRole("listitem");

/** Las líneas de la descripción, y la portada. */
const lineas = (window: Page) =>
  detalle(window)
    .getByText("Había una vez")
    .evaluate((text) => {
      const range = document.createRange();
      range.selectNodeContents(text);
      const cover = text.parentElement?.firstElementChild?.getBoundingClientRect();
      if (!cover) throw new Error("Sin portada");
      const lines = [...range.getClientRects()].map(({ left, top }) => ({ left, top }));
      return { lines, cover: cover.toJSON() as DOMRect };
    });

test.describe("en AnimeAV1", () => {
  test.use({ failingAtOpen: "POST /revision/lock", searchedAtOpen: false });

  test("salen los géneros, y una descripción larga rodea la portada", async ({ opened }) => {
    const { animeav1, window } = opened;
    const synopsis = "Había una vez un faro que contaba historias. ".repeat(20).trim();
    const page = onePiece(12);
    animeav1.result = encontrados([
      { id: 197, slug: "one-piece", title: "One Piece", tipo: "TV Anime" },
    ]);
    animeav1.anime = {
      ...page,
      html: page.html.replace(/synopsis:"(?:[^"\\]|\\.)*"/, `synopsis:"${synopsis}"`),
    };
    const { promise, resolve } = Promise.withResolvers<void>();
    animeav1.heldAnime = promise;
    await search(window, "one piece");
    await button(window, "One Piece").click();
    await expect(detalle(window)).toBeVisible();
    await expect(generos(window)).toHaveCount(0);

    resolve();
    await expect(generos(window)).toHaveText(["Acción", "Aventura", "Fantasía", "Shounen"]);
    for (const width of [1100, 700]) {
      await window.setViewportSize({ width, height: 900 });
      const { lines, cover } = await lineas(window);
      expect([cover.width, cover.height].map(Math.round)).toEqual([177, 252]);
      const beside = lines.filter(({ top }) => top < cover.bottom);
      const below = lines.filter(({ top }) => top > cover.bottom + 12);
      expect([beside.length, below.length].every((count) => count > 1)).toBe(true);
      expect(beside.every(({ left }) => left > cover.right)).toBe(true);
      expect(below.every(({ left }) => Math.abs(left - cover.left) < 1)).toBe(true);
    }
  });

  test("mientras se lee, la descripción es un hueco, y lo de debajo no salta al llegar", async ({
    opened,
  }) => {
    const { animeav1, window } = opened;
    const con = (synopsis: string) => {
      const page = onePiece(12);
      const html = page.html.replace(/synopsis:"(?:[^"\\]|\\.)*"/, `synopsis:"${synopsis}"`);
      return { ...page, html };
    };
    const hueco = detalle(window).locator("p[aria-hidden=true]:has(> span[aria-hidden=true])");
    const descripcion = detalle(window).locator("p:not([aria-hidden])");
    const abrirSinLeer = async (anime: typeof animeav1.anime) => {
      const { promise, resolve } = Promise.withResolvers<void>();
      animeav1.anime = anime;
      animeav1.heldAnime = promise;
      await card(window).click();
      await entered(detalle(window));
      await expect(hueco).toBeVisible();
      return resolve;
    };
    animeav1.result = busqueda(1);
    await search(window, "one piece");

    const primera = "Había una vez un faro que contaba historias. ".repeat(12).trim();
    let leer = await abrirSinLeer(con(primera));
    leer();
    await expect(descripcion.filter({ hasText: primera })).toBeVisible();
    await expect(hueco).toHaveCount(0);
    await inPanel(window, "Cerrar").click();

    // Ya guardada: el hueco mide lo mismo que ella, y si no cambió nada se mueve.
    leer = await abrirSinLeer(con(primera));
    const antes = await boxOf(hueco);
    leer();
    await expect(hueco).toHaveCount(0);
    expect(await boxOf(descripcion.filter({ hasText: primera }))).toEqual(antes);
    await inPanel(window, "Cerrar").click();

    // La guardada no se llega a ver si ya es otra.
    leer = await abrirSinLeer(con("Ahora cuenta otra cosa."));
    await expect(descripcion.filter({ hasText: primera })).toHaveCount(0);
    leer();
    await expect(descripcion.filter({ hasText: "Ahora cuenta otra cosa." })).toBeVisible();
    await inPanel(window, "Cerrar").click();

    // Si no se puede leer, sale la guardada.
    leer = await abrirSinLeer({ status: 500, html: "" });
    leer();
    await expect(descripcion.filter({ hasText: "Ahora cuenta otra cosa." })).toBeVisible();
    await expect(hueco).toHaveCount(0);
  });

  /** Lo abre desde la búsqueda, con lo que dice de él su Sitio. */
  const abrir = async ({ animeav1, window }: Opened, anime: typeof animeav1.anime) => {
    animeav1.anime = anime;
    await card(window).click();
    await expect(inPanel(window, "Estoy viendo")).toBeVisible();
    await entered(detalle(window));
  };

  test("su Estado y su Tipo van en una línea, y los géneros en la de abajo; también si se sigue", async ({
    opened,
  }) => {
    const { animeav1, window } = opened;
    animeav1.result = busqueda(1);
    await search(window, "one piece");
    await abrir(opened, onePiece(12));
    await expect(etiquetas(window)).toHaveText(["En emisión", "Serie"]);
    await inPanel(window, "Cerrar").click();

    await abrir(opened, onePiece(12, { isFinished: true, category: 3 }));
    await expect(etiquetas(window)).toHaveText(["Finalizado", "OVA"]);
    await expect(inPanel(window, "¿Visto?")).toBeVisible();
    // Se distingue de un género solo por el color, que es el de "Solo en jkanime".
    const tipo = etiquetas(window).getByText("OVA");
    const genero = generos(window).getByText("Acción");
    for (const [theme, color] of [
      ["light", "rgb(36, 56, 214)"],
      ["dark", "rgb(154, 168, 255)"],
    ] as const) {
      await setTheme(window, theme);
      await expect(tipo).toHaveCSS("color", color);
      await expect(tipo).toHaveCSS("border-color", color);
      await expect(tipo).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(genero).not.toHaveCSS("color", color);
    }
    const [estado, deTipo, deGenero] = [
      await boxOf(etiquetas(window).first()),
      await boxOf(tipo),
      await boxOf(genero),
    ];
    expect(deTipo.y).toBe(estado.y);
    expect(deTipo.height).toBe(deGenero.height);
    expect(deGenero.x).toBe(estado.x);
    expect(deGenero.y).toBe(estado.y + estado.height + 10);

    await inPanel(window, "Cerrar").click();
    await follow(window, 12);
    await button(window, "Volver a Estoy viendo").click();
    await cards(window).first().click();
    await expect(etiquetas(window)).toHaveText(["Finalizado", "OVA"]);
  });

  test("lo que no se sabe no sale ni deja hueco", async ({ opened }) => {
    const { animeav1, window } = opened;
    animeav1.result = busqueda(1);
    await search(window, "one piece");
    // Una categoría que la app no conoce, y sin Episodios: no ha comenzado.
    await abrir(opened, onePiece(0, { category: 99 }));
    await expect(generos(window)).toHaveCount(4);
    await expect(etiquetas(window)).toHaveCount(0);
    const titulo = await boxOf(detalle(window).getByRole("heading", { level: 2 }));
    const { x, y } = await boxOf(generos(window).first());
    // Al lado de la portada, y pegado al título.
    expect({ x, y }).toEqual({ x: titulo.x + 177 + 24, y: titulo.y + titulo.height + 10 });
    await inPanel(window, "Cerrar").click();

    const { status, html } = onePiece(12);
    await abrir(opened, { status, html: html.replace(/genres:\[.*?\]/s, "genres:[]") });
    await expect(etiquetas(window)).toHaveText(["En emisión", "Serie"]);
    await expect(generos(window)).toHaveCount(0);
    // La primera línea que haya va en el mismo sitio.
    expect(await boxOf(etiquetas(window).first())).toMatchObject({ x, y });
  });

  test("el de jkanime lo dice al final de esa línea si solo está ahí", async ({ opened }) => {
    const { animeav1, window } = opened;
    animeav1.anime = noEsta;
    await searchInJkanime(window, "one piece");
    await results(window)
      .filter({ hasText: "Solo en jkanime" })
      .first()
      .getByRole("button")
      .click();
    await expect(etiquetas(window)).toHaveText(["En emisión", "Serie", "Solo en jkanime"]);
    await expect(generos(window).first()).toHaveText("Acción");
  });
});

test("en jkanime también salen los géneros", async ({ opened: { window } }) => {
  await card(window).click();

  await expect(generos(window)).toHaveText([
    ...["Acción", "Aventura", "Comedia", "Fantasía", "Shounen", "Super Poderes"],
  ]);
});

test("el Detalle ocupa el 40 % de una ventana ancha, y en las demás lo que necesita", async ({
  opened: { window },
}) => {
  await card(window).click();

  for (const [width, expected] of [
    [2560, 1024],
    [1920, 768],
    [1100, 680],
    [700, 644],
  ] as const) {
    await window.setViewportSize({ width, height: 900 });
    const box = await detalle(window).evaluate((panel) => panel.getBoundingClientRect().width);
    expect(box).toBeCloseTo(expected, 0);
  }
});
