import { expect, test } from "vitest";
import {
  maxCarpetaLength,
  maxWindowsPath,
  minuteMs,
  quitTimeoutMs,
  revisionLockMs,
  revisionPauseMs,
  revisionStopMs,
  revisionVerificationMs,
} from "../index.ts";

test("la espera de la verificación cabe en el candado de la Revisión, con lo que se tarda en leer después", () => {
  expect(revisionVerificationMs).toBe(10 * minuteMs);
  expect(revisionVerificationMs + revisionPauseMs).toBeLessThan(revisionLockMs / 2);
});

test("salir de la app da tiempo a soltar el candado de la Revisión", () => {
  expect(quitTimeoutMs).toBeGreaterThan(revisionStopMs);
});

test("el nombre más largo de la carpeta de un Anime deja sitio en una ruta de Windows", () => {
  expect(maxWindowsPath).toEqual({ file: 259, folder: 247 });
  expect(maxCarpetaLength).toBeLessThan(maxWindowsPath.folder / 2);
});
