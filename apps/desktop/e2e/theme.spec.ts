import { expect, type Locator, type Page } from "@playwright/test";
import { palette } from "../src/shared/palette.ts";
import { test as animeTest, card } from "./anime-fixtures.ts";
import { loginButton, mainWindow, test } from "./fixtures.ts";
import { button } from "./pantalla.ts";

const offlineApi = "http://127.0.0.1:1";
const background = { claro: palette.background.light, oscuro: palette.background.dark };

/** El botón de tema dice a cuál cambia, así que el actual es el contrario. */
const toggleFrom = (window: Page, current: "claro" | "oscuro") =>
  window.getByRole("button", {
    name: `Cambiar a tema ${current === "claro" ? "oscuro" : "claro"}`,
    exact: true,
  });

const pageBackground = (window: Page) =>
  window.evaluate(() => {
    const rgb = getComputedStyle(document.documentElement).backgroundColor.match(/\d+/g) ?? [];
    return `#${rgb.map((value) => Number(value).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
  });

test("la primera vez, el tema sigue al del sistema operativo", async ({ openApp }) => {
  const app = await openApp(offlineApi);
  const window = await app.firstWindow();

  const system = await app.evaluate(({ nativeTheme }) => ({
    source: nativeTheme.themeSource,
    dark: nativeTheme.shouldUseDarkColors,
  }));

  expect(system.source).toBe("system");
  const name = system.dark ? "oscuro" : "claro";
  await expect(toggleFrom(window, name)).toBeVisible();
  expect(await pageBackground(window)).toBe(background[name]);
});

test("el interruptor cambia el tema y la elección sobrevive a reiniciar la app", async ({
  openApp,
}) => {
  let app = await openApp(offlineApi);
  let window = await app.firstWindow();

  await expect(window.getByRole("button", { name: /^Cambiar a tema/ })).toHaveText("");
  const initial = (await toggleFrom(window, "claro").isVisible()) ? "claro" : "oscuro";
  // Se prueban los dos temas, así que uno de ellos no coincide con el del sistema.
  const other = initial === "claro" ? "oscuro" : "claro";
  for (const chosen of [other, initial] as const) {
    await toggleFrom(window, chosen === "claro" ? "oscuro" : "claro").click();
    await expect(toggleFrom(window, chosen)).toBeVisible();
    expect(await pageBackground(window)).toBe(background[chosen]);

    await app.close();
    app = await openApp(offlineApi);
    window = await app.firstWindow();

    await expect(toggleFrom(window, chosen)).toBeVisible();
    expect(await pageBackground(window)).toBe(background[chosen]);
    // El fondo de la ventana es lo que se ve antes de que cargue la página.
    const windowBackground = await (await mainWindow(app)).evaluate((own) =>
      own.getBackgroundColor(),
    );
    expect(windowBackground).toBe(background[chosen]);
  }
});

test("el tema oscuro es un negro apagado, sin azul; en claro, los paneles siguen azules", async ({
  openApp,
}) => {
  const window = await (await openApp(offlineApi)).firstWindow();
  const panel = window.getByRole("region", { name: "Tus episodios" });
  const caption = panel.getByText("Cada casilla es un Episodio.");
  const legend = panel.getByText("Aún no sale", { exact: true });
  const colors = () =>
    Promise.all([
      window.locator("html").evaluate((html) => getComputedStyle(html).backgroundColor),
      window.locator("html").evaluate((html) => getComputedStyle(html).color),
      panel.evaluate((element) => getComputedStyle(element).backgroundColor),
      caption.evaluate((element) => getComputedStyle(element).color),
      legend.evaluate((element) => getComputedStyle(element).color),
    ]);
  const change = async (from: "claro" | "oscuro") => {
    if (await toggleFrom(window, from).isVisible()) await toggleFrom(window, from).click();
  };

  await expect(window.getByRole("button", { name: /^Cambiar a tema/ })).toBeVisible();
  await change("claro");
  await expect(toggleFrom(window, "oscuro")).toBeVisible();
  for (const color of await colors()) {
    const [red, green, blue] = color.match(/\d+/g) ?? [];
    expect([green, blue], color).toEqual([red, red]);
    expect(Number(red), color).toBeGreaterThan(0);
  }

  await change("oscuro");
  await expect(toggleFrom(window, "claro")).toBeVisible();
  expect((await colors()).slice(2)).toEqual([
    "rgb(27, 33, 80)",
    "rgb(185, 192, 230)",
    "rgb(185, 192, 230)",
  ]);
});

/** Las fuentes con las que se dibuja de verdad ese texto, sin las que el CSS pide y no están. */
async function drawnWith(text: Locator) {
  const page = text.page();
  await page.evaluate(() => document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  const mark = "data-medido";
  await text.evaluate((element, mark) => element.setAttribute(mark, ""), mark);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const selector = `[${mark}]`;
  const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
  const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
  await text.evaluate((element, mark) => element.removeAttribute(mark), mark);
  await cdp.detach();
  // `isCustomFont`: viene con la app, no es la que tenga instalada el sistema.
  return fonts.map(({ familyName, isCustomFont }) => (isCustomFont ? familyName : "del sistema"));
}
const mono = [expect.stringMatching(/^Geist Mono/)];
const pixel = [expect.stringMatching(/^Geist Pixel/)];

test("las dos fuentes van incluidas: Geist Pixel en los títulos y Geist Mono en lo demás", async ({
  openApp,
}) => {
  const window = await (await openApp(offlineApi)).firstWindow();
  const brand = window.getByRole("heading", { name: "rice-anime" });
  await expect(brand).toBeVisible();

  expect(await drawnWith(brand)).toEqual(pixel);
  expect(await drawnWith(loginButton(window))).toEqual(mono);
  expect(await drawnWith(window.getByText("Cada casilla es un Episodio."))).toEqual(mono);
  // Geist Pixel no tiene negrita, y el navegador la fingiría.
  await expect(brand).toHaveCSS("font-synthesis", "none");
  const loaded = await window.evaluate(() =>
    [...document.fonts].filter(({ status }) => status === "loaded").map(({ family }) => family),
  );
  expect(new Set(loaded.map((family) => family.replaceAll('"', "")))).toEqual(
    new Set(["Geist Mono Variable", "Geist Pixel Variable"]),
  );
});

animeTest(
  "los nombres de Anime van en Geist Mono, también donde son un título",
  async ({ opened: { window } }) => {
    const heading = (name: string) => window.getByRole("heading", { name, exact: true });
    expect(await drawnWith(button(window, "rice-anime, ir a Estoy viendo"))).toEqual(pixel);
    expect(await drawnWith(heading("Resultados de “one piece”"))).toEqual(pixel);
    await card(window).click();
    await expect(heading("Fichas")).toBeVisible();

    expect(await drawnWith(heading("One Piece"))).toEqual(mono);
    expect(await drawnWith(heading("Fichas"))).toEqual(pixel);
  },
);
