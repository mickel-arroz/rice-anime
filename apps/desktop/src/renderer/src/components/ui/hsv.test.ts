import { expect, test } from "vitest";
import { readHex, rgbToHex, toHex, toHsv, toRgb } from "./hsv.ts";

test.each([
  ["#ff0000", 0, 1, 1],
  ["#00ff00", 120, 1, 1],
  ["#0000ff", 240, 1, 1],
  ["#808000", 60, 1, 128 / 255],
  ["#ffffff", 0, 0, 1],
  ["#000000", 0, 0, 0],
])("%s tiene su tono, su saturación y su brillo", (hex, hue, saturation, brightness) => {
  expect(toHsv(hex)).toEqual({ hue, saturation, brightness });
});

test("ir y volver da el mismo color", () => {
  for (let one = 0; one < 0x1000000; one += 9973) {
    const hex = `#${one.toString(16).padStart(6, "0")}`;
    expect(toHex(toHsv(hex))).toBe(hex);
    expect(rgbToHex(toRgb(hex))).toBe(hex);
  }
  // El final de la barra de tono es otra vez el rojo.
  expect(toHex({ hue: 360, saturation: 1, brightness: 1 })).toBe("#ff0000");
});

test("lee un color escrito o pegado, y nada a medias", () => {
  expect(["#E3A5B9", " e3a5b9 ", "#fa0"].map(readHex)).toEqual(["#e3a5b9", "#e3a5b9", "#ffaa00"]);
  expect(["", "#", "#e3a5", "#e3a5bz", "rojo"].map(readHex)).toEqual([
    null,
    null,
    null,
    null,
    null,
  ]);
});
