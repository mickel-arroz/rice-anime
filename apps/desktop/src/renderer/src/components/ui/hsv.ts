/** Tono, de 0 a 360; saturación y brillo, de 0 a 1. */
export interface Hsv {
  hue: number;
  saturation: number;
  brightness: number;
}
/** Rojo, verde y azul, de 0 a 255. */
export type Rgb = readonly [number, number, number];

/** De "#e3a5b9". */
export function toRgb(hex: string): Rgb {
  const part = (at: number) => Number.parseInt(hex.slice(at, at + 2), 16);
  return [part(1), part(3), part(5)];
}

export const rgbToHex = (rgb: Rgb) =>
  `#${rgb.map((part) => Math.round(part).toString(16).padStart(2, "0")).join("")}`;

export function toHsv(hex: string): Hsv {
  const [red, green, blue] = toRgb(hex);
  const max = Math.max(red, green, blue);
  const range = max - Math.min(red, green, blue);
  const sixth = () => {
    if (range === 0) return 0;
    if (max === red) return ((green - blue) / range + 6) % 6;
    return max === green ? (blue - red) / range + 2 : (red - green) / range + 4;
  };
  return { hue: sixth() * 60, saturation: max && range / max, brightness: max / 255 };
}

export function toHex({ hue, saturation, brightness }: Hsv) {
  const part = (from: number) => {
    const at = (from + hue / 60) % 6;
    return 255 * brightness * (1 - saturation * Math.max(0, Math.min(at, 4 - at, 1)));
  };
  return rgbToHex([part(5), part(3), part(1)]);
}

/** Lo que alguien escribe o pega como color: "e3a5b9", "#E3A5B9" o "#fff". `null` si todavía no lo es. */
export function readHex(text: string) {
  const digits = text.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{6}$/.test(digits)) return `#${digits}`;
  return /^[0-9a-f]{3}$/.test(digits) ? `#${digits.replace(/./g, "$&$&")}` : null;
}
