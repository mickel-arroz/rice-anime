import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { watchSession } from "./session-watch.ts";

const minute = 60_000;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** Vigila una sesión falsa y anota en qué minuto se comprobó cada vez. */
function watch() {
  const start = Date.now();
  const watched = {
    connected: true,
    checkedAt: [] as number[],
    refresh: async () => {
      watched.checkedAt.push((Date.now() - start) / minute);
      return watched.connected;
    },
  };
  return { watched, onFocus: watchSession(watched.refresh) };
}

test("con conexión comprueba la sesión cada 15 minutos", async () => {
  const { watched } = watch();

  await vi.advanceTimersByTimeAsync(45 * minute);

  expect(watched.checkedAt).toEqual([15, 30, 45]);
});

test("sin conexión prueba cada minuto, y al recuperarla vuelve al ritmo lento", async () => {
  const { watched } = watch();
  watched.connected = false;
  await vi.advanceTimersByTimeAsync(17 * minute);
  watched.connected = true;

  await vi.advanceTimersByTimeAsync(20 * minute);

  expect(watched.checkedAt).toEqual([15, 16, 17, 18, 33]);
});

test("al enfocar la ventana comprueba enseguida, como mucho una vez por minuto", async () => {
  const { watched, onFocus } = watch();
  onFocus();
  await vi.advanceTimersByTimeAsync(2 * minute);

  for (let i = 0; i < 10; i++) onFocus();
  await vi.advanceTimersByTimeAsync(minute / 2);
  onFocus();
  await vi.advanceTimersByTimeAsync(minute / 2);
  onFocus();
  await vi.advanceTimersByTimeAsync(15 * minute);

  expect(watched.checkedAt).toEqual([2, 3, 18]);
});

test("si una comprobación falla, sigue vigilando", async () => {
  let checks = 0;
  watchSession(async () => {
    checks++;
    throw new Error("Fallo inesperado");
  });

  await vi.advanceTimersByTimeAsync(16 * minute);

  expect(checks).toBe(2);
});
