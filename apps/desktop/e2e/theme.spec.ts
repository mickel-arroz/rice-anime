import { expect, type Locator, type Page } from "@playwright/test";
import { palette } from "../src/shared/palette.ts";
import { activateDownloads, test as animeTest, card, follow, panel } from "./anime-fixtures.ts";
import { textosQueNoSeLeen } from "./contraste.ts";
import { loginButton, mainWindow, setTheme, test } from "./fixtures.ts";
import { button, casillas } from "./pantalla.ts";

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

test("el tema oscuro es un negro apagado, sin azul; en claro, los paneles son Niebla suave", async ({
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
  expect(await colors()).toEqual([
    "rgb(255, 255, 255)",
    "rgb(15, 15, 15)",
    "rgb(238, 241, 246)",
    "rgb(89, 89, 89)",
    "rgb(89, 89, 89)",
  ]);
  for (const theme of ["light", "dark"] as const) {
    await setTheme(window, theme);
    await expect.poll(() => textosQueNoSeLeen(window), theme).toEqual([]);
  }
});

animeTest(
  "todo se lee en los dos temas: la búsqueda, el Detalle, Descargas y Ajustes",
  async ({ opened: { site, app, window } }) => {
    // La primera se queda leyendo la página de su Episodio.
    site.heldEpisodio = new Promise(() => {});
    await window.emulateMedia({ reducedMotion: "reduce" });
    const expectReadable = async (screen: string) => {
      for (const theme of ["light", "dark"] as const) {
        await setTheme(window, theme);
        await expect.poll(() => textosQueNoSeLeen(window), `${screen}, ${theme}`).toEqual([]);
      }
    };
    await expectReadable("Búsqueda");
    await activateDownloads(app, window);
    await follow(window, 9);

    await window.getByRole("button", { name: "One Piece Estoy viendo", exact: true }).click();
    await expect(panel(window)).toContainText("en cola");
    await expectReadable("Detalle");
    await panel(window).getByRole("button", { name: "Cerrar" }).click();

    await button(window, "Ver Descargas").click();
    await casillas(window).nth(1).click();
    await expectReadable("Descargas");
    await button(window, "Ajustes").click();
    await expect(window.getByRole("dialog", { name: "Ajustes" })).toBeVisible();
    await expectReadable("Ajustes");
  },
);

animeTest("ningún botón es redondo, salvo la foto de perfil", async ({ opened: { window } }) => {
  const round = () =>
    window.getByRole("button").evaluateAll((buttons) =>
      buttons
        .filter((button) => {
          const { width, height } = button.getBoundingClientRect();
          const radius = getComputedStyle(button).borderRadius;
          const px = Number.parseFloat(radius) * (radius.endsWith("%") ? height / 100 : 1);
          return px > 0 && px >= Math.min(width, height) / 2;
        })
        .map((button) => button.getAttribute("aria-label") ?? button.textContent),
    );
  await expect(window.getByRole("button", { name: /^Cambiar a tema/ })).toBeVisible();
  expect(await round()).toEqual([expect.stringMatching(/^Tu cuenta/)]);
});

animeTest(
  "el scroll es delgado y transparente en la página y en un panel, en los dos temas",
  async ({ opened: { window } }) => {
    /** El ancho del scroll de la página, o del primero de un panel, y el fondo de su recorrido. */
    const scrollbar = (isPanel: boolean) =>
      window.evaluate((isPanel) => {
        const page = document.documentElement;
        const inside = [...document.querySelectorAll<HTMLElement>("dialog:modal *")];
        const scroller = inside.find((one) => getComputedStyle(one).overflowY === "auto");
        const one = isPanel ? scroller : page;
        if (!one) throw new Error("Nada se desplaza");
        return {
          width: (isPanel ? one.offsetWidth : innerWidth) - one.clientWidth,
          track: getComputedStyle(one, "::-webkit-scrollbar-track").backgroundColor,
          arrows: getComputedStyle(one, "::-webkit-scrollbar-button").display,
        };
      }, isPanel);
    const thin = { width: 10, track: "rgba(0, 0, 0, 0)", arrows: "none" };
    for (const theme of ["light", "dark"] as const) {
      await setTheme(window, theme);
      await expect.poll(() => scrollbar(false)).toEqual(thin);
      await card(window).click();
      await expect(panel(window)).toBeVisible();
      await expect.poll(() => scrollbar(true)).toEqual(thin);
      await panel(window).getByRole("button", { name: "Cerrar" }).click();
    }
  },
);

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
