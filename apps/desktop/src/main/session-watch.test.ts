import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createApiClient } from "./api-client.ts";
import { createSession } from "./session.ts";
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
    },
  };
  const { refresh } = watched;
  return { watched, ...watchSession({ refresh, needsRetry: () => !watched.connected }) };
}

test("con conexión comprueba la sesión cada 15 minutos", async () => {
  const { watched } = watch();

  await vi.advanceTimersByTimeAsync(45 * minute);

  expect(watched.checkedAt).toEqual([15, 30, 45]);
});

test("sin conexión prueba cada minuto, y al recuperarla vuelve al ritmo lento", async () => {
  const { watched } = watch();
  watched.connected = false;
  await vi.advanceTimersByTimeAsync(3 * minute);
  watched.connected = true;

  await vi.advanceTimersByTimeAsync(20 * minute);

  expect(watched.checkedAt).toEqual([1, 2, 3, 18]);
});

test("al enfocar la ventana comprueba enseguida, como mucho una vez por minuto", async () => {
  const { watched, windowFocused } = watch();
  windowFocused();
  await vi.advanceTimersByTimeAsync(2 * minute);

  for (let i = 0; i < 10; i++) windowFocused();
  await vi.advanceTimersByTimeAsync(minute / 2);
  windowFocused();
  await vi.advanceTimersByTimeAsync(minute / 2);
  windowFocused();
  await vi.advanceTimersByTimeAsync(15 * minute);

  expect(watched.checkedAt).toEqual([2, 3, 18]);
});

test("al salir deja de comprobar", async () => {
  const { watched, stop } = watch();
  await vi.advanceTimersByTimeAsync(15 * minute);

  stop();
  await vi.advanceTimersByTimeAsync(60 * minute);

  expect(watched.checkedAt).toEqual([15]);
});

test("si una comprobación falla, sigue vigilando", async () => {
  let checks = 0;
  const refresh = async () => {
    checks++;
    throw new Error("Fallo inesperado");
  };
  watchSession({ refresh, needsRetry: () => false });

  await vi.advanceTimersByTimeAsync(30 * minute);

  expect(checks).toBe(2);
});

test("si la app abre sin conexión, vuelve a probar cada minuto desde el principio", async () => {
  const start = Date.now();
  /** En segundos. */
  const triedAt: number[] = [];
  const session = createSession({
    file: {
      load: async () => JSON.stringify({ token: "t1", closed: [] }),
      save: async () => {},
      clear: async () => {},
    },
    api: createApiClient({
      baseUrl: "https://api.test",
      fetch: async () => {
        triedAt.push((Date.now() - start) / 1000);
        throw new TypeError("fetch failed");
      },
    }),
    openBrowser: async () => {},
    canReceiveLinks: true,
    dispositivo: { id: async () => "d1", discard: () => {}, name: "PC-DE-ANA", os: "Windows 11" },
    onChange: () => {},
  });
  watchSession(session);

  await session.getState();
  await vi.advanceTimersByTimeAsync(3 * minute + 2_000);

  // Cada vez, con su segundo intento.
  expect(triedAt).toEqual([0, 2, 60, 62, 120, 122, 180, 182]);
});
