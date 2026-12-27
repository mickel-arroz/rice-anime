import { expect, type Page } from "@playwright/test";
import { test } from "./anime-fixtures.ts";
import { accountItem, openAccountMenu } from "./fixtures.ts";
import { ajustes } from "./pantalla.ts";

/* "Pétalos del fondo", en Ajustes. */

const abrir = async (window: Page) => {
  await openAccountMenu(window);
  await accountItem(window, "Ajustes").click();
  await seccion(window).scrollIntoViewIfNeeded();
};
const seccion = (window: Page) =>
  ajustes(window).getByRole("region", { name: "Pétalos del fondo" });
const medida = (window: Page, name: string) => seccion(window).getByRole("slider", { name });
const color = (window: Page, name: string) => seccion(window).getByRole("radio", { name });
const interruptor = (window: Page) => seccion(window).getByRole("switch");
const restablecer = (window: Page) =>
  seccion(window).getByRole("button", { name: "Restablecer los originales" });
const fondo = (window: Page) => window.locator("[aria-hidden=true] > canvas");
const muestra = (window: Page) =>
  seccion(window).getByRole("img", { name: "Así se ven los pétalos" }).locator("canvas");

/** Cuánto se pinta en ese lienzo, y de qué color es en promedio. */
const pintado = (canvas: ReturnType<typeof fondo>) =>
  canvas.evaluate((one: HTMLCanvasElement) => {
    const data = one.getContext("2d")?.getImageData(0, 0, one.width, one.height).data ?? [];
    const sum = { pixels: 0, red: 0, blue: 0 };
    for (let index = 0; index < data.length; index += 4) {
      if ((data[index + 3] ?? 0) < 128) continue;
      sum.pixels++;
      sum.red += data[index] ?? 0;
      sum.blue += data[index + 2] ?? 0;
    }
    return { pixels: sum.pixels, isBlue: sum.blue > sum.red };
  });

test("se ven en la muestra y en el fondo al cambiarlos, se recuerdan y se restablecen", async ({
  opened: { window, reopen },
}) => {
  await abrir(window);
  await expect(restablecer(window)).toBeDisabled();
  const [antes, fondoAntes] = [await pintado(muestra(window)), await pintado(fondo(window))];
  expect(antes.pixels).toBeGreaterThan(0);
  expect(antes.isBlue).toBe(false);

  await medida(window, "Tamaño").fill("250");
  await medida(window, "Cantidad").fill("300");
  await medida(window, "Velocidad").fill("200");
  await medida(window, "Transparencia").press("ArrowLeft");
  await expect(medida(window, "Transparencia")).toHaveAttribute("aria-valuetext", "45 %");
  await color(window, "Azul").check();
  for (const [canvas, before] of [
    [muestra(window), antes],
    [fondo(window), fondoAntes],
  ] as const) {
    const now = await pintado(canvas);
    expect(now.pixels).toBeGreaterThan(before.pixels * 4);
    expect(now.isBlue).toBe(true);
  }

  const later = await reopen();
  await abrir(later);
  await expect(medida(later, "Tamaño")).toHaveValue("250");
  await expect(medida(later, "Cantidad")).toHaveValue("300");
  await expect(medida(later, "Velocidad")).toHaveValue("200");
  await expect(color(later, "Azul")).toBeChecked();

  await restablecer(later).click();
  await expect(medida(later, "Tamaño")).toHaveValue("100");
  await expect(medida(later, "Cantidad")).toHaveValue("100");
  await expect(medida(later, "Velocidad")).toHaveValue("100");
  await expect(medida(later, "Transparencia")).toHaveValue("50");
  await expect(color(later, "Cerezo, el original")).toBeChecked();
  await expect(restablecer(later)).toBeDisabled();
  await expect(restablecer(later)).toBeFocused();
});

test("se pueden quitar, y siguen quitados al volver a abrir la app", async ({
  opened: { window, reopen },
}) => {
  await expect(fondo(window)).toBeAttached();
  await abrir(window);
  await interruptor(window).click();
  await expect(fondo(window)).toHaveCount(0);
  await expect(muestra(window)).toHaveCount(0);

  const later = await reopen();
  await abrir(later);
  await expect(interruptor(later)).not.toBeChecked();
  await expect(fondo(later)).toHaveCount(0);
  await interruptor(later).click();
  await expect(fondo(later)).toBeAttached();
});

test("un color cualquiera también vale, y con menos movimiento la muestra se queda quieta", async ({
  opened: { window },
}) => {
  await window.emulateMedia({ reducedMotion: "reduce" });
  await abrir(window);
  await expect(fondo(window)).toHaveCount(0);
  await expect(seccion(window)).toContainText("Tu sistema pide menos movimiento");
  await seccion(window).getByLabel("Otro color").fill("#2040ff");
  await expect.poll(async () => (await pintado(muestra(window))).isBlue).toBe(true);
  const still = await pintado(muestra(window));
  await window.waitForTimeout(500);
  expect(await pintado(muestra(window))).toEqual(still);
});
