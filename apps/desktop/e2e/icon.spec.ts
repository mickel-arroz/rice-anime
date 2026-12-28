import { expect } from "@playwright/test";
import { test } from "./fixtures.ts";

test("el favicon carga con la CSP estricta", async ({ openApp }) => {
  const window = await (await openApp("http://127.0.0.1:1")).firstWindow();
  await expect(window.getByRole("main")).toBeVisible();
  const width = await window.evaluate(async () => {
    const image = new Image();
    image.src = document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.href ?? "";
    // Falla si la CSP o la ruta impiden cargarlo.
    await image.decode();
    return image.naturalWidth;
  });
  expect(width).toBeGreaterThan(0);
});
