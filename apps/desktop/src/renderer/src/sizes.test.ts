import { expect, test } from "vitest";
import { sizeText } from "./sizes.ts";

test.each([
  [90_194_313_216, "84 GB"],
  [4_509_715_661, "4,2 GB"],
  [2_199_023_255_552, "2 TB"],
  [325_058_560, "310 MB"],
  [5_033_165, "4,8 MB"],
  [0, "0 MB"],
])("%i bytes son %s", (bytes, text) => {
  expect(sizeText(bytes)).toBe(text);
});
