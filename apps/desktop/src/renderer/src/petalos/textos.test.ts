import { expect, test } from "vitest";
import { type Area, clearance as clearanceOf } from "./textos.ts";

/** El más largo de los originales mide 14 px. */
const reach = 7;
const nearText = 14;
const clearance = (areas: Area[], x: number, y: number) => clearanceOf(areas, x, y, reach);

const texto = { left: 100, top: 100, right: 300, bottom: 120 };

test("detrás de un texto, o rozándolo, un pétalo no brilla", () => {
  expect(clearance([texto], 200, 110)).toBe(0);
  expect(clearance([texto], 100 - nearText, 110)).toBe(0);
  expect(clearance([texto], 300, 120 + nearText)).toBe(0);
});

test("se enciende poco a poco al alejarse del más cercano", () => {
  const other = { left: 100, top: 200, right: 300, bottom: 220 };
  const steps = [140, 145, 150, 155, 160].map((y) => clearance([texto, other], 200, y));
  expect(steps[0]).toBeGreaterThan(0);
  expect(steps[4]).toBeLessThan(1);
  expect(steps[2]).toBeGreaterThan(steps[0] ?? 1);
  // Más abajo ya manda el otro.
  expect(clearance([texto, other], 200, 175)).toBeLessThan(clearance([texto], 200, 175));
  expect(clearance([texto], 200, 500)).toBe(1);
  expect(clearance([], 200, 110)).toBe(1);
});

test("uno más grande se atenúa desde más lejos: su punta no llega encendida al texto", () => {
  expect(clearanceOf([texto], 200, 140, 7)).toBeGreaterThan(0);
  expect(clearanceOf([texto], 200, 140, 17.5)).toBe(0);
});
