import { expect, test } from "vitest";
import { episodioCell, episodioLabel, episodioRanges, lastDetection } from "./episodios.ts";

const list = (...numbers: number[]) => numbers.map((number) => ({ number, detectedAt: null }));
const upTo = (last: number) => Array.from({ length: last }, (_, index) => index + 1);
const summary = (numbers: number[]) =>
  episodioRanges(list(...numbers)).map(({ label, episodios }) => [label, episodios.length]);

test("hasta 100 Episodios van juntos, aunque sus números no empiecen en 1", () => {
  expect(episodioRanges(list(...upTo(100)))).toHaveLength(1);
  expect(episodioRanges(list(...upTo(40).map((number) => number + 80)))).toHaveLength(1);
});

test("con más de 100 van por tramos de 100 números, y el último llega hasta donde haya", () => {
  expect(summary(upTo(101))).toEqual([
    ["1 a 100", 100],
    ["101 a 101", 1],
  ]);
  const long = summary(upTo(1124));
  expect(long).toHaveLength(12);
  expect(long.at(-1)).toEqual(["1101 a 1124", 24]);
});

test("los especiales, el 0 y los números que faltan no descuadran los tramos", () => {
  expect(summary([0, ...upTo(100), 100.5, 101, 350])).toEqual([
    ["0 a 100", 102],
    ["101 a 101", 1],
    ["350 a 350", 1],
  ]);
});

test("las casillas llevan al menos dos cifras", () => {
  expect([1, 6.5, 12, 1124].map(episodioLabel)).toEqual(["01", "6.5", "12", "1124"]);
});

test("la última detección es la más reciente, y no se dice si falta alguna", () => {
  const [one, two] = ["2026-12-01T10:00:00.000Z", "2026-12-02T10:00:00.000Z"];
  const [episodio] = list(1);
  if (!episodio) throw new Error("Sin Episodio");
  const detected = (...dates: (string | null)[]) =>
    lastDetection(dates.map((detectedAt) => ({ ...episodio, detectedAt })))?.toISOString();

  expect(detected(two, one)).toBe(two);
  expect(detected(two, null)).toBeUndefined();
  expect(detected()).toBeUndefined();
});

test("cada casilla dice si va antes del Episodio de inicio, es ese o va después, y si es especial", () => {
  expect([5, 5.5, 6, 6.5, 7].map((number) => episodioCell(number, 6))).toEqual([
    { state: "off", special: false },
    { state: "off", special: true },
    { state: "start", special: false },
    { state: "included", special: true },
    { state: "included", special: false },
  ]);
});

test.each([null, undefined])("sin Episodio de inicio (%s) todas están apagadas", (start) => {
  expect(episodioCell(0, start)).toEqual({ state: "off", special: false });
  expect(episodioCell(7.5, start)).toEqual({ state: "off", special: true });
});
