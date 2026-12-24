import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { DescargaStage } from "../../shared/descargas.ts";
import { createGestor } from "./gestor.ts";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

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
  });
  gestor.setQueue([{ slug: "karin", title: "Karin", startEpisodio: 1, number: 1, isAgain: false }]);
  return {
    gestor,
    onProgress,
    receive: (receivedBytes: number) =>
      onStage({
        name: "downloading",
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
          videoServer: null,
          alreadyOnDisk: true,
        };
      },
    onChange: () => {},
    onProgress: () => {},
    onFinished: () => {
      throw new Error("El sistema no deja notificar");
    },
    onWaiting: () => {},
  });
  const karin = { slug: "karin", title: "Karin", startEpisodio: 1, isAgain: false };
  gestor.setQueue([
    { ...karin, number: 1 },
    { ...karin, number: 2 },
  ]);
  await vi.waitFor(() => expect(started).toEqual([1, 2]));
});
