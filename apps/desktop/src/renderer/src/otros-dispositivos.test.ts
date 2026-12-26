import { expect, test } from "vitest";
import { alliText, isDownloadedIn, type OtroDispositivo } from "./otros-dispositivos.ts";

const now = new Date(2026, 11, 24, 20, 0);
const finishedAt = new Date(2026, 11, 24, 18, 20).toISOString();
const laptop: OtroDispositivo = {
  id: "laptop",
  name: "Laptop",
  episodios: {
    status: "known",
    value: new Map([
      [1, { number: 1, result: "completed", finishedAt }],
      [2, { number: 2, result: "failed", finishedAt }],
      [3, { number: 3, result: "cancelled", finishedAt }],
    ]),
  },
};

test("dice qué pasó con un Episodio en otro Dispositivo, y cuándo", () => {
  const texts = [1, 2, 3, 4].map((number) => alliText(laptop, number, now));
  expect(texts).toEqual([
    { text: "Descargado, hoy, 18:20", isFailed: false },
    { text: "Descarga fallida, hoy, 18:20", isFailed: true },
    { text: "Descarga cancelada, hoy, 18:20", isFailed: false },
    { text: "No lo tiene", isFailed: false },
  ]);
  expect([1, 2, 3, 4].map((number) => isDownloadedIn(laptop, number))).toEqual([
    true,
    false,
    false,
    false,
  ]);
});

test("si no se pudo saber, no dice que no lo tiene", () => {
  const unknown: OtroDispositivo = { ...laptop, episodios: { status: "unknown" } };
  expect(alliText(unknown, 1, now).text).toBe("No pudimos comprobarlo");
  expect(isDownloadedIn(unknown, 1)).toBe(false);
});
