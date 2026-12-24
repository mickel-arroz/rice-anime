import { expect, test } from "vitest";
import { sinceText } from "./dates.ts";

test("dice desde cuándo, a mitad de una frase", () => {
  const now = new Date(2026, 11, 24, 21, 0);

  expect(sinceText(new Date(2026, 11, 24, 20, 39), now)).toBe("hoy a las 20:39");
  expect(sinceText(new Date(2026, 11, 23, 9, 5), now)).toBe("ayer a las 09:05");
  expect(sinceText(new Date(2026, 11, 3, 20, 39), now)).toBe("el 3 dic 2026 a las 20:39");
});
