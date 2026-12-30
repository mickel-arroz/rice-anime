import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import type { DescargasState } from "../../shared/descargas.ts";
import { enJkanime } from "../testing.ts";
import {
  downloading,
  enCola,
  enlace,
  fakeApi,
  files,
  folder,
  MB,
  prepareDescargas,
  type SetUp,
  serveResumable,
  serveVideo,
  setUp,
} from "./testing-descargas.ts";

prepareDescargas();

const karin = (number: number) => ({ ...enJkanime("karin"), number });
const numbersOf = ({ cola }: DescargasState) =>
  (cola ?? []).flatMap(({ episodios }) => episodios.map(({ number }) => number));
const pausadosOf = ({ pausados }: DescargasState) => pausados.map(({ number }) => number);

/** Tres Episodios en la cola, y el primero a la mitad: su Servidor deja de enviar. */
async function aMedias(more: Partial<SetUp> = {}) {
  const api = fakeApi(enCola("karin", "Karin", 1, 2, 3));
  const servidor = await serveResumable();
  Object.assign(servidor, { cutAfter: 2 * MB, stalls: true });
  const todo = { api, enlaces: { Uno: enlace(servidor.url) }, ...more };
  const opened = setUp(todo);
  const { descargas } = opened;
  descargas.sessionChecked(downloading);
  /** Espera a que ese Episodio baje, y a que ya haya llegado algo de él. */
  const isBajando = (number: number) =>
    vi.waitFor(() =>
      expect(descargas.getState().current).toMatchObject({
        number,
        stage: { name: "downloading", receivedBytes: 2 * MB },
      }),
    );
  await isBajando(1);
  /** Desde ahora, el Servidor envía todo lo que se le pide. */
  const release = () => Object.assign(servidor, { cutAfter: null });
  const done = () => vi.waitFor(() => expect(api.reports).toHaveLength(3), 5000);
  const order = () => api.reports.map(({ number }) => number);
  return { ...opened, todo, api, servidor, isBajando, release, done, order };
}

test("pausar la que está en curso deja seguir a la siguiente, y al reanudarla sigue donde iba", async () => {
  const { descargas, servidor, isBajando, release, done, order, api, notified } = await aMedias();
  descargas.setPausa(karin(1), true);
  expect(descargas.getState()).toMatchObject({ current: null, isTodoEnPausa: false });
  expect(pausadosOf(descargas.getState())).toEqual([1]);

  await isBajando(2);
  // Conserva su lugar.
  expect(numbersOf(descargas.getState())).toEqual([1, 3]);
  release();
  descargas.setPausa(karin(2), true);
  await vi.waitFor(() => expect(order()).toEqual([3]));
  expect(await files("Karin")).toEqual(["01.part", "02.part", "03.mp4"]);
  expect(descargas.getState().terminadas).toMatchObject([{ number: 3 }]);

  servidor.ranges.length = 0;
  descargas.setPausa(karin(1), false);
  descargas.setPausa(karin(2), false);
  await done();
  // Sin empezar de cero, y sin contar como otro intento.
  expect(servidor.ranges).toEqual([`bytes=${2 * MB - MB}-`, `bytes=${2 * MB - MB}-`]);
  expect(order()).toEqual([3, 1, 2]);
  expect(api.reports.map(({ result, attempts }) => [result, attempts])).toEqual(
    Array(3).fill(["completed", 1]),
  );
  expect(await readFile(join(folder, "Karin", "01.mp4"))).toEqual(servidor.bytes);
  expect(notified).toHaveLength(3);
  expect(pausadosOf(descargas.getState())).toEqual([]);
});

test("con todo en pausa no baja nada, tampoco lo que llega después, y dura al volver a abrir la app", async () => {
  const { descargas, todo, api, release, done, order } = await aMedias();
  descargas.setPausaDeTodo(true);
  expect(descargas.getState()).toMatchObject({ current: null, isTodoEnPausa: true });
  api.cola = [...api.cola, enCola("bleach", "Bleach", 7)];
  await descargas.reload();
  expect(pausadosOf(descargas.getState())).toEqual([1, 2, 3, 7]);
  // Nada de esto lo sabe la API.
  expect(api.reports).toEqual([]);
  expect(api.solicitudes).toEqual([]);
  await descargas.stop();
  descargas.dispose();

  api.cola = api.cola.slice(0, 1);
  release();
  const reopened = setUp(todo);
  await reopened.sync();
  expect(reopened.descargas.getState()).toMatchObject({ isTodoEnPausa: true, terminadas: [] });
  expect(reopened.pages).toEqual([]);

  reopened.descargas.setPausaDeTodo(false);
  await done();
  expect(order()).toEqual([1, 2, 3]);
  expect(reopened.descargas.getState()).toMatchObject({ isTodoEnPausa: false, pausados: [] });
});

test("Reanudar todo reanuda también los que se pausaron de uno en uno", async () => {
  const { descargas, release, done, order } = await aMedias();
  descargas.setPausa(karin(2), true);
  descargas.setPausaDeTodo(true);
  release();
  descargas.setPausaDeTodo(false);
  await done();
  expect(order()).toEqual([1, 2, 3]);
});

test("Descargar ahora se adelanta a la que está en curso, que sigue después donde iba, y las demás en su orden", async () => {
  const { descargas, servidor, release, done, order, isBajando, states } = await aMedias();
  servidor.ranges.length = 0;
  descargas.downloadNow(karin(3));
  await isBajando(3);
  expect(numbersOf(descargas.getState())).toEqual([1, 2]);
  expect(pausadosOf(descargas.getState())).toEqual([]);

  // Otro más: el que se había adelantado va justo después.
  descargas.downloadNow(karin(2));
  await isBajando(2);
  expect(numbersOf(descargas.getState())).toEqual([3, 1]);
  release();
  descargas.setPausa(karin(2), true);
  descargas.setPausa(karin(2), false);
  await done();
  expect(order()).toEqual([3, 1, 2]);
  expect(servidor.ranges).toEqual([undefined, undefined, ...Array(3).fill(`bytes=${MB}-`)]);
  const stages = states.flatMap(({ current }) => (current ? [current.stage.name] : []));
  expect(stages).not.toContain("retrying");
});

test("con todo en pausa, Descargar ahora baja solo ese, también al volver a abrir la app", async () => {
  const { descargas, todo, api, release, isBajando } = await aMedias();
  descargas.setPausaDeTodo(true);
  descargas.downloadNow(karin(2));
  await isBajando(2);
  expect(descargas.getState().isTodoEnPausa).toBe(true);
  expect(pausadosOf(descargas.getState())).toEqual([1, 3]);
  await descargas.stop();
  descargas.dispose();

  release();
  const reopened = setUp(todo);
  await reopened.sync();
  await vi.waitFor(() => expect(api.reports).toMatchObject([{ number: 2 }]));
  expect(pausadosOf(reopened.descargas.getState())).toEqual([1, 3]);
  expect(reopened.descargas.getState().current).toBeNull();
});

test("Descargar ahora no espera los 30 minutos de uno que acaba de salir", async () => {
  const cola = enCola("karin", "Karin", 1);
  const readyAt = new Date(Date.now() + 20 * 60_000).toISOString();
  const api = fakeApi({ ...cola, episodios: cola.episodios.map((one) => ({ ...one, readyAt })) });
  const { descargas, sync } = setUp({ api, enlaces: { Uno: enlace(await serveVideo()) } });
  await sync();
  expect(api.reports).toEqual([]);
  descargas.downloadNow(karin(1));
  await vi.waitFor(() => expect(api.reports).toMatchObject([{ result: "completed" }]));
});

test("pausar mientras espera un reintento no gasta ninguno", async () => {
  const api = fakeApi(enCola("karin", "Karin", 1));
  let isDown = true;
  const good = await serveResumable();
  const { descargas, tested } = setUp({
    api,
    enlaces: { Uno: enlace(good.url) },
    retryMs: [60_000],
  });
  tested.page = async () => {
    if (isDown) throw new Error("Se cortó");
    return {
      status: "read",
      value: [{ name: "Uno", sizeBytes: null, tab: null, playerUrl: "https://uno.example/" }],
    };
  };
  descargas.sessionChecked(downloading);
  const retrying = () =>
    vi.waitFor(() =>
      expect(descargas.getState().current?.stage).toMatchObject({ name: "retrying", retry: 1 }),
    );
  await retrying();
  descargas.setPausa(karin(1), true);
  await vi.waitFor(() => expect(tested.endedAttempts).toBe(1));
  expect(descargas.getState()).toMatchObject({ current: null, terminadas: [] });

  isDown = false;
  descargas.setPausa(karin(1), false);
  await vi.waitFor(() => expect(api.reports).toMatchObject([{ result: "completed", attempts: 2 }]));
});

test("uno que salió de la Cola en pausa, y vuelve, baja como los demás", async () => {
  const { descargas, api, release, order } = await aMedias();
  descargas.setPausa(karin(1), true);
  api.cola = [];
  await descargas.reload();
  release();
  api.cola = [enCola("karin", "Karin", 1)];
  await descargas.reload();
  await vi.waitFor(() => expect(order()).toEqual([1]));
});
