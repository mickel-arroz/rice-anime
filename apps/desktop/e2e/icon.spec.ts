import { expect } from "@playwright/test";
import { test } from "./fixtures.ts";

test("el favicon carga con la CSP estricta y sigue el tema", async ({ openApp }) => {
  const window = await (await openApp("http://127.0.0.1:1")).firstWindow();
  await expect(window.getByRole("main")).toBeVisible();

  const captureFavicon = async (colorScheme: "light" | "dark") => {
    await window.emulateMedia({ colorScheme });
    await window.evaluate(async () => {
      document.getElementById("favicon")?.remove();
      const image = new Image(100, 100);
      image.id = "favicon";
      image.src = document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.href ?? "";
      // Falla si la CSP o la ruta impiden cargarlo.
      await image.decode();
      // Fondo fijo: así lo único que puede cambiar con el tema es el propio favicon.
      image.style.cssText = "position:fixed;top:0;left:0;z-index:1;background:white";
      document.body.append(image);
    });
    return window
      .locator("#favicon")
      .screenshot({ path: test.info().outputPath(`${colorScheme}.png`) });
  };

  const light = await captureFavicon("light");
  const dark = await captureFavicon("dark");
  expect(light.equals(dark)).toBe(false);
  expect((await captureFavicon("light")).equals(light)).toBe(true);
});
