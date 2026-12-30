import { expect, type Locator } from "@playwright/test";
import { test } from "./anime-fixtures.ts";
import { textosQueNoSeLeen } from "./contraste.ts";
import { setTheme } from "./fixtures.ts";
import { button, search } from "./pantalla.ts";

const backgroundOf = (one: Locator) =>
  one.evaluate((element) => getComputedStyle(element).backgroundColor);

test("los botones cambian con el ratón encima en los dos temas, y uno desactivado no", async ({
  opened: { window },
}) => {
  for (const theme of ["light", "dark"] as const) {
    await setTheme(window, theme);
    const one = button(window, "Ver Descargas").or(button(window, "Activar"));
    await window.mouse.move(0, 0);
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

const down = { status: 503, html: "" };

test.describe("con la verificación en la franja", () => {
  test.use({ searchedAtOpen: false });

  test("su botón se sigue leyendo con el ratón encima y al pulsarlo, en los dos temas", async ({
    opened: { animeav1, site, window },
  }) => {
    // Con AnimeAV1 sin responder, la búsqueda sigue en jkanime, que la pide.
    animeav1.home = down;
    animeav1.result = down;
    site.protected = true;
    await search(window, "one piece");
    const verify = button(window, "Pasar verificación").first();
    await expect(verify).toBeVisible();
    const onlyItsText = async () =>
      (await textosQueNoSeLeen(window)).filter((text) => text.startsWith("Pasar verificación"));
    /** Espera a que termine de cambiar de fondo desde ese, y dice en cuál se queda. */
    const settled = async (from: string) => {
      await expect.poll(() => backgroundOf(verify)).not.toBe(from);
      await verify.evaluate((element) =>
        Promise.all(element.getAnimations().map(({ finished }) => finished)),
      );
      return backgroundOf(verify);
    };

    for (const theme of ["light", "dark"] as const) {
      await setTheme(window, theme);
      await window.mouse.move(0, 0);
      const fill = theme === "light" ? "rgb(255, 255, 255)" : "rgb(20, 20, 20)";
      await expect.poll(() => backgroundOf(verify)).toBe(fill);
      expect(await onlyItsText()).toEqual([]);

      await verify.hover();
      const hovered = await settled(fill);
      expect(await onlyItsText()).toEqual([]);

      await window.mouse.down();
      await settled(hovered);
      expect(await onlyItsText()).toEqual([]);
      // Se suelta fuera: así no se pulsa.
      await window.mouse.move(0, 0);
      await window.mouse.up();
    }
  });
});
