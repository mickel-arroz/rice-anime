import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "vitest";
import { palette } from "../shared/palette.ts";

const css = readFileSync(
  resolve(import.meta.dirname, "../renderer/src/styles/tokens.css"),
  "utf8",
).toUpperCase();

test.each([
  ["--background", palette.background],
  ["--accent", palette.accent],
  ["--on-accent", palette.onAccent],
  ["--alert", palette.alert],
])("la paleta coincide con el token %s de la ventana", (token, { light, dark }) => {
  expect(css).toContain(`${token}: light-dark(${light}, ${dark});`.toUpperCase());
});

const themes = ["light", "dark"] as const;

/** El color de ese token en ese tema. */
function colorOf(token: string, theme: (typeof themes)[number]) {
  const both = new RegExp(`${token}: light-dark\\((#\\w{6}), (#\\w{6})\\)`, "i").exec(css);
  if (!both) throw new Error(`Sin un color para cada tema: ${token}`);
  return both[theme === "light" ? 1 : 2] as string;
}

test("el tema oscuro es gris: ni negro puro, ni con matiz", () => {
  for (const token of [
    ...["--background", "--surface", "--panel", "--line", "--skeleton", "--control"],
    ...["--ink", "--ink-secondary", "--on-panel", "--avatar", "--on-avatar", "--on-accent"],
  ]) {
    expect(colorOf(token, "dark"), token).toMatch(/^#([0-9A-F]{2})\1\1$/);
    expect(colorOf(token, "dark"), token).not.toBe("#000000");
  }
});

/** Los que se leen: textos, y el número de una casilla. */
const texts = [
  ...["--ink", "--ink-secondary", "--on-panel", "--accent", "--alert"],
  ...["--casilla-downloaded", "--casilla-on-the-way", "--casilla-attention", "--casilla-off"],
  ...["--en-emision", "--finalizado"],
];

test.each(themes)(
  "los textos y las casillas tienen un contraste de 4,5 en cada fondo (%s)",
  (theme) => {
    for (const fondo of ["--background", "--surface", "--panel"]) {
      for (const token of texts) {
        const ratio = contrast(colorOf(token, theme), colorOf(fondo, theme));
        expect(ratio, `${token} sobre ${fondo}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    const onAccent = contrast(colorOf("--on-accent", theme), colorOf("--accent", theme));
    expect(onAccent).toBeGreaterThanOrEqual(4.5);
  },
);

test.each(themes)("el borde de un control se distingue en cada fondo (%s)", (theme) => {
  for (const fondo of ["--background", "--surface", "--panel"]) {
    const ratio = contrast(colorOf("--control", theme), colorOf(fondo, theme));
    expect(ratio, fondo).toBeGreaterThanOrEqual(3);
  }
});

test.each(themes)(
  "con un pétalo detrás, los textos del fondo conservan un contraste de 4,5 (%s)",
  (theme) => {
    const petalo = colorOf("--petalo-tras-texto", theme);

    expect(contrast(petalo, colorOf("--background", theme))).toBeGreaterThan(1.1);
    for (const token of ["--ink", "--ink-secondary", "--accent", "--alert"]) {
      expect(contrast(colorOf(token, theme), petalo), token).toBeGreaterThanOrEqual(4.5);
    }
    // No es un texto: es el punto de "Conectado".
    expect(contrast(colorOf("--connected", theme), petalo)).toBeGreaterThanOrEqual(3);
  },
);

function contrast(one: string, other: string) {
  const [low = 0, high = 0] = [luminance(one), luminance(other)].sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
}

/** La de WCAG. */
function luminance(color: string) {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) => {
    const part = Number.parseInt(color.slice(at, at + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}
