import { expect, test } from "vitest";
import { type CasillaState, familiaOf, familiasIn } from "./casillas.ts";

test("el que espera a que haya un Sitio no pide atención: sigue solo", () => {
  expect(familiaOf("no-sitio")).toBe("paused");
});

test("cada estado tiene la familia que dice el spec", () => {
  // La tabla de docs/design/f8/README.md.
  const reparto = {
    downloaded: ["downloaded"],
    onTheWay: ["downloading", "queued", "upcoming"],
    paused: ["paused"],
    attention: ["apart", "failed", "changed"],
    off: ["off", "cancelled", "missing", "special"],
  } satisfies Record<string, CasillaState[]>;
  for (const [familia, states] of Object.entries(reparto)) {
    for (const state of states) expect(familiaOf(state), state).toBe(familia);
  }
});

test("la leyenda nombra cada familia una sola vez, en su orden, y solo las que hay", () => {
  expect(familiasIn(["missing", "paused", "queued", "special", "upcoming", "downloaded"])).toEqual([
    "downloaded",
    "onTheWay",
    "paused",
    "off",
  ]);
  expect(familiasIn(["changed", "failed"])).toEqual(["attention"]);
  expect(familiasIn([])).toEqual([]);
});
