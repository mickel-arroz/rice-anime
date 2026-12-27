import { expect, test } from "vitest";
import type { ActualizacionStatus } from "../../shared/actualizaciones.ts";
import { actualizacionText, restartText } from "./actualizaciones.ts";

const now = new Date(2026, 11, 24, 21, 0);
const checkedAt = new Date(2026, 11, 24, 20, 39).toISOString();
const say = (status: ActualizacionStatus, checked: string | null = checkedAt) => {
  const said = actualizacionText({ version: "1.3.0", checkedAt: checked, status }, now);
  return [said.title, said.text, said.warning].filter(Boolean).join(" | ");
};
const retry =
  "Revisa tu conexión a internet. La app lo intenta otra vez al abrirse, o en 24 horas.";

test.each<[ActualizacionStatus, string]>([
  [
    { name: "up-to-date" },
    "Al día | Se buscó hoy, 20:39. La app busca sola al abrirse y cada 24 horas.",
  ],
  // Que se busca lo dice el botón.
  [
    { name: "checking", known: null },
    "Se buscó hoy, 20:39 | La app busca sola al abrirse y cada 24 horas.",
  ],
  [
    { name: "checking", known: { name: "ready", version: "1.4.0" } },
    "La versión 1.4.0 está lista | Reinicia la app para usarla.",
  ],
  [
    { name: "downloading", version: "1.4.0", percent: 46, totalBytes: 112 * 1024 ** 2 },
    "Descargando la versión 1.4.0 | 46\u00a0% de 112 MB. Puedes seguir usando la app.",
  ],
  [
    { name: "downloading", version: "1.4.0", percent: 0, totalBytes: null },
    "Descargando la versión 1.4.0 | Puedes seguir usando la app.",
  ],
  [{ name: "check-failed", known: null }, `No pudimos buscar actualizaciones | ${retry}`],
  // La que ya había se puede instalar igual.
  [
    { name: "check-failed", known: { name: "ready", version: "1.4.0" } },
    "La versión 1.4.0 está lista | Reinicia la app para usarla. | No pudimos buscar actualizaciones. Revisa tu conexión a internet.",
  ],
  [
    { name: "download-failed", version: "1.4.0" },
    `No pudimos descargar la versión 1.4.0 | ${retry}`,
  ],
  [{ name: "never" }, "Todavía no se ha buscado | La app busca sola al abrirse y cada 24 horas."],
  [
    { name: "unsupported" },
    "Esta copia no se actualiza | Corre desde el código fuente. Solo la app instalada busca actualizaciones.",
  ],
  [
    { name: "available", version: "1.4.0", install: "appimage" },
    "Hay una versión nueva: 1.4.0 | La app no puede reemplazar su archivo en esa carpeta: baja la nueva de la página de descarga y ponla en su lugar.",
  ],
  [
    { name: "available", version: "1.4.0", install: "failed" },
    "Hay una versión nueva: 1.4.0 | No pudimos instalarla al reiniciar: bájala de la página de descarga e instálala a mano.",
  ],
])("%j", (status, expected) => {
  expect(say(status)).toBe(expected);
});

test.each<[ActualizacionStatus, true | undefined]>([
  [{ name: "check-failed", known: null }, true],
  [{ name: "download-failed", version: "1.4.0" }, true],
  // Lo primero que dice es que hay una lista; el fallo va aparte.
  [{ name: "check-failed", known: { name: "ready", version: "1.4.0" } }, undefined],
  [{ name: "available", version: "1.4.0", install: "failed" }, undefined],
])("%j es un fallo: %s", (status, expected) => {
  expect(actualizacionText({ version: "1.3.0", checkedAt, status }, now).isFailure).toBe(expected);
});

test("dice cuándo se buscó, también si es la primera vez, ahora mismo u otro día", () => {
  expect(say({ name: "checking", known: null }, null)).toBe(
    "Todavía no se ha buscado | La app busca sola al abrirse y cada 24 horas.",
  );
  expect(say({ name: "up-to-date" }, now.toISOString())).toContain("Se buscó ahora mismo.");
  const before = new Date(2026, 11, 3, 20, 39).toISOString();
  expect(say({ name: "up-to-date" }, before)).toContain("Se buscó el 3 dic 2026, 20:39.");
});

test("antes de reiniciar dice qué le pasa a la Descarga en curso", () => {
  const current = { title: "Faro de Sal", number: 11 };
  const stops =
    "Se detiene al cerrar la app y se retoma cuando vuelva a abrirse, aunque puede que empiece de cero.";

  expect(restartText(current, 46)).toBe(
    `Está bajando Faro de Sal, Episodio 11, y va por el 46\u00a0%. ${stops}`,
  );
  // Una lista HLS no dice cuánto pesa.
  expect(restartText(current, null)).toBe(`Está bajando Faro de Sal, Episodio 11. ${stops}`);
  // Terminó con la pregunta abierta.
  expect(restartText(null, null)).toBe("No hay ninguna Descarga en curso.");
});
