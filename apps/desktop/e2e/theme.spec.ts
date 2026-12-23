import { expect, type Page } from "@playwright/test";
import { test } from "./fixtures.ts";

const offlineApi = "http://127.0.0.1:1";
const background = { claro: "rgb(238, 240, 244)", oscuro: "rgb(16, 19, 42)" };

const pageBackground = (window: Page) =>
  window.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);

test("la primera vez, el tema sigue al del sistema operativo", async ({ openApp }) => {
  const app = await openApp(offlineApi);
  const window = await app.firstWindow();

  const system = await app.evaluate(({ nativeTheme }) => ({
    source: nativeTheme.themeSource,
    dark: nativeTheme.shouldUseDarkColors,
  }));

  expect(system.source).toBe("system");
  const name = system.dark ? "oscuro" : "claro";
  await expect(window.getByText(`Tema ${name}`)).toBeVisible();
  expect(await pageBackground(window)).toBe(background[name]);
});

test("el interruptor cambia el tema y la elección sobrevive a reiniciar la app", async ({
  openApp,
}) => {
  let app = await openApp(offlineApi);
  let window = await app.firstWindow();
  const toggle = () => window.getByRole("button", { name: /^Cambiar a tema/ });

  // Se prueban los dos temas, así que uno de ellos no coincide con el del sistema.
  for (const _ of ["primer tema", "segundo tema"]) {
    const before = await toggle().innerText();
    await toggle().click();
    const chosen = before === "Tema claro" ? "oscuro" : "claro";
    await expect(toggle()).toHaveText(`Tema ${chosen}`);
    expect(await pageBackground(window)).toBe(background[chosen]);

    await app.close();
    app = await openApp(offlineApi);
    window = await app.firstWindow();

    await expect(toggle()).toHaveText(`Tema ${chosen}`);
    expect(await pageBackground(window)).toBe(background[chosen]);
    // El fondo de la ventana es lo que se ve antes de que cargue la página.
    const windowBackground = await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]?.getBackgroundColor(),
    );
    expect(windowBackground).toBe(chosen === "oscuro" ? "#10132A" : "#EEF0F4");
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
