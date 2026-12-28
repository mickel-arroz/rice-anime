import { expect, type Page } from "@playwright/test";
import { test } from "./anime-fixtures.ts";
import { textosQueNoSeLeen } from "./contraste.ts";
import { accountItem, openAccountMenu, setTheme } from "./fixtures.ts";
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
const otroColor = (window: Page) => seccion(window).getByRole("button", { name: "Otro color" });
const selector = (window: Page) => window.getByRole("dialog", { name: "Otro color" });
const campo = (window: Page, name: string) => selector(window).getByRole("textbox", { name });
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
  await otroColor(window).click();
  await campo(window, "Hexadecimal").fill("#2040ff");
  await expect.poll(async () => (await pintado(muestra(window))).isBlue).toBe(true);
  const still = await pintado(muestra(window));
  await window.waitForTimeout(500);
  expect(await pintado(muestra(window))).toEqual(still);
});

test("“Otro color” se elige arrastrando, con las flechas o escribiéndolo, y Escape solo cierra el selector", async ({
  opened: { window },
}) => {
  await abrir(window);
  const hex = campo(window, "Hexadecimal");
  await otroColor(window).click();
  await expect(hex).toHaveValue("#e3a5b9");
  const area = selector(window).getByRole("slider", { name: "Saturación y brillo" });
  await expect(area).toBeFocused();
  // Abrirlo no elige nada.
  await expect(color(window, "Cerezo, el original")).toBeChecked();

  // La esquina del color más vivo, saliéndose.
  const box = await area.boundingBox();
  if (!box) throw new Error("No está a la vista");
  await window.mouse.move(box.x + 20, box.y + 60);
  await window.mouse.down();
  await window.mouse.move(box.x + box.width + 30, box.y - 30);
  await window.mouse.up();
  await selector(window).getByRole("slider", { name: "Tono" }).fill("240");
  await expect(hex).toHaveValue("#0000ff");
  await expect(color(window, "Cerezo, el original")).not.toBeChecked();
  await expect.poll(async () => (await pintado(fondo(window))).isBlue).toBe(true);

  // Hasta el blanco y de vuelta, sin perder el tono.
  await area.focus();
  for (const _ of Array(10)) await window.keyboard.press("Shift+ArrowLeft");
  await expect(hex).toHaveValue("#ffffff");
  for (const _ of Array(10)) await window.keyboard.press("Shift+ArrowRight");
  await expect(hex).toHaveValue("#0000ff");

  await campo(window, "Verde").fill("128");
  await expect(hex).toHaveValue("#0080ff");
  // A medias no cambia nada, y al salir vuelve a decir el que hay.
  await hex.fill("#00");
  await expect(hex).toHaveAttribute("aria-invalid", "true");
  await expect(campo(window, "Verde")).toHaveValue("128");
  await campo(window, "Verde").focus();
  await expect(hex).toHaveValue("#0080ff");

  await window.keyboard.press("Escape");
  await expect(selector(window)).toHaveCount(0);
  await expect(ajustes(window)).toBeVisible();
  await expect(otroColor(window)).toBeFocused();
  await expect(otroColor(window)).toHaveAccessibleName("Otro color elegido: #0080ff");
});

test("el selector de color cabe entero en cualquier ventana, y se lee en los dos temas", async ({
  opened: { window },
}) => {
  await abrir(window);
  for (const [width, height] of [
    [1100, 860],
    [700, 600],
    [480, 720],
  ] as const) {
    await window.setViewportSize({ width, height });
    await otroColor(window).scrollIntoViewIfNeeded();
    await otroColor(window).click();
    await expect(selector(window)).toBeInViewport({ ratio: 1 });
    expect(await selector(window).evaluate((one) => one.scrollHeight - one.clientHeight)).toBe(0);
    for (const theme of ["light", "dark"] as const) {
      await setTheme(window, theme);
      expect(await textosQueNoSeLeen(window)).toEqual([]);
    }
    await window.keyboard.press("Escape");
  }
});
