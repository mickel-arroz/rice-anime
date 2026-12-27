/** Rojo, verde y azul, de 0 a 255. */
export type Rgb = readonly [number, number, number];

const white: Rgb = [255, 255, 255];
const black: Rgb = [0, 0, 0];

/** Lee "#e3a5b9", o "rgb(227, 165, 185)" como lo da el navegador. */
export function readColor(text: string): Rgb {
  const parts = text.startsWith("#")
    ? [1, 3, 5].map((at) => Number.parseInt(text.slice(at, at + 2), 16))
    : (text.match(/[\d.]+/g) ?? []).map(Number);
  const [red = 0, green = 0, blue = 0] = parts;
  return [red, green, blue];
}

const toCss = (color: Rgb) => `rgb(${color.map(Math.round).join(" ")})`;

const mix = (from: Rgb, to: Rgb, amount: number): Rgb => {
  const part = (index: 0 | 1 | 2) => from[index] + (to[index] - from[index]) * amount;
  return [part(0), part(1), part(2)];
};

/** La luminancia de WCAG. */
function luminance(color: Rgb) {
  const linear = (value: number) => {
    const part = value / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(color[0]) + 0.7152 * linear(color[1]) + 0.0722 * linear(color[2]);
}

export function contrast(one: Rgb, other: Rgb) {
  const [low = 0, high = 0] = [luminance(one), luminance(other)].sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
}

/** El degradado de un pétalo de ese color, algo más oscuro en la base y más claro en la punta. */
export function degradado(color: Rgb) {
  return { base: toCss(mix(color, black, 0.15)), punta: toCss(mix(color, white, 0.2)) };
}

/**
 * Ese color, tan cerca del fondo que un texto encima se lee como con el original: `original` es el de los
 * pétalos de siempre detrás de un texto, que ya tiene el contraste medido.
 */
export function trasTexto(color: Rgb, { fondo, original }: { fondo: Rgb; original: Rgb }): string {
  const limit = contrast(fondo, original);
  let amount = 0.4;
  while (
    amount > 0 &&
    contrast(fondo, mix(fondo, color, amount).map(Math.round) as unknown as Rgb) > limit
  ) {
    amount -= 0.01;
  }
  return toCss(mix(fondo, color, Math.max(amount, 0)));
}
