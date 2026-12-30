import {
  type AnimeAtrasado,
  animeav1,
  type IndiceDeVistos,
  jkanime,
  type RevisionLock,
  type Sitio,
  type TandaDeVistos,
  type UltimoAgregado,
} from "@rice-anime/shared";
import { tercerSitio } from "@rice-anime/shared/testing";
import { expect, test, vi } from "vitest";
import { createTestApi } from "./testing.ts";
import {
  ago,
  alta,
  day,
  open,
  prepareClock,
  ultimo,
  waitToRevise,
} from "./testing-animes-nuevos.ts";
import { fichasSeguidas, type Pc, upTo } from "./testing-fichas.ts";

/*
 * La API sigue el orden de los Sitios activos, sean cuales sean y sean los que sean.
 */

vi.mock(import("@rice-anime/shared/sitios"), async (original) =>
  (await import("@rice-anime/shared/testing")).conTercerSitio(original),
);

prepareClock();

const alReves = [jkanime, animeav1];
const losTres = [animeav1, tercerSitio, jkanime];

const conOrden = async (activos: readonly Sitio[]) => open(await createTestApi({ activos }));

/** Lee una Ficha entera, con lo que se quiera cambiar. */
const leer = (pc: Pc, ficha: string, numbers: number[], changes: object = {}) =>
  pc.send("PUT", `/fichas/${ficha}`, {
    ...{ title: "Karin", imageUrl: null, description: null, tipo: null, estado: null },
    episodios: numbers.map((number) => ({ number })),
    listed: { count: numbers.length, last: numbers.at(-1) ?? null },
    ...changes,
  });

/** Karin, emparejada en los dos Sitios de hoy. Se diferencian en el título, el tipo y los Episodios. */
async function publicarEnLosDos(pc: Pc) {
  const datos = { estado: "finished" };
  await leer(pc, "animeav1/karin", upTo(3), { ...datos, title: "Karin", tipo: "series" });
  await leer(pc, "jkanime/karin-tv", upTo(2), { ...datos, title: "KARIN", tipo: "ona" });
  expect(await pc.pair("animeav1/karin", "jkanime/karin-tv")).toBe("paired");
}
const enJkanime = { sitio: "jkanime", slug: "karin-tv", title: "KARIN", tipo: "ona" };
const alRevesFichas = [
  { sitio: "jkanime", slug: "karin-tv" },
  { sitio: "animeav1", slug: "karin" },
];

test("con el orden invertido, lo que se sigue se muestra y se descarga primero de jkanime", async () => {
  const pc = await conOrden(alReves);
  await publicarEnLosDos(pc);
  await pc.follow("animeav1/karin");

  expect(await pc.seguimientos()).toMatchObject([{ ...enJkanime, fichas: alRevesFichas }]);
  // Cada Episodio, una vez: el 3 solo está en el otro.
  expect(await pc.cola()).toEqual(["jkanime/karin-tv 1, 2", "animeav1/karin 3"]);
  const { fichas } = (await (await pc.send("POST", "/revision/lock")).json()) as RevisionLock;
  expect(fichas).toMatchObject([
    { sitio: "jkanime", slug: "karin-tv", respaldos: [{ sitio: "animeav1", slug: "karin" }] },
  ]);
});

test("con el orden invertido, un Visto se muestra con los datos de jkanime", async () => {
  const pc = await conOrden(alReves);
  await publicarEnLosDos(pc);
  await pc.send("PUT", "/vistos/animeav1/karin", { calificacion: 4 });

  const { vistos: indice } = await pc.read<IndiceDeVistos>("/vistos");
  expect(indice).toMatchObject([{ fichas: alRevesFichas }]);
  const { vistos } = await pc.read<TandaDeVistos>("/vistos/tanda?orden=az&tipos=ona&cuantos=20");
  expect(vistos).toMatchObject([enJkanime]);
});

test("un Sitio que se conoce y no está activo va detrás de los activos", async () => {
  const pc = await conOrden([jkanime]);
  await publicarEnLosDos(pc);
  await pc.follow("animeav1/karin");

  expect(await pc.seguimientos()).toMatchObject([enJkanime]);
  expect((await fichasSeguidas(pc))[0]?.[0]).toBe("jkanime/karin-tv");
  expect((await pc.cola())[0]).toBe("jkanime/karin-tv 1, 2");
});

test("de lo que se sigue, la Revisión recibe las demás Fichas en el orden de los Sitios", async () => {
  const pc = await conOrden([tercerSitio, jkanime, animeav1]);
  for (const sitio of ["animeav1", "animeflv", "jkanime"]) await pc.publish(`${sitio}/karin`, [1]);
  await pc.pair("animeflv/karin", "animeav1/karin");
  await pc.pair("animeflv/karin", "jkanime/karin");
  await pc.follow("animeflv/karin");

  const { fichas } = (await (await pc.send("POST", "/revision/lock")).json()) as RevisionLock;
  expect(
    fichas?.map(({ sitio, respaldos }) => [sitio, ...respaldos.map((one) => one.sitio)]),
  ).toEqual([["animeflv", "jkanime", "animeav1"]]);
});

const enSitio = (sitio: string) => [ultimo("karin", 1, { sitio })];

test.each([
  ["con el orden invertido, la de jkanime a la de AnimeAV1", alReves, "animeav1", "jkanime", 204],
  ["y no al revés", alReves, "jkanime", "animeav1", 409],
  ["con tres, la del segundo a la del tercero", losTres, "jkanime", "animeflv", 204],
  ["la del primero a la del segundo", losTres, "animeflv", "animeav1", 204],
  ["y no la del tercero a la del segundo", losTres, "animeflv", "jkanime", 409],
  ["ni la de un Sitio a la suya", losTres, "animeflv", "animeflv", 409],
  ["la de un activo a la de uno que ya no lo está", [jkanime], "animeav1", "jkanime", 204],
])(
  "sin el candado, la lista de Últimos agregados de más prioridad reemplaza a la otra: %s",
  async (_case, activos, guardada, nueva, status) => {
    const pc = await conOrden(activos);
    await pc.take();
    expect(await pc.upload([], enSitio(guardada))).toBe(204);
    await pc.end();

    expect((await pc.send("PUT", "/ultimos-agregados", enSitio(nueva))).status).toBe(status);

    const [ultimoAgregado] = await pc.read<UltimoAgregado[]>("/ultimos-agregados");
    expect(ultimoAgregado?.sitio).toBe(status === 204 ? nueva : guardada);
  },
);

/** Lo que se esperaba hace 3 días, y no salió. */
const loEsperado = (number: number) => ({ expected: { number, at: ago(3 * day) } });
async function atrasados(pc: Pc) {
  await pc.send("POST", "/revision/lock/manual");
  const found = await pc.read<AnimeAtrasado[]>("/revision/atrasados");
  await pc.send("POST", "/revision/end", { result: "cancelled" });
  return found.map(({ respaldos, ...anime }) => ({
    ...{ sitio: anime.sitio, needsSearch: anime.needsSearch, porBuscar: anime.porBuscar },
    respaldos: respaldos.map(({ sitio }) => sitio),
  }));
}
const atrasoDe = async (pc: Pc, ficha: string) =>
  ((await pc.read<{ atraso?: { number: number } }>(`/fichas/${ficha}/anime`)).atraso ?? null)
    ?.number;

test("con el orden invertido, va atrasado lo que jkanime debería tener, y se busca en AnimeAV1", async () => {
  const pc = await conOrden(alReves);
  await leer(pc, "jkanime/karin", upTo(8), loEsperado(9));
  await leer(pc, "animeav1/bleach", upTo(8), { title: "Bleach", ...loEsperado(9) });
  await pc.follow("jkanime/karin");
  await pc.follow("animeav1/bleach");

  // Bleach solo está en el último: no hay otro en el que buscarlo.
  expect(await atrasados(pc)).toEqual([{ sitio: "jkanime", needsSearch: true, respaldos: [] }]);
  expect(await atrasoDe(pc, "jkanime/karin")).toBe(9);
  expect(await atrasoDe(pc, "animeav1/bleach")).toBeUndefined();
});

test("de un Anime atrasado dice en qué Sitios siguientes está y en cuáles toca buscarlo, por orden", async () => {
  const pc = await conOrden(losTres);
  await leer(pc, "animeav1/karin", upTo(8), loEsperado(9));
  await pc.follow("animeav1/karin");
  const atrasado = { sitio: "animeav1", needsSearch: true };
  expect(await atrasados(pc)).toEqual([
    { ...atrasado, porBuscar: ["animeflv", "jkanime"], respaldos: [] },
  ]);

  await pc.publish("jkanime/karin", upTo(8));
  await pc.pair("animeav1/karin", "jkanime/karin");
  expect(await atrasados(pc)).toEqual([
    { ...atrasado, porBuscar: ["animeflv"], respaldos: ["jkanime"] },
  ]);

  await pc.send("PUT", "/emparejamientos/animeav1/karin/animeflv", { found: "none" });
  expect(await atrasados(pc)).toEqual([
    { ...atrasado, needsSearch: false, porBuscar: [], respaldos: ["jkanime"] },
  ]);
});

test("de un Anime atrasado dice qué Episodios le faltan, si hay varios Sitios donde mirar", async () => {
  /** Lo que le falta al Anime, que tiene un hueco si se dice. */
  const faltan = async (activos: typeof losTres, numbers: number[], esperado: number, days = 3) => {
    const pc = await conOrden(activos);
    const expected = { number: esperado, at: ago(days * day) };
    await leer(pc, "animeav1/karin", numbers, { expected });
    await pc.follow("animeav1/karin");
    vi.setSystemTime(Date.now() + 3 * day);
    await pc.send("POST", "/revision/lock/manual");
    const [anime] = await pc.read<AnimeAtrasado[]>("/revision/atrasados");
    return anime?.faltan;
  };
  expect(await faltan(losTres, upTo(8), 9)).toEqual({ esperado: 9, saltado: null });
  expect(await faltan(losTres, [1, 2, 4], 5, -30)).toEqual({ esperado: null, saltado: 3 });
  expect(await faltan([animeav1, jkanime], upTo(8), 9)).toBeUndefined();
});

test("también va atrasado uno que solo está en el segundo Sitio, y se busca en el tercero", async () => {
  const pc = await conOrden(losTres);
  await leer(pc, "animeflv/karin", upTo(8), loEsperado(9));
  await pc.follow("animeflv/karin");

  expect(await atrasados(pc)).toEqual([{ sitio: "animeflv", needsSearch: true, respaldos: [] }]);
  expect(await atrasoDe(pc, "animeflv/karin")).toBe(9);
});

test("con un solo Sitio, el Detalle también dice lo que falta", async () => {
  const pc = await conOrden([animeav1]);
  await leer(pc, "animeav1/karin", upTo(8), loEsperado(9));
  await pc.follow("animeav1/karin");

  expect(await atrasoDe(pc, "animeav1/karin")).toBe(9);
  expect(await atrasados(pc)).toEqual([{ sitio: "animeav1", needsSearch: false, respaldos: [] }]);
});

test("solo está en un Sitio si ya se buscó en todos los demás, y no estaba", async () => {
  const pc = await conOrden(losTres);
  await pc.publish("animeflv/karin", [1]);
  await pc.follow("animeflv/karin");
  const isSolo = async () => (await pc.seguimientos())[0]?.isSoloEnRespaldo;

  await pc.search("animeflv/karin", "none");
  expect(await isSolo()).toBe(false);
  await pc.send("PUT", "/emparejamientos/animeflv/karin/jkanime", { found: "none" });
  expect(await isSolo()).toBe(true);
});

test("con el orden invertido, solo está en AnimeAV1 lo que no está en jkanime", async () => {
  const pc = await conOrden(alReves);
  await pc.publish("animeav1/karin", [1]);
  await pc.follow("animeav1/karin");

  await pc.send("PUT", "/emparejamientos/animeav1/karin/jkanime", { found: "none" });

  expect(await pc.seguimientos()).toMatchObject([{ sitio: "animeav1", isSoloEnRespaldo: true }]);
});

/** Una Revisión que solo trae Animes nuevos, y ya se les conoce su Episodio 1. */
async function estrenar(
  pc: Awaited<ReturnType<typeof conOrden>>,
  ...nuevos: { sitio: string; slug: string; title: string }[]
) {
  await pc.take();
  const altas = nuevos.map(({ sitio, slug, title }) => ({
    ...alta(slug, { title, addedAt: ago(0) }),
    ...{ sitio, imageUrl: null },
  }));
  expect(await pc.upload(altas)).toBe(204);
  for (const { sitio, slug, title } of nuevos) await pc.publish(`${sitio}/${slug}`, [1], title);
  await pc.end();
  waitToRevise();
}
const fichasNuevas = async (pc: Awaited<ReturnType<typeof conOrden>>) =>
  (await pc.nuevos())
    .map(({ fichas }) => fichas.map(({ sitio, slug }) => `${sitio}/${slug}`).join(" + "))
    .sort();

test("con el orden invertido, un Anime nuevo que está en los dos se muestra con los datos de jkanime", async () => {
  const pc = await conOrden(alReves);
  await estrenar(
    pc,
    { sitio: "animeav1", slug: "karin", title: "Karin" },
    { sitio: "jkanime", slug: "karin", title: "KARIN" },
  );

  expect(await pc.nuevos()).toMatchObject([{ sitio: "jkanime", title: "KARIN" }]);
  expect(await fichasNuevas(pc)).toEqual(["jkanime/karin + animeav1/karin"]);
});

test("un Anime nuevo que está en tres Sitios sale una vez, sin emparejar", async () => {
  const pc = await conOrden(losTres);
  await estrenar(
    pc,
    // El segundo se parece a cada uno de los otros, que entre ellos no se parecen.
    { sitio: "animeav1", slug: "karin", title: "Chibi Vampire" },
    { sitio: "animeflv", slug: "karin", title: "Karin" },
    { sitio: "jkanime", slug: "karin-tv", title: "Karin" },
  );

  expect(await fichasNuevas(pc)).toEqual(["animeav1/karin + animeflv/karin + jkanime/karin-tv"]);
  // Seguir cualquiera lo quita entero.
  await pc.follow("jkanime/karin-tv");
  expect(await fichasNuevas(pc)).toEqual([]);
});

test("un Anime nuevo con dos Fichas emparejadas se junta con la tercera", async () => {
  const pc = await conOrden(losTres);
  await estrenar(
    pc,
    { sitio: "animeav1", slug: "karin", title: "Karin" },
    { sitio: "animeflv", slug: "karin", title: "Karin" },
    { sitio: "jkanime", slug: "karin", title: "Karin" },
  );
  expect(await pc.pair("animeav1/karin", "jkanime/karin")).toBe("paired");

  expect(await fichasNuevas(pc)).toEqual(["animeav1/karin + animeflv/karin + jkanime/karin"]);
});

test("al juntar Animes nuevos nunca quedan dos Fichas del mismo Sitio, ni una en dos Animes", async () => {
  const pc = await conOrden(losTres);
  await estrenar(
    pc,
    { sitio: "animeav1", slug: "karin", title: "Chibi Vampire" },
    { sitio: "animeflv", slug: "karin", title: "Karin" },
    { sitio: "jkanime", slug: "karin-tv", title: "Karin" },
    { sitio: "animeav1", slug: "karin-tv", title: "Karin TV" },
  );

  expect(await fichasNuevas(pc)).toEqual([
    "animeav1/karin + animeflv/karin",
    "animeav1/karin-tv + jkanime/karin-tv",
  ]);
});

test("lo que un Usuario separó a mano no se junta por medio de un tercer Sitio", async () => {
  const pc = await conOrden(losTres);
  await estrenar(
    pc,
    { sitio: "animeav1", slug: "karin", title: "Karin" },
    { sitio: "animeflv", slug: "karin", title: "Karin" },
    { sitio: "jkanime", slug: "karin", title: "Karin" },
  );
  expect(await pc.choose("animeav1/karin", "jkanime")).toBe(200);

  expect(await fichasNuevas(pc)).toEqual(["animeav1/karin + animeflv/karin", "jkanime/karin"]);
});

test("para saber lo que dice la card de un Anime nuevo se leen los Sitios libres, y no los que piden verificación", async () => {
  const pc = await conOrden(losTres);
  await pc.take();
  const conCard = { imageUrl: null, tipo: "series" as const };
  const nuevos = ["animeav1", "animeflv", "jkanime"].map((sitio) => ({
    ...alta(sitio, conCard),
    sitio,
  }));
  for (const { sitio, slug } of nuevos)
    await leer(pc, `${sitio}/${slug}`, [1], {
      listed: undefined,
      imageUrl: `https://cdn.${{ animeav1: "animeav1.com", animeflv: "animeflv.test", jkanime: "jkdesa.com" }[sitio]}/a.jpg`,
    });
  expect(await pc.upload(nuevos)).toBe(204);

  expect((await pc.porLeer()).sort()).toEqual(["animeav1", "animeflv"]);
});
