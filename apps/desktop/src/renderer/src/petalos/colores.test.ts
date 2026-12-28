import { expect, test } from "vitest";
import { contrast, readColor, trasTexto } from "./colores.ts";

/** Los de `tokens.css`, y la tinta secundaria, que es la que menos contraste tiene. */
const temas = [
  { name: "claro", fondo: "#ffffff", original: "#f4d2dc", tinta: "#595959" },
  { name: "oscuro", fondo: "#141414", original: "#583141", tinta: "#a8a8a8" },
];
const colores = ["#ffffff", "#000000", "#ffff00", "#0000ff", "#00ff00", "#ff0000", "#a88be0"];

test.each(temas)("con cualquier color, un texto con un pétalo detrás se lee (%o)", (tema) => {
  const [fondo, original, tinta] = [tema.fondo, tema.original, tema.tinta].map(readColor);
  if (!fondo || !original || !tinta) throw new Error("Sin colores");
  for (const color of colores) {
    const detras = readColor(trasTexto(readColor(color), { fondo, original }));
    expect(contrast(detras, tinta), color).toBeGreaterThanOrEqual(4.5);
  }
});

test("lee un color como lo escribe el selector, y como lo da el navegador", () => {
  expect(readColor("#e3a5b9")).toEqual([227, 165, 185]);
  expect(readColor("rgb(227, 165, 185)")).toEqual([227, 165, 185]);
});
