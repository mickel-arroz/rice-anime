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
