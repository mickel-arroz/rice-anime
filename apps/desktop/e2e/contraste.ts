import type { Page } from "@playwright/test";

/**
 * Los textos a la vista que no llegan a 4,5:1 con lo que tienen detrás, como "Bajando: 3.2". No cuenta lo
 * desactivado. Con un panel abierto, solo mira el panel.
 */
export const textosQueNoSeLeen = (window: Page) =>
  window.evaluate(() => {
    type Color = [number, number, number, number];
    const parse = (color: string): Color => {
      const [red = 0, green = 0, blue = 0, alpha = 1] = (color.match(/[\d.]+/g) ?? []).map(Number);
      // Una mezcla de `color-mix` sale como `color(srgb 0.9 0.9 1)`, de 0 a 1.
      const scale = color.startsWith("color(srgb ") ? 255 : 1;
      return [red * scale, green * scale, blue * scale, alpha];
    };
    const over = ([r, g, b, alpha]: Color, [r2, g2, b2]: Color): Color => {
      const mix = (one: number, other: number) => one * alpha + other * (1 - alpha);
      return [mix(r, r2), mix(g, g2), mix(b, b2), 1];
    };
    // La de WCAG.
    const luminance = ([red, green, blue]: Color) => {
      const [r = 0, g = 0, b = 0] = [red, green, blue].map((value) => {
        const part = value / 255;
        return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const backdrop = (element: Element | null): Color => {
      if (!element) return [255, 255, 255, 1];
      const { backgroundColor, opacity } = getComputedStyle(element);
      const [red, green, blue, alpha] = parse(backgroundColor);
      const behind = alpha * Number(opacity) === 1 ? undefined : backdrop(element.parentElement);
      return behind
        ? over([red, green, blue, alpha * Number(opacity)], behind)
        : [red, green, blue, 1];
    };

    const root = [...document.querySelectorAll("dialog:modal")].at(-1) ?? document.body;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const failing: string[] = [];
    while (walker.nextNode()) {
      const text = walker.currentNode.nodeValue?.trim();
      const element = walker.currentNode.parentElement;
      if (!text || !element?.checkVisibility({ opacityProperty: true })) continue;
      if (element.closest(".visually-hidden, [aria-disabled=true], :disabled, option")) continue;
      let opacity = 1;
      for (let one: Element | null = element; one; one = one.parentElement) {
        opacity *= Number(getComputedStyle(one).opacity);
      }
      const behind = backdrop(element);
      const [red, green, blue, alpha] = parse(getComputedStyle(element).color);
      const color = over([red, green, blue, alpha * opacity], behind);
      const [low = 0, high = 0] = [luminance(color), luminance(behind)].sort((a, b) => a - b);
      const ratio = (high + 0.05) / (low + 0.05);
      if (ratio < 4.5) failing.push(`${text}: ${ratio.toFixed(1)}`);
    }
    return failing;
  });
