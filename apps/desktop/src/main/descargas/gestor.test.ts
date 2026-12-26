import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { DescargaStage } from "../../shared/descargas.ts";
import { enJkanime } from "../testing.ts";
import { createGestor } from "./gestor.ts";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** Lo que estos tests no usan. */
const unused = {
  findFicha: async () => ({ status: "missing" }) as const,
  onApart: () => {},
};
const origen = { sitio: "jkanime", videoServer: "VOE" } as const;

/** Una Descarga que no termina, y de la que el test cuenta cómo va. */
function startDescarga() {
  let onStage: (stage: DescargaStage) => void = () => {};
  const onProgress = vi.fn();
  const gestor = createGestor({
    descargar: () => (options) => {
      onStage = options.onStage;
      return new Promise(() => {});
    },
    onChange: () => {},
    onProgress,
    onFinished: () => {},
    onWaiting: () => {},
    ...unused,
  });
  gestor.setQueue([
    {
      ...enJkanime("karin"),
      title: "Karin",
      startEpisodio: 1,
      number: 1,
      isAgain: false,
    },
  ]);
  return {
    gestor,
    onProgress,
    receive: (receivedBytes: number) =>
      onStage({
        name: "downloading",
        origen,
        receivedBytes,
        totalBytes: 5000,
        bytesPerSecond: null,
        resumed: null,
      }),
  };
}

test("si el video se detiene a la mitad, se dice todo lo que llegó", () => {
  const { gestor, onProgress, receive } = startDescarga();
  receive(1000);
  vi.advanceTimersByTime(50);
  receive(1500);
  receive(2000);
  expect(gestor.getCurrent()?.stage).toMatchObject({ receivedBytes: 1000 });

  vi.advanceTimersByTime(450);
  expect(gestor.getCurrent()?.stage).toMatchObject({ receivedBytes: 2000, bytesPerSecond: 2000 });
  expect(onProgress).toHaveBeenCalledTimes(2);
});

test("el avance se sigue contando aunque se atrase el reloj de la computadora", () => {
  const { gestor, receive } = startDescarga();
  receive(1000);
  vi.setSystemTime(Date.now() - 60 * 60_000);
  vi.advanceTimersByTime(500);
  receive(2000);

  expect(gestor.getCurrent()?.stage).toMatchObject({ receivedBytes: 2000, bytesPerSecond: 2000 });
});

test("si no se puede contar cómo terminó una, las demás siguen bajando", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const started: number[] = [];
  const gestor = createGestor({
    descargar:
      ({ number }) =>
      async () => {
        started.push(number);
        return {
          status: "completed",
          path: "01.mp4",
          sizeBytes: 1,
          desde: null,
        };
      },
    onChange: () => {},
    onProgress: () => {},
    onFinished: () => {
      throw new Error("El sistema no deja notificar");
    },
    onWaiting: () => {},
    ...unused,
  });
  const karin = {
    ...enJkanime("karin"),
    title: "Karin",
    startEpisodio: 1,
    isAgain: false,
  };
  gestor.setQueue([
    { ...karin, number: 1 },
    { ...karin, number: 2 },
  ]);
  await vi.waitFor(() => expect(started).toEqual([1, 2]));
});

test("una Descarga que se pausa sin internet lo dice, y sigue al comprobarlo de nuevo sin gastar intentos", async () => {
  let isOnline = false;
  const attempts: boolean[] = [];
  const onWaiting = vi.fn();
  const gestor = createGestor({
    descargar:
      () =>
      async ({ signal, onStage, untilFixed }) => {
        const cause = { name: "no-internet" } as const;
        const recheck = async () => (isOnline ? null : cause);
        await untilFixed({ status: "waiting", cause, saved: null, recheck }, signal);
        attempts.push(signal.aborted);
        const progress = { receivedBytes: 5, totalBytes: null, bytesPerSecond: null };
        if (!signal.aborted) onStage({ name: "downloading", origen, ...progress, resumed: null });
        return new Promise(() => {});
      },
    onChange: () => {},
    onProgress: () => {},
    onFinished: () => {},
    onWaiting,
    ...unused,
  });
  const karin = {
    ...enJkanime("karin"),
    title: "Karin",
    startEpisodio: 1,
    number: 1,
    isAgain: false,
  };
  gestor.setQueue([karin]);
  expect(gestor.getCurrent()?.stage).toMatchObject({ cause: { name: "no-internet" } });
  await vi.advanceTimersByTimeAsync(30_000);
  expect(gestor.getCurrent()?.stage).toMatchObject({ name: "waiting" });

  isOnline = true;
  gestor.resume();
  await vi.advanceTimersByTimeAsync(0);
  expect(gestor.getCurrent()?.stage).toMatchObject({ name: "downloading", receivedBytes: 5 });
  expect(attempts).toEqual([false]);
  expect(onWaiting).not.toHaveBeenCalled();
});
