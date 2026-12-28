import { recoverConexionMs, retryConexionMs } from "@rice-anime/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { type Conexion, type Conexiones, createConexionesPorServidor } from "./conexiones.ts";

beforeEach(() => vi.useFakeTimers({ toFake: ["performance"] }));
afterEach(() => vi.useRealTimers());
const pass = (ms: number) => vi.advanceTimersByTime(ms);

/** Las que caben ahora, que se quedan abiertas. */
function fill(conexiones: Conexiones) {
  const open: Conexion[] = [];
  for (let one = conexiones.take(); one; one = conexiones.take()) open.push(one);
  return open;
}
const releaseAll = (open: Conexion[]) => {
  for (const one of open) one.release();
};
/** Las que caben, sin quedarse ninguna. */
function count(conexiones: Conexiones) {
  const open = fill(conexiones);
  releaseAll(open);
  return open.length;
}
/** Todas fallan a la vez. */
function failAll(conexiones: Conexiones, isRefusal: boolean) {
  const open = fill(conexiones);
  for (const one of open) one.giveUp(isRefusal);
  releaseAll(open);
}

test("MP4Upload admite 8 en los dos Sitios, y los demás 4", () => {
  const conexionesDe = createConexionesPorServidor();
  const counts = ["MP4Upload", "Mp4upload", "Voe", "Tengu", "Streamwish"].map((name) =>
    count(conexionesDe(name)),
  );
  expect(counts).toEqual([8, 8, 4, 4, 4]);
});

test.each([
  ["un corte", false, recoverConexionMs],
  ["un rechazo", true, retryConexionMs],
])("tras %s vuelve a subir de una en una, mientras llegue el video", (_case, isRefusal, waitMs) => {
  const conexiones = createConexionesPorServidor()("MP4Upload");
  failAll(conexiones, isRefusal);
  expect(count(conexiones)).toBe(1);

  // Sin que llegue nada, el tiempo no basta.
  pass(waitMs - 1);
  expect(conexiones.arrived()).toBe(false);
  pass(1);
  expect(count(conexiones)).toBe(1);
  for (let expected = 2; expected <= 8; expected++) {
    expect(conexiones.arrived()).toBe(true);
    expect(conexiones.arrived()).toBe(false);
    expect(count(conexiones)).toBe(expected);
    pass(waitMs);
  }
  expect(conexiones.arrived()).toBe(false);
  expect(count(conexiones)).toBe(8);
});

test("lo que un Servidor rechazó se recuerda en el intento siguiente, y no afecta a los demás", () => {
  const conexionesDe = createConexionesPorServidor();
  failAll(conexionesDe("MP4Upload"), true);
  pass(10_000);
  expect(count(conexionesDe("mp4upload"))).toBe(1);
  expect(count(conexionesDe("Voe"))).toBe(4);
  // Lo que se le deja descansar cuenta.
  pass(3 * retryConexionMs);
  expect(count(conexionesDe("MP4Upload"))).toBe(4);
  pass(60 * retryConexionMs);
  expect(count(conexionesDe("MP4Upload"))).toBe(8);
});

test("un corte después de un rechazo no quita la cautela", () => {
  const conexiones = createConexionesPorServidor()("Voe");
  const [first, second, ...others] = fill(conexiones);
  first?.giveUp(true);
  second?.giveUp(false);
  releaseAll([first, second, ...others].filter((one) => one !== undefined));
  pass(recoverConexionMs);
  expect(conexiones.arrived()).toBe(false);
  expect(count(conexiones)).toBe(2);
});

test("si falla estando sola, no fue por ser muchas", () => {
  const conexiones = createConexionesPorServidor()("Voe");
  const one = conexiones.take();
  expect(one?.giveUp(true)).toBe(false);
  one?.release();
  expect(count(conexiones)).toBe(4);
});
