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

test("lo que el tema oscuro cambia es gris: ni negro puro, ni con matiz", () => {
  const dark = css.slice(css.indexOf("@MEDIA (PREFERS-COLOR-SCHEME: DARK)"));
  const own = ["--background", "--surface", "--panel", "--avatar", "--on-avatar", "--on-accent"];
  const colors = [
    ...own.map((token) => css.split(`${token.toUpperCase()}: LIGHT-DARK(`)[1]?.slice(9, 16)),
    ...(dark.match(/#[0-9A-F]{6}/g) ?? []),
  ];

  expect(colors.length).toBeGreaterThan(own.length);
  for (const color of colors) {
    expect(color).toMatch(/^#([0-9A-F]{2})\1\1$/);
    expect(color).not.toBe("#000000");
  }
});

test.each(["light", "dark"] as const)(
  "con un pétalo detrás, los textos del fondo conservan un contraste de 4,5 (%s)",
  (theme) => {
    const dark = css.slice(css.indexOf("@MEDIA (PREFERS-COLOR-SCHEME: DARK)"));
    const colorOf = (token: string) => {
      const own = theme === "dark" && new RegExp(`${token}: (#\\w{6})`, "i").exec(dark)?.[1];
      const both = new RegExp(`${token}: light-dark\\((#\\w{6}), (#\\w{6})`, "i").exec(css);
      return own || both?.[theme === "light" ? 1 : 2] || "";
    };
    const petalo = colorOf("--petalo-tras-texto");

    expect(contrast(petalo, colorOf("--background"))).toBeGreaterThan(1.1);
    for (const token of ["--ink", "--ink-secondary", "--accent", "--alert"]) {
      expect(contrast(colorOf(token), petalo), token).toBeGreaterThanOrEqual(4.5);
    }
    // No es un texto: es el punto de "Conectado".
    expect(contrast(colorOf("--connected"), petalo)).toBeGreaterThanOrEqual(3);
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
