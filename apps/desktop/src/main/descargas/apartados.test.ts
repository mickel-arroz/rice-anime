import { expect, test, vi } from "vitest";
import { enJkanime } from "../testing.ts";
import { VerificationNeededError } from "./enlaces.ts";
import {
  downloading,
  enCola,
  enlace,
  fakeApi,
  files,
  finalFile,
  karin,
  MB,
  prepareDescargas,
  type SetUp,
  serveResumable,
  serveVideo,
  setUp,
} from "./testing-descargas.ts";

prepareDescargas();

/** Un Sitio que pide la verificación en la página de esos Episodios, hasta que se pasa. */
async function openProtected(numbers: number[], more: Partial<SetUp> = {}) {
  const { api = fakeApi(enCola("karin", "Karin", 1, 2, 3)) } = more;
  const setup = setUp({ enlaces: { Uno: enlace(await serveVideo()) }, ...more, api });
  const { tested, descargas } = setup;
  const { page } = tested;
  const passed = Promise.withResolvers<void>();
  let isPassed = false;
  tested.page = async (episodio) =>
    !isPassed && numbers.includes(episodio.number) ? { status: "verification" } : page(episodio);
  tested.passVerification = () => passed.promise;
  descargas.sessionChecked(downloading);
  return {
    ...setup,
    api,
    pass() {
      isPassed = true;
      passed.resolve();
    },
    /** Los que esperan al Usuario, cuando ya no baja nada. */
    apartados: () =>
      vi.waitFor(() => {
        const { current, apartados } = descargas.getState();
        expect(current).toBeNull();
        expect(apartados).not.toEqual([]);
        return apartados;
      }),
  };
}

test("el que espera la verificación no detiene a los demás, ni falla, ni gasta reintentos", async () => {
  const { api, descargas, pages, notified, apartados, pass } = await openProtected([1]);
  await vi.waitFor(() => expect(api.reports).toMatchObject([{ number: 2 }, { number: 3 }]));

  expect(await apartados()).toEqual([
    {
      ...enJkanime("karin"),
      ...{ title: "Karin", number: 1, startEpisodio: 1 },
      cause: { name: "verification", sitio: "jkanime" },
      // jkanime es el único que lo tiene.
      isMissing: true,
    },
  ]);
  // No está en cola, ni terminó.
  expect(descargas.getState().cola).toEqual([]);
  expect(descargas.getState().terminadas.map(({ number }) => number)).toEqual([3, 2]);
  expect(pages).toEqual(["karin/1", "karin/2", "karin/3"]);
  expect(notified).toEqual(["Karin, Episodio 2", "Karin, Episodio 3"]);

  pass();
  await vi.waitFor(() =>
    expect(api.reports.at(-1)).toMatchObject({ number: 1, result: "completed", attempts: 1 }),
  );
  expect(descargas.getState().apartados).toEqual([]);
});

test("al pasarla siguen todos, en el orden de la cola", async () => {
  const { api, pages, apartados, pass, descargas } = await openProtected([1, 2, 3]);
  expect((await apartados()).map(({ number }) => number)).toEqual([1, 2, 3]);
  // Uno anterior entra a la cola después: aunque se apartó el último, sigue el primero.
  api.cola = [enCola("karin", "Karin", 0, 1, 2, 3)];
  const before = pages.length;
  await descargas.reload();
  await vi.waitFor(() => expect(api.reports).toMatchObject([{ number: 0 }]));

  pass();
  await vi.waitFor(() => expect(api.reports).toHaveLength(4));
  expect(pages.slice(before)).toEqual(["karin/0", "karin/1", "karin/2", "karin/3"]);
});

test("una Sincronización los deja apartados, y sin volver a leer el Sitio", async () => {
  const { api, descargas, pages, apartados } = await openProtected([1, 2, 3]);
  await apartados();
  await descargas.reload();
  descargas.resume();
  expect((await apartados()).map(({ number }) => number)).toEqual([1, 2, 3]);
  expect(pages).toHaveLength(3);

  // El que ya no toca deja de esperar.
  api.cola = [enCola("karin", "Karin", 2)];
  await descargas.reload();
  expect((await apartados()).map(({ number }) => number)).toEqual([2]);
});

test("el que deja de tocar ya no espera la verificación", async () => {
  const { api, descargas, tested } = await openProtected([]);
  await vi.waitFor(() => expect(api.reports).toHaveLength(3));
  let waiting: AbortSignal | undefined;
  tested.page = async () => ({ status: "verification" });
  tested.passVerification = (_url, signal) => {
    waiting = signal;
    return new Promise(() => {});
  };
  api.cola = [enCola("karin", "Karin", 4)];
  await descargas.reload();
  await vi.waitFor(() => expect(waiting?.aborted).toBe(false));

  api.cola = [];
  await descargas.reload();
  expect(waiting?.aborted).toBe(true);
  expect(descargas.getState().apartados).toEqual([]);
});

test("conserva lo que tenía a medias, y los reintentos que ya gastó", async () => {
  const servidor = await serveResumable();
  servidor.cutAfter = 2 * MB;
  const api = karin();
  const { descargas, tested } = setUp({ api, enlaces: { Uno: enlace(servidor.url) } });
  const { page } = tested;
  const passed = Promise.withResolvers<void>();
  tested.passVerification = () => passed.promise;
  // La pide al volver a leer la página, tras cortarse.
  tested.page = async (episodio) =>
    tested.visited.filter((sitio) => sitio === "jkanime").length === 2
      ? { status: "verification" }
      : page(episodio);
  descargas.sessionChecked(downloading);
  await vi.waitFor(() => expect(descargas.getState().apartados).toHaveLength(1));
  expect(await files("Karin")).toEqual(["01.part"]);

  servidor.cutAfter = null;
  passed.resolve();
  await vi.waitFor(() => expect(api.reports).toMatchObject([{ attempts: 2 }]));
  expect(servidor.ranges).toEqual([undefined, `bytes=${MB}-`]);
  expect(await finalFile()).toEqual(servidor.bytes);
});

test("al pasarla no corta la que está bajando", async () => {
  const servidor = await serveResumable();
  servidor.cutAfter = 2 * MB;
  servidor.stalls = true;
  const { api, descargas, pass } = await openProtected([1], {
    api: fakeApi(enCola("karin", "Karin", 1, 2)),
    enlaces: { Uno: enlace(servidor.url) },
  });
  const isDownloading = () =>
    expect(descargas.getState().current).toMatchObject({
      number: 2,
      stage: { name: "downloading" },
    });
  await vi.waitFor(isDownloading);
  pass();
  await vi.waitFor(() => expect(descargas.getState().apartados).toEqual([]));
  isDownloading();
  expect(descargas.getState().cola).toMatchObject([{ episodios: [{ number: 1 }] }]);
  expect(api.reports).toEqual([]);
  await descargas.stop();
});

test("al cerrar y abrir la app siguen en la cola", async () => {
  const first = await openProtected([1, 2, 3]);
  await first.apartados();
  await first.descargas.stop();

  const second = await openProtected([], { api: first.api });
  await vi.waitFor(() => expect(second.api.reports).toHaveLength(3));
  expect(second.api.reports).toMatchObject([{ number: 1 }, { number: 2 }, { number: 3 }]);
});

test("también se aparta si la pide un reproductor del Sitio, que es de una página concreta", async () => {
  const playerUrl = "https://jkanime.net/jkplayer/um";
  const api = fakeApi(enCola("karin", "Karin", 1, 2));
  const enlaces = { Desu: enlace(await serveVideo()) };
  const { descargas, tested } = setUp({ api, enlaces, servidores: [{ name: "Desu", tab: "1" }] });
  const { resolve } = tested;
  const passed = Promise.withResolvers<void>();
  const asked: (string | null)[] = [];
  tested.passVerification = (url) => {
    asked.push(url);
    return passed.promise;
  };
  tested.resolve = async (servidor) => {
    if (tested.pages.length === 1) throw new VerificationNeededError(playerUrl);
    return resolve(servidor);
  };
  descargas.sessionChecked(downloading);
  await vi.waitFor(() => expect(api.reports).toMatchObject([{ number: 2 }]));
  expect(descargas.getState().apartados).toMatchObject([{ number: 1 }]);
  expect(asked).toEqual([playerUrl]);

  passed.resolve();
  await vi.waitFor(() => expect(api.reports).toHaveLength(2));
});
