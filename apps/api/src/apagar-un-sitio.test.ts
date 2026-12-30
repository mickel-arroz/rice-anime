import {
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
  type UltimoAgregado,
} from "@rice-anime/shared";
import { tercerSitio } from "@rice-anime/shared/testing";
import { expect, test, vi } from "vitest";
import { createTestApi } from "./testing.ts";
import { ago, alta, open, prepareClock, ultimo, waitToRevise } from "./testing-animes-nuevos.ts";
import { fichasSeguidas, upTo } from "./testing-fichas.ts";

/*
 * Apagar un Sitio es desplegar la API sin él: desaparece de lo que se enseña y no cambia ninguna fila. Al volver a
 * activarlo, todo está como antes.
 */

vi.mock(import("@rice-anime/shared/sitios"), async (original) =>
  (await import("@rice-anime/shared/testing")).conTercerSitio(original),
);

prepareClock();

const todos: readonly Sitio[] = [animeav1, tercerSitio, jkanime];
const sin = (...apagados: Sitio[]) => todos.filter((sitio) => !apagados.includes(sitio));
const refs = (all: { sitio: string; slug: string }[]) =>
  all.map(({ sitio, slug }) => `${sitio}/${slug}`);

type Pc = Awaited<ReturnType<typeof open>>;

/** Guarda una Ficha terminada, con los datos de su Sitio. */
const terminada = (pc: Pc, ficha: string, numbers: number[], title: string) =>
  pc.send("PUT", `/fichas/${ficha}`, {
    ...{ title, imageUrl: null, description: null, tipo: "series", estado: "finished" },
    episodios: numbers.map((number) => ({ number })),
    listed: { count: numbers.length, last: numbers.at(-1) ?? null },
  });

/** Karin y Lain están en los tres. Karin se sigue y Lain está Visto, los dos desde AnimeAV1. */
async function setUp() {
  const api = await createTestApi({ activos: todos });
  const pc = await open(api);
  for (const slug of ["karin", "lain"]) {
    for (const { id, name } of todos)
      await terminada(pc, `${id}/${slug}`, upTo(3), `${slug} ${name}`);
    // Los títulos solo cambian para saber de dónde sale cada uno: se emparejan a mano.
    for (const { id } of todos.slice(1))
      expect(await pc.choose(`animeav1/${slug}`, `${id}/${slug}`)).toBe(200);
  }
  await pc.follow("animeav1/karin", 2);
  await pc.send("PUT", "/vistos/animeav1/lain", { calificacion: 4 });
  await pc.finish("animeav1/karin", 2, "completed");
  return { api, pc };
}

/** Todo lo que pide la app para enseñar lo suyo. */
async function pantallas(pc: Pc) {
  const tanda = "/vistos/tanda?orden=marked&cuantos=20";
  return {
    seguimientos: await pc.seguimientos(),
    indice: await pc.read<IndiceDeVistos>("/vistos"),
    vistos: await pc.read<TandaDeVistos>(tanda),
    cola: await pc.read<AnimeEnCola[]>("/descargas"),
    detalle: await pc.read<FichasDeAnime>("/fichas/animeav1/karin/anime"),
    ultimos: await pc.read<UltimoAgregado[]>("/ultimos-agregados"),
    nuevos: await pc.nuevos(),
  };
}

const casos = [
  ["con todos activos", todos],
  ["con AnimeAV1 apagado", sin(animeav1)],
  ["con AnimeFLV apagado", sin(tercerSitio)],
  ["con jkanime apagado", sin(jkanime)],
  ["solo con AnimeAV1", [animeav1]],
  ["solo con AnimeFLV", [tercerSitio]],
  ["solo con jkanime", [jkanime]],
] as const;

test.each(casos)(
  "%s, cada Anime sigue en el primero que quede, con lo que el Usuario guardó",
  async (_case, activos) => {
    const { api, pc } = await setUp();
    api.deploy(activos);
    const [primero] = activos as readonly Sitio[];
    const fichasDe = (slug: string) => activos.map(({ id }) => ({ sitio: id, slug }));
    /** Las que no se enseñan: con ellas, la app reconoce lo que ya tiene en el disco. */
    const apagadas = todos
      .filter((sitio) => !(activos as readonly Sitio[]).includes(sitio))
      .map(({ id }) => ({ sitio: id, slug: "karin" }));
    const suyas = apagadas.length > 0 ? apagadas : undefined;

    const { seguimientos, indice, vistos, cola, detalle } = await pantallas(pc);
    expect(seguimientos).toHaveLength(1);
    const porSitio = <T extends { sitio: string }>(fichas: T[] | undefined) =>
      fichas?.toSorted((a, b) => (a.sitio < b.sitio ? -1 : 1));
    const nameOf = (id: string) => todos.find((sitio) => sitio.id === id)?.name;
    expect(porSitio(seguimientos[0]?.apagadas)).toEqual(porSitio(suyas));
    expect(porSitio(cola[0]?.apagadas)).toEqual(porSitio(suyas));
    expect(indice.vistos[0]?.apagadas ?? []).toHaveLength(apagadas.length);
    expect(porSitio(detalle.apagadas)).toEqual(
      porSitio(suyas?.map((one) => ({ ...one, title: `karin ${nameOf(one.sitio)}` }))),
    );
    expect(seguimientos).toMatchObject([
      {
        ...{ sitio: primero?.id, title: `karin ${primero?.name}`, startEpisodio: 2 },
        ...{ fichas: fichasDe("karin"), isSoloEnRespaldo: false },
      },
    ]);
    expect(indice.vistos).toMatchObject([{ fichas: fichasDe("lain"), calificacion: 4 }]);
    expect(vistos.vistos).toMatchObject([{ sitio: primero?.id, title: `lain ${primero?.name}` }]);
    // El 2 ya se descargó, de AnimeAV1.
    expect(cola).toMatchObject([
      { sitio: primero?.id, fichas: fichasDe("karin"), episodios: [{ number: 3 }] },
    ]);
    expect(detalle.sitios.map(({ sitio }) => sitio)).toEqual(activos.map(({ id }) => id));
    expect(detalle.episodios).toHaveLength(3);
    expect(api.errors).toEqual([]);
  },
);

test.each(casos)(
  "%s, apagar y volver a activar no cambia ninguna fila, y todo se ve como antes",
  async (_case, activos) => {
    const { api, pc } = await setUp();
    await pc.take();
    expect(await pc.upload([alta("trigun")], [ultimo("trigun", 1)])).toBe(204);
    await pc.end();
    const [antes, guardado] = [await pantallas(pc), await api.rows()];
    expect(antes.nuevos).toHaveLength(1);

    api.deploy(activos);
    await pantallas(pc);
    await pc.read("/fichas/animeav1/karin");
    await pc.read("/emparejamientos/faltan/jkanime");
    expect(await api.rows()).toEqual(guardado);

    api.deploy(todos);
    expect(await pantallas(pc)).toEqual(antes);
    expect(await api.rows()).toEqual(guardado);
  },
);

test("al volver a activarlo se recuperan sus Fichas y sus emparejamientos, y no se repite lo descargado", async () => {
  const { api, pc } = await setUp();
  api.deploy(sin(animeav1));
  await pc.finish("animeflv/karin", 3, "completed");
  await pc.publish("animeflv/karin", upTo(4), "karin AnimeFLV");
  expect(await pc.cola()).toEqual(["animeflv/karin 4"]);

  api.deploy(todos);
  expect(await fichasSeguidas(pc)).toEqual([["animeav1/karin", "animeflv/karin", "jkanime/karin"]]);
  expect(await pc.cola()).toEqual(["animeflv/karin 4"]);
});

test("un Anime que se queda sin ningún Sitio sigue en su lista, y no se revisa", async () => {
  const api = await createTestApi({ activos: todos });
  const pc = await open(api);
  await terminada(pc, "animeav1/karin", upTo(3), "Karin");
  await terminada(pc, "animeav1/lain", upTo(3), "Lain");
  await pc.follow("animeav1/karin", 2);
  await pc.send("PUT", "/vistos/animeav1/lain", { calificacion: 5 });
  api.deploy(sin(animeav1));

  expect(await pc.seguimientos()).toMatchObject([
    { sitio: "animeav1", title: "Karin", startEpisodio: 2, recentEpisodios: [1, 2, 3] },
  ]);
  expect((await pc.read<IndiceDeVistos>("/vistos")).vistos).toMatchObject([{ calificacion: 5 }]);
  const { fichas } = (await (await pc.send("POST", "/revision/lock")).json()) as RevisionLock;
  expect(fichas).toEqual([]);
  expect(await pc.read("/revision/atrasados")).toEqual([]);

  // Se busca en los demás; si no está en ninguno, no se dice que solo está en uno apagado.
  for (const sitio of ["animeflv", "jkanime"]) {
    expect(refs(await pc.read(`/emparejamientos/faltan/${sitio}`))).toEqual(["animeav1/karin"]);
    await pc.send("PUT", `/emparejamientos/animeav1/karin/${sitio}`, { found: "none" });
  }
  expect((await pc.seguimientos())[0]?.isSoloEnRespaldo).toBe(false);
});

test("al buscar lo que falta, la Ficha es de un Sitio activo si la hay, y en uno apagado no se busca nada", async () => {
  const api = await createTestApi({ activos: todos });
  const pc = await open(api);
  await pc.publish("animeav1/karin", [1]);
  await pc.publish("animeflv/karin", [1]);
  await pc.pair("animeav1/karin", "animeflv/karin");
  await pc.follow("animeav1/karin");
  const faltan = async (sitio: string) =>
    refs(await pc.read<{ sitio: string; slug: string }[]>(`/emparejamientos/faltan/${sitio}`));

  api.deploy(sin(animeav1));
  expect(await faltan("jkanime")).toEqual(["animeflv/karin"]);
  await pc.publish("jkanime/lain", [1], "Lain");
  await pc.follow("jkanime/lain");
  expect(await faltan("animeav1")).toEqual([]);
  api.deploy(todos);
  expect(await faltan("animeav1")).toEqual(["jkanime/lain"]);
});

const revisar = async (pc: Pc, sitio: Sitio, slug = "karin") => {
  await pc.take();
  const status = await pc.upload(
    [alta(slug, { sitio: sitio.id, imageUrl: null, addedAt: ago(0) })],
    [ultimo(slug, 1, { sitio: sitio.id })],
  );
  expect(status).toBe(204);
  await pc.end();
  waitToRevise();
};
const ultimosDe = async (pc: Pc) => refs(await pc.read<UltimoAgregado[]>("/ultimos-agregados"));
const nuevosDe = async (pc: Pc) => refs(await pc.read<AnimeNuevo[]>("/animes-nuevos"));

test.each(todos.map((sitio) => [sitio.name, sitio] as const))(
  "los Últimos agregados y los Animes nuevos de %s no se ven mientras está apagado",
  async (_name, sitio) => {
    const api = await createTestApi({ activos: todos });
    const pc = await open(api);
    await revisar(pc, sitio);
    expect(await ultimosDe(pc)).toEqual([`${sitio.id}/karin`]);
    expect(await nuevosDe(pc)).toEqual([`${sitio.id}/karin`]);

    api.deploy(sin(sitio));
    expect(await ultimosDe(pc)).toEqual([]);
    expect(await nuevosDe(pc)).toEqual([]);

    const [otro] = sin(sitio) as [Sitio];
    await revisar(pc, otro, "lain");
    expect(await ultimosDe(pc)).toEqual([`${otro.id}/lain`]);
    expect(await nuevosDe(pc)).toEqual([`${otro.id}/lain`]);

    api.deploy(todos);
    expect((await nuevosDe(pc)).sort()).toEqual([`${otro.id}/lain`, `${sitio.id}/karin`].sort());
  },
);

test("un Anime que ya estaba en un Sitio apagado, o se sigue de él, no es nuevo porque otro lo añada", async () => {
  const api = await createTestApi({ activos: todos });
  const pc = await open(api);
  await pc.publish("animeav1/lain", upTo(3), "LAIN");
  vi.setSystemTime(Date.now() + 40 * 24 * 60 * 60_000);
  const otro = await open(api);
  await otro.publish("animeav1/karin", [1], "KARIN");
  await otro.follow("animeav1/karin");

  api.deploy(sin(animeav1));
  await revisar(otro, jkanime, "karin");
  await revisar(otro, jkanime, "lain");
  await revisar(otro, jkanime, "trigun");
  expect(await nuevosDe(otro)).toEqual(["jkanime/trigun"]);
});

test("lo que sube una versión anterior de un Sitio apagado se guarda y no se enseña", async () => {
  const api = await createTestApi({ activos: [animeav1, jkanime], conoce: null });
  const pc = await open(api);
  api.deploy([jkanime]);
  await revisar(pc, jkanime, "lain");

  await pc.take();
  const altas = [alta("karin", { addedAt: ago(0), imageUrl: null })];
  expect(await pc.upload(altas, [ultimo("karin", 1)])).toBe(204);
  // Tampoco se le manda leer nada más de él.
  expect(await pc.read<FichaPorRevisar[]>("/revision/animes-nuevos")).toEqual([]);
  expect((await pc.readFicha("karin", [1])).status).toBe(204);
  await pc.end();
  await pc.finish("animeav1/karin", 1, "completed");

  // Los que ya se veían no se pierden.
  expect(await ultimosDe(pc)).toEqual(["jkanime/lain"]);
  expect(await nuevosDe(pc)).toEqual(["jkanime/lain"]);

  api.deploy([animeav1, jkanime]);
  expect((await nuevosDe(pc)).sort()).toEqual(["animeav1/karin", "jkanime/lain"]);
  expect(await pc.read<DescargaRegistrada[]>("/descargas/animeav1/karin")).toHaveLength(1);
});

test("si no había ninguna lista de un Sitio activo, la de uno apagado se guarda para cuando vuelva", async () => {
  const api = await createTestApi({ activos: [jkanime] });
  const pc = await open(api);
  await revisar(pc, animeav1);
  await revisar(pc, animeav1, "lain");
  expect(await ultimosDe(pc)).toEqual([]);

  api.deploy([animeav1, jkanime]);
  expect(await ultimosDe(pc)).toEqual(["animeav1/lain"]);
});
