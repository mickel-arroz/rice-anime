import { expect, type Page } from "@playwright/test";
import { palette } from "../src/shared/palette.ts";
import { mainWindow, test } from "./fixtures.ts";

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

test("Geist Mono va incluida en la app y es la tipografía principal", async ({ openApp }) => {
  const window = await (await openApp(offlineApi)).firstWindow();
  await expect(window.getByRole("heading", { name: "rice-anime" })).toBeVisible();

  const font = await window.evaluate(async () => {
    await document.fonts.ready;
    return {
      family: getComputedStyle(document.body).fontFamily,
      loaded: [...document.fonts].some(
        (face) => face.family.includes("Geist Mono") && face.status === "loaded",
      ),
    };
  });
  expect(font.family).toMatch(/^"Geist Mono/);
  expect(font.loaded).toBe(true);
});
