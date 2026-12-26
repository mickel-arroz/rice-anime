import { expect, test } from "vitest";
import { agoText, sinceText } from "./dates.ts";

test("dice desde cuándo, a mitad de una frase", () => {
  const now = new Date(2026, 11, 24, 21, 0);

  expect(sinceText(new Date(2026, 11, 24, 20, 39), now)).toBe("hoy a las 20:39");
  expect(sinceText(new Date(2026, 11, 23, 9, 5), now)).toBe("ayer a las 09:05");
  expect(sinceText(new Date(2026, 11, 3, 20, 39), now)).toBe("el 3 dic 2026 a las 20:39");
});

test.each([
  [-5, "ahora"],
  [59, "ahora"],
  [60, "hace 1 min"],
  [4 * 60 + 59, "hace 4 min"],
  [60 * 60, "hace 1 h"],
  [119 * 60, "hace 1 h"],
])("de hace %i segundos dice “%s”", (seconds, text) => {
  const now = new Date(2026, 11, 24, 21, 0);

  expect(agoText(new Date(now.getTime() - seconds * 1000), now)).toBe(text);
});
