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
