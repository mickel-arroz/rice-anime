import { expect, type Locator } from "@playwright/test";
import { test } from "./anime-fixtures.ts";
import { setTheme } from "./fixtures.ts";
import { button } from "./pantalla.ts";

const backgroundOf = (one: Locator) =>
  one.evaluate((element) => getComputedStyle(element).backgroundColor);

test("los botones cambian con el ratón encima en los dos temas, y uno desactivado no", async ({
  opened: { window },
}) => {
  for (const theme of ["light", "dark"] as const) {
    await setTheme(window, theme);
    const one = button(window, "Ver Descargas").or(button(window, "Activar"));
    await window.mouse.move(0, 0);
    // El cambio de tema también tiene su transición.
    await window.waitForTimeout(300);
    const still = await backgroundOf(one);
    await one.hover();
    await expect.poll(() => backgroundOf(one)).not.toBe(still);

    await window.mouse.move(0, 0);
    await expect.poll(() => backgroundOf(one)).toBe(still);
    await one.evaluate((element) => element.setAttribute("aria-disabled", "true"));
    await one.hover();
    await window.waitForTimeout(300);
    expect(await backgroundOf(one)).toBe(still);
    await one.evaluate((element) => element.removeAttribute("aria-disabled"));
  }
});
