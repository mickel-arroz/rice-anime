import { expect, type Locator, type Page } from "@playwright/test";
import { follow, followElsewhere, test } from "./anime-fixtures.ts";
import { textosQueNoSeLeen } from "./contraste.ts";
import { encontrados, onePiece } from "./fake-animeav1.ts";
import { setTheme } from "./fixtures.ts";
import { boxOf, button, results, search } from "./pantalla.ts";

test.use({ searchedAtOpen: false });

const largo = "La larga travesía del último farero de la costa norte ".repeat(8).trim();
const mediano = "La larga travesía del último farero de la costa norte";
const descripcion = "Un farero cuida la última luz de la costa, y nadie sabe para quién. "
  .repeat(9)
  .trim();
const corta = "Un farero cuida su luz.";

/** Un título corto, uno mediano y uno muy largo, cada uno con una descripción larga, una corta y ninguna. */
const mezclados = (from: number) =>
  ["Faro", mediano, largo].flatMap((title, row) =>
    [descripcion, corta, undefined].map((description, column) => {
      const id = from + row * 3 + column;
      // El último, de un Tipo que no se conoce.
      const tipo = id % 9 === 0 ? "Corto" : "TV Anime";
      return {
        ...{ id, slug: `faro-${id}`, title: `${title} ${id}`, tipo },
        ...(description && { description }),
      };
    }),
  );

const sizes = [
  [1100, 720],
  [820, 600],
  [520, 600],
  [360, 600],
] as const;

const cards = (window: Page) => results(window).getByRole("button");
const heights = async (cards: Locator) =>
  new Set(await cards.evaluateAll((all) => all.map((one) => one.getBoundingClientRect().height)));

/** Las cards con un texto que se sale, se corta a media línea o pisa a otro. */
const malRepartidas = (window: Page) =>
  cards(window).evaluateAll((all) =>
    all.flatMap((card) => {
      const bottom = card.getBoundingClientRect().bottom;
      const texts = [...card.querySelectorAll("[id]")]
        .map((one) => ({ one, box: one.getBoundingClientRect() }))
        .filter(({ box }) => box.height > 0);
      const isWrong = texts.some(({ one, box }, index) => {
        const lines = one.clientHeight / Number.parseFloat(getComputedStyle(one).lineHeight);
        const isCut = one.scrollHeight > one.clientHeight;
        return (
          box.bottom > Math.min(bottom, texts[index + 1]?.box.top ?? bottom) ||
          (isCut && Math.abs(lines - Math.round(lines)) > 0.01)
        );
      });
      return isWrong ? card.textContent : [];
    }),
  );

const description = (card: Locator) => card.getByText(/^Un farero cuida/);
const linesOf = (text: Locator) =>
  text.evaluate((one) => one.clientHeight / Number.parseFloat(getComputedStyle(one).lineHeight));

test("todas las cards miden lo mismo, con cualquier título y con descripción o sin ella", async ({
  opened,
}) => {
  const { animeav1, site } = opened;
  // El que solo está en jkanime y se sigue lleva las dos etiquetas.
  await followElsewhere(opened, {
    ...{ sitio: "jkanime", slug: "one-piece-fan-letter", title: "One Piece Fan Letter" },
    ...{ episodios: [{ number: 1 }], start: 1 },
  });
  const window = await (await opened.reopenApp()).firstWindow();
  const held = Promise.withResolvers<void>();
  animeav1.heldResult = held.promise;
  const seguido = {
    id: 197,
    slug: "one-piece",
    title: "One Piece",
    tipo: "TV Anime",
    description: descripcion,
  };
  animeav1.result = encontrados([seguido, ...mezclados(1)], { page: 1, pages: 2 });
  animeav1.morePages = { 2: encontrados(mezclados(10), { page: 2, pages: 2 }) };
  animeav1.anime = onePiece(12);
  await search(window, "faro");
  const loading = window.locator("[aria-busy=true] > div");
  await expect(loading).toHaveCount(8);
  const whileLoading = await heights(loading);
  expect(whileLoading.size).toBe(1);
  held.resolve();

  await expect(results(window)).toHaveCount(10);
  await follow(window, 12);
  await expect(cards(window).first()).toHaveText(/Estoy viendo$/);
  await button(window, "Cargar más").click();
  await expect(results(window)).toHaveCount(19);
  for (const [width, height] of sizes) {
    await window.setViewportSize({ width, height });
    expect(await heights(cards(window))).toEqual(whileLoading);
    expect(await malRepartidas(window)).toEqual([]);
    // Con el título más largo y con etiquetas también queda sitio para algo de ella.
    for (const nth of [0, 1, 4, 7]) {
      expect(await linesOf(description(cards(window).nth(nth)))).toBeGreaterThanOrEqual(2);
    }
  }
  for (const theme of ["light", "dark"] as const) {
    await setTheme(window, theme);
    expect(await textosQueNoSeLeen(window)).toEqual([]);
  }

  // En jkanime, sin descripción.
  let nth = 0;
  site.result.html = site.result.html.replace(/>One Piece[^<]*<\/a><\/h5>/g, (title) =>
    ++nth % 3 ? title : `>${largo} ${nth}</a></h5>`,
  );
  await button(window, "Buscar en jkanime").click();
  await expect(results(window)).toHaveCount(22);
  await expect(results(window).getByText("Solo en jkanime").first()).toBeAttached();
  await expect(cards(window).nth(2)).toHaveText(/Estoy viendo\s*Solo en jkanime$/);
  for (const [width, height] of sizes) {
    await window.setViewportSize({ width, height });
    expect(await heights(cards(window))).toEqual(whileLoading);
    expect(await malRepartidas(window)).toEqual([]);
  }
});

test("la descripción llena lo que queda libre, y no cambia el nombre de la card", async ({
  opened: { animeav1, window },
}) => {
  const [conLarga, , sin] = mezclados(1);
  const [, , , , , , tituloLargo] = mezclados(1);
  if (!conLarga || !sin || !tituloLargo) throw new Error("Faltan Animes");
  animeav1.result = encontrados([conLarga, sin, tituloLargo]);
  await search(window, "faro");
  await expect(results(window)).toHaveCount(3);

  const [first, second, third] = [0, 1, 2].map((nth) => cards(window).nth(nth));
  if (!first || !second || !third) throw new Error("Faltan cards");
  await expect(first).toHaveAccessibleName("Faro 1");
  await expect(first).toHaveAccessibleDescription(`Serie ${descripcion}`);
  await expect(second).toHaveAccessibleDescription("Serie");

  const text = description(first);
  const [card, box] = [await boxOf(first), await boxOf(text)];
  const lineHeight = box.height / (await linesOf(text));
  const free = card.y + card.height - (box.y + box.height);
  // Lo que sobra es el borde y el relleno de la card, y menos de una línea.
  expect(free).toBeLessThan(11 + lineHeight);

  // El título que no cabe se lee entero al pasar el ratón, y con un lector de pantalla.
  await expect(third).toHaveAccessibleName(tituloLargo.title);
  const title = third.getByTitle(tituloLargo.title, { exact: true });
  expect(await title.evaluate((one) => one.scrollHeight > one.clientHeight)).toBe(true);
});
