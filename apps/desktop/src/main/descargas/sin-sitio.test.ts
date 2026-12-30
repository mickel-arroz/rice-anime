import { type AnimeEnCola, animeav1, jkanime } from "@rice-anime/shared";
import { expect, test, vi } from "vitest";
import { SitioUnresponsiveError } from "./episodio-en-sitios.ts";
import {
  enCola,
  enlace,
  fakeApi,
  prepareDescargas,
  serveVideo,
  setUp,
} from "./testing-descargas.ts";

/*
 * Un Episodio de un Anime que ningún Sitio puede dar, porque los que lo tienen están caídos o apagados.
 */

prepareDescargas();

const [a, j] = [animeav1.id, jkanime.id] as const;
const enAnimeav1 = (slug: string, title: string, ...episodios: number[]): AnimeEnCola => ({
  ...enCola(slug, title, ...episodios),
  ...{ sitio: a, fichas: [{ sitio: a, slug }] },
});

/** Karin solo está en AnimeAV1, que está caído, y Bleach en jkanime. */
async function open(...cola: AnimeEnCola[]) {
  const api = fakeApi(...cola);
  const world = setUp({
    ...{ api, activos: [animeav1, jkanime] },
    enlaces: { Uno: enlace(await serveVideo()) },
  });
  const { tested } = world;
  const { page } = tested;
  tested.down.add(a);
  tested.page = async (episodio) =>
    tested.down.has(episodio.sitio) ? { status: "unresponsive" } : page(episodio);
  const sinSitio = () =>
    world.descargas.getState().sinSitio.map(({ title, number }) => `${title} ${number}`);
  return { ...world, api, sinSitio };
}

test("queda aparte sin gastar reintentos ni avisar, los demás siguen, y al volver el Sitio sigue solo", async () => {
  const cola = [enAnimeav1("karin", "Karin", 1, 2), enCola("bleach", "Bleach", 1)];
  const { api, sync, descargas, tested, sinSitio } = await open(...cola);
  await sync();
  await vi.waitFor(() => expect(api.reports).toHaveLength(1));

  expect(api.reports).toMatchObject([{ slug: "bleach", result: "completed" }]);
  expect(sinSitio()).toEqual(["Karin 1", "Karin 2"]);
  const { cola: queda, apartados, current } = descargas.getState();
  expect({ queda, apartados, current }).toEqual({ queda: [], apartados: [], current: null });
  // Una vez cada uno.
  expect(tested.pages).toEqual(["karin/1", "karin/2", "bleach/1"]);
  expect(tested.states.every(({ current }) => current?.stage.name !== "retrying")).toBe(true);
  expect(tested.notified.some((one) => one.includes("Karin"))).toBe(false);

  // Que caiga otro no los suelta.
  descargas.sitiosChanged([j]);
  await vi.waitFor(() => expect(sinSitio()).toHaveLength(2));
  descargas.sitiosChanged([]);
  expect(sinSitio()).toHaveLength(2);
  tested.down.clear();
  descargas.sitiosChanged([a, j]);
  await vi.waitFor(() => expect(api.reports).toHaveLength(3));
  expect(api.reports.slice(1)).toMatchObject([
    { slug: "karin", number: 1, result: "completed", attempts: 1 },
    { slug: "karin", number: 2, result: "completed", attempts: 1 },
  ]);
  expect(sinSitio()).toEqual([]);
});

test("si aparece en otro Sitio sigue desde ahí", async () => {
  const { api, sync, descargas, sinSitio } = await open(enAnimeav1("karin", "Karin", 1));
  await sync();
  await vi.waitFor(() => expect(sinSitio()).toEqual(["Karin 1"]));

  // Que se sepa algo de otro Anime no lo suelta.
  descargas.learn([{ title: "Bleach", fichas: [{ sitio: j, slug: "bleach" }] }]);
  expect(sinSitio()).toEqual(["Karin 1"]);
  descargas.learn([
    {
      title: "Karin",
      fichas: [
        { sitio: a, slug: "karin" },
        { sitio: j, slug: "karin-tv" },
      ],
    },
  ]);
  await vi.waitFor(() =>
    expect(api.reports).toMatchObject([{ sitio: j, slug: "karin-tv", result: "completed" }]),
  );
});

test("si se apagaron los suyos queda aparte, y al reactivarlos sigue", async () => {
  const { api, sync, descargas, tested, sinSitio } = await open(enAnimeav1("karin", "Karin", 1));
  tested.down.clear();
  tested.activos = [jkanime];
  await sync();
  await vi.waitFor(() => expect(sinSitio()).toEqual(["Karin 1"]));
  expect(tested.pages).toEqual([]);

  tested.activos = [animeav1, jkanime];
  descargas.retryApartados();
  await vi.waitFor(() =>
    expect(api.reports).toMatchObject([{ slug: "karin", result: "completed", attempts: 1 }]),
  );
});

test("con uno caído y otro que falla al buscarlo, porque también lo está, queda aparte", async () => {
  const { sync, tested, sinSitio } = await open(enAnimeav1("karin", "Karin", 1));
  tested.down.add(j);
  tested.findFicha = async () => {
    throw new SitioUnresponsiveError("El Sitio no responde");
  };
  await sync();
  await vi.waitFor(() => expect(sinSitio()).toEqual(["Karin 1"]));
  expect(tested.states.every(({ current }) => current?.stage.name !== "retrying")).toBe(true);
});

test.each([
  ["hay que elegir su Ficha en otro", "unclear", "choose"],
  ["a otro le falta la verificación", "verification", "verification"],
] as const)("si %s, espera al Usuario", async (_case, status, name) => {
  const { sync, descargas, tested, sinSitio } = await open(enAnimeav1("karin", "Karin", 1));
  tested.findFicha = async () => ({ status });
  tested.passVerification = () => new Promise(() => {});
  await sync();
  await vi.waitFor(() =>
    expect(descargas.getState().apartados).toMatchObject([{ cause: { name, sitio: j } }]),
  );
  expect(sinSitio()).toEqual([]);
});

test("sin internet espera toda la cola, y no se aparta nada", async () => {
  const { sync, descargas, tested, sinSitio } = await open(enAnimeav1("karin", "Karin", 1));
  tested.online = false;
  void sync();
  await vi.waitFor(() =>
    expect(descargas.getState().current?.stage).toMatchObject({
      name: "waiting",
      cause: { name: "no-internet" },
    }),
  );
  expect(sinSitio()).toEqual([]);
});

test("si solo falla la página del Episodio, y no el Sitio, se reintenta y falla como siempre", async () => {
  const { api, sync, tested, sinSitio } = await open(enAnimeav1("karin", "Karin", 1));
  tested.down.clear();
  tested.page = async () => ({ status: "unresponsive" });
  await sync();
  await vi.waitFor(() =>
    expect(api.reports).toMatchObject([{ result: "failed", reason: "sitio-unresponsive" }]),
  );
  expect(sinSitio()).toEqual([]);
});
