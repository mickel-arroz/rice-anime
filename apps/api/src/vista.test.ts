import {
  type AnimeAtrasado,
  type AnimeEnCola,
  type AnimeNuevo,
  animeav1,
  type DescargaRegistrada,
  type FichaPorRevisar,
  type FichasDeAnime,
  type IndiceDeVistos,
  jkanime,
  type RevisionLock,
  type Sitio,
  type TandaDeVistos,
} from "@rice-anime/shared";
import { tercerSitio } from "@rice-anime/shared/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createTestApi } from "./testing.ts";
import { alta, open, ultimo } from "./testing-animes-nuevos.ts";
import { type Pc, upTo } from "./testing-fichas.ts";

vi.mock(import("@rice-anime/shared/sitios"), async (original) =>
  (await import("@rice-anime/shared/testing")).conTercerSitio(original),
);

/*
 * Lo que recibe una app según los Sitios que conoce, y los que se usan. Que la 1.2.0 reciba lo mismo que antes está en
 * `version-1.2.0-tercer-sitio.test.ts`.
 */

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-20T10:00Z") }));
afterEach(() => void vi.useRealTimers());

const losTres = [animeav1, tercerSitio, jkanime];
const deAntes = { "x-sitios-conocidos": "" };

/** Una API con esos Sitios activos, y lo que piden una app de ahora y una de antes del mismo Usuario. */
async function setUp(activos: readonly Sitio[] = losTres) {
  const api = await createTestApi({ activos });
  const pc = await open(api);
  const send = (method: string, path: string, body?: unknown) =>
    api.requestAs(pc.token, path, {
      method,
      headers: { "x-dispositivo-id": pc.id, ...deAntes },
      body: JSON.stringify(body),
    });
  const vieja = {
    send,
    read: async <T>(path: string) => {
      const response = await send("GET", path);
      expect(response.status, path).toBe(200);
      return (await response.json()) as T;
    },
  };
  return { api, pc, vieja };
}

const terminado = (pc: Pc, ficha: string, numbers: number[], title = "Karin") =>
  pc.send("PUT", `/fichas/${ficha}`, {
    ...{ title, imageUrl: null, description: null, tipo: "series", estado: "finished" },
    episodios: numbers.map((number) => ({ number })),
    listed: { count: numbers.length, last: numbers.at(-1) ?? null },
  });
const refs = (all: { sitio: string; slug: string }[]) =>
  all.map(({ sitio, slug }) => `${sitio}/${slug}`);

test("un Anime que solo está en un Sitio apagado sigue en su lista; en uno que la app no conoce, no se le manda", async () => {
  const { pc, vieja } = await setUp([animeav1, jkanime]);
  await terminado(pc, "animeflv/lain", [1], "Lain");
  await terminado(pc, "animeflv/karin", [1, 2]);
  await pc.send("PUT", "/vistos/animeflv/lain", { calificacion: 4 });
  await pc.follow("animeflv/karin");

  expect(await pc.seguimientos()).toMatchObject([
    { sitio: "animeflv", slug: "karin", recentEpisodios: [1, 2] },
  ]);
  expect((await pc.read<IndiceDeVistos>("/vistos")).vistos).toMatchObject([
    { fichas: [{ sitio: "animeflv", slug: "lain" }] },
  ]);
  const tanda = "/vistos/tanda?orden=marked&cuantos=20";
  expect(refs((await pc.read<TandaDeVistos>(tanda)).vistos)).toEqual(["animeflv/lain"]);
  expect((await pc.read<FichasDeAnime>("/fichas/animeflv/karin/anime")).episodios).toHaveLength(2);

  expect(await vieja.read("/seguimientos")).toEqual([]);
  expect((await vieja.read<IndiceDeVistos>("/vistos")).vistos).toEqual([]);
  expect((await vieja.read<TandaDeVistos>(tanda)).vistos).toEqual([]);
  expect(await vieja.read("/descargas")).toEqual([]);
  expect((await vieja.send("GET", "/fichas/animeflv/karin/anime")).status).toBe(404);
  expect((await vieja.send("GET", "/fichas/animeflv/karin")).status).toBe(404);
});

test("un Anime que también está en un Sitio apagado se ve y se descarga por los demás, sin olvidar hasta dónde llegaba", async () => {
  const { pc } = await setUp([animeav1, jkanime]);
  await pc.publish("animeflv/karin", upTo(4), "Karin FLV");
  await pc.publish("jkanime/karin", upTo(2));
  await pc.pair("animeflv/karin", "jkanime/karin");
  await pc.follow("animeflv/karin");

  expect(await pc.seguimientos()).toMatchObject([
    {
      ...{ sitio: "jkanime", title: "Karin", startEpisodio: 1, recentEpisodios: [1, 2, 3, 4] },
      ...{ fichas: [{ sitio: "jkanime", slug: "karin" }], lastEpisodio: { number: 4 } },
    },
  ]);
  expect(await pc.cola()).toEqual(["jkanime/karin 1, 2"]);
});

test("lo que se siguió desde un Sitio que la app no conoce le llega por los que conoce, y se descarga de ellos", async () => {
  const { pc, vieja } = await setUp();
  await pc.publish("animeflv/karin", upTo(4), "Karin FLV");
  await pc.publish("jkanime/karin", upTo(3));
  await pc.pair("animeflv/karin", "jkanime/karin");
  await pc.follow("animeflv/karin", 2);

  expect(await pc.cola()).toEqual(["animeflv/karin 2, 3, 4"]);
  const [enCola, ...otros] = await vieja.read<AnimeEnCola[]>("/descargas");
  expect(otros).toEqual([]);
  expect(enCola).toMatchObject({ sitio: "jkanime", fichas: [{ sitio: "jkanime" }] });
  expect(enCola?.episodios.map(({ number }) => number)).toEqual([2, 3]);
  // Y es esa Ficha la que tiene que buscar en AnimeAV1.
  expect(refs(await vieja.read("/emparejamientos/faltan/animeav1"))).toEqual(["jkanime/karin"]);
});

test("de lo que se descargó de un Sitio que no conoce, sabe en qué Dispositivos está, y no de dónde salió", async () => {
  const { pc, vieja } = await setUp();
  await pc.publish("animeav1/karin", upTo(2));
  await pc.publish("animeflv/karin", upTo(2));
  await pc.pair("animeav1/karin", "animeflv/karin");
  await pc.finish("animeav1/karin", 1, "failed");
  await pc.finish("animeflv/karin", 1, "completed");
  await pc.finish("animeflv/karin", 2, "completed");

  const path = "/descargas/animeav1/karin";
  expect(await pc.read<DescargaRegistrada[]>(path)).toHaveLength(2);
  expect(await vieja.read<DescargaRegistrada[]>(path)).toMatchObject([
    { sitio: "animeav1", number: 1, result: "failed" },
  ]);
  const [suyo] = await vieja.read<{ episodios: object[] }[]>(`${path}/dispositivos`);
  expect(suyo?.episodios).toMatchObject([
    { number: 1, result: "completed" },
    { number: 2, result: "completed" },
  ]);
});

test("si al corregir solo quedaría una Ficha de un Sitio que la app no conoce, no se cambia nada", async () => {
  const { pc, vieja } = await setUp();
  await pc.publish("animeav1/karin", [1]);
  await pc.publish("animeflv/karin", [1]);
  await pc.pair("animeav1/karin", "animeflv/karin");
  await pc.follow("animeav1/karin");

  const quitar = await vieja.send("PUT", "/fichas/animeflv/karin/anime/animeav1", { slug: null });
  expect(quitar.status).toBe(409);
  expect(await pc.seguimientos()).toMatchObject([
    { fichas: [{ sitio: "animeav1" }, { sitio: "animeflv" }] },
  ]);
});

test("la versión de los Vistos de una app no le vale a otra que conoce otros Sitios", async () => {
  const { api, pc, vieja } = await setUp();
  await terminado(pc, "animeflv/lain", [1], "Lain");
  await pc.send("PUT", "/vistos/animeflv/lain", { calificacion: 4 });
  const siCambio = async (version: number, headers = {}) =>
    (
      await api.requestAs(pc.token, "/vistos", {
        headers: { "if-none-match": `"${version}"`, ...headers },
      })
    ).status;

  const { version: deAhora } = await pc.read<IndiceDeVistos>("/vistos");
  const { version: laVieja } = await vieja.read<IndiceDeVistos>("/vistos");
  expect(Number.isSafeInteger(deAhora)).toBe(true);
  // La de una app de antes no cambia porque haya otro Sitio.
  expect(laVieja).toBe(1);
  expect(await siCambio(deAhora)).toBe(304);
  expect(await siCambio(laVieja, deAntes)).toBe(304);
  // Se actualizó: con los mismos cambios, ahora ve uno más.
  expect(await siCambio(laVieja)).toBe(200);
  expect(await siCambio(deAhora, deAntes)).toBe(200);
});

test("la versión de los Vistos cambia también si se apaga un Sitio", async () => {
  const versionCon = async (activos: readonly Sitio[]) => {
    const { pc } = await setUp(activos);
    return (await pc.read<IndiceDeVistos>("/vistos")).version;
  };
  const versiones = [
    await versionCon(losTres),
    await versionCon([animeav1, jkanime]),
    await versionCon([animeav1]),
    await versionCon([jkanime, animeav1, tercerSitio]),
  ];
  expect(new Set(versiones).size).toBe(versiones.length);
});

test("las tandas de Vistos salen completas, sin contar los de un Sitio que la app no conoce", async () => {
  const { pc, vieja } = await setUp();
  for (const ficha of ["jkanime/a", "animeflv/b", "animeflv/c", "jkanime/d"]) {
    await terminado(pc, ficha, [1], ficha);
    await pc.send("PUT", `/vistos/${ficha}`, { calificacion: 4 });
    vi.setSystemTime(Date.now() + 1000);
  }
  for (const orden of ["marked", "az"]) {
    const tanda = await vieja.read<TandaDeVistos>(`/vistos/tanda?orden=${orden}&cuantos=1`);
    expect(tanda, orden).toMatchObject({ vistos: [{ sitio: "jkanime" }], siguen: 1 });
  }
});

test("la Revisión de una app no recibe nada de un Sitio que no conoce", async () => {
  const { pc, vieja } = await setUp();
  const atrasada = {
    expected: { number: 3, at: "2026-12-15T10:00:00.000Z" },
    estado: "airing",
  };
  const publicar = (ficha: string, title: string) =>
    pc.send("PUT", `/fichas/${ficha}`, {
      ...{ title, imageUrl: null, description: null, tipo: null, ...atrasada },
      episodios: upTo(2).map((number) => ({ number })),
      listed: { count: 2, last: 2 },
    });
  await publicar("animeav1/karin", "Karin");
  await publicar("animeflv/karin", "Karin");
  await publicar("animeflv/trigun", "Trigun");
  await pc.pair("animeav1/karin", "animeflv/karin");
  await pc.follow("animeflv/karin");
  await pc.follow("animeflv/trigun");

  const lock = (await (await vieja.send("POST", "/revision/lock/manual")).json()) as RevisionLock;
  expect(lock.fichas).toMatchObject([{ sitio: "animeav1", slug: "karin", respaldos: [] }]);
  const [atrasado, ...otros] = await vieja.read<AnimeAtrasado[]>("/revision/atrasados");
  expect(otros).toEqual([]);
  expect(atrasado).toMatchObject({ sitio: "animeav1", respaldos: [], needsSearch: true });
  // Con dos Sitios, como siempre: solo hay otro donde buscarlo.
  expect(atrasado).not.toHaveProperty("porBuscar");
});

test("un Anime nuevo se enseña con lo de los Sitios que conoce la app, o no se enseña", async () => {
  const { pc, vieja } = await setUp();
  await pc.take();
  const deJkanime = { title: "Karin de jkanime", imageUrl: null };
  const animeflv = (slug: string) => alta(slug, { sitio: tercerSitio.id, imageUrl: null });
  const altas = [
    animeflv("karin"),
    alta("karin", { sitio: "jkanime", ...deJkanime }),
    animeflv("lain"),
  ];
  const ultimos = altas.map(({ sitio, slug, title }) => ultimo(slug, 1, { sitio, title }));
  expect(await pc.upload(altas, ultimos)).toBe(204);

  const nuevos = await pc.read<AnimeNuevo[]>("/animes-nuevos");
  expect(refs(nuevos).sort()).toEqual(["animeflv/karin", "animeflv/lain"]);
  const suyos = await vieja.read<AnimeNuevo[]>("/animes-nuevos");
  expect(suyos).toMatchObject([
    {
      ...{ sitio: "jkanime", title: "Karin de jkanime" },
      fichas: [{ sitio: "jkanime", slug: "karin" }],
    },
  ]);
  const porLeer = await vieja.read<FichaPorRevisar[]>("/revision/animes-nuevos");
  expect(refs(porLeer)).toEqual(["jkanime/karin"]);
});
