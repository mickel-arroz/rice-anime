import {
  animeav1,
  type Ficha,
  type FichasDeAnime,
  type IndiceDeVistos,
  jkanime,
  type RevisionLock,
  type Seguimiento,
  type Sitio,
} from "@rice-anime/shared";
import { tercerSitio } from "@rice-anime/shared/testing";
import { expect, test, vi } from "vitest";
import { createTestApi } from "./testing.ts";
import { prepareClock } from "./testing-animes-nuevos.ts";
import { fichasSeguidas, open, type Pc, type TestApi, upTo, wait } from "./testing-fichas.ts";

/*
 * Un Anime con una Ficha en cada Sitio, sean dos o más. Aquí, tres.
 */

vi.mock(import("@rice-anime/shared/sitios"), async (original) =>
  (await import("@rice-anime/shared/testing")).conTercerSitio(original),
);

prepareClock();

const losTres = [animeav1, tercerSitio, jkanime];
const enLosTres = ["animeav1/karin", "animeflv/karin", "jkanime/karin"];

async function setUp({ activos = losTres }: { activos?: readonly Sitio[] } = {}) {
  const api = await createTestApi({ activos });
  return { api, pc: await open(api) };
}

/** Karin, leído en los tres Sitios con 12 Episodios y sin emparejar. */
async function publicar(pc: Pc, slug = "karin") {
  for (const { id } of losTres) await pc.publish(`${id}/${slug}`, upTo(12), slug);
}

/** El estado de cada Sitio: "animeav1/karin paired", o "jkanime none" si no hay Ficha. */
const estados = async (pc: Pc, ficha: string) =>
  (await pc.fichas(ficha)).map(({ sitio, estado, ficha }) =>
    [ficha ? `${sitio}/${ficha.slug}` : sitio, estado].join(" "),
  );
/** Las Fichas de su Anime. */
const grupo = async (pc: Pc, ficha: string) =>
  (await pc.fichas(ficha)).flatMap(({ sitio, ficha }) => (ficha ? [`${sitio}/${ficha.slug}`] : []));

const cadenas: [string, string[]][] = [
  ["desde el de en medio", ["animeflv animeav1", "animeflv jkanime"]],
  ["en cadena", ["animeav1 animeflv", "animeflv jkanime"]],
  ["desde el último", ["jkanime animeav1", "jkanime animeflv"]],
  ["en círculo", ["animeav1 animeflv", "animeflv jkanime", "jkanime animeav1"]],
];

test.each(cadenas)(
  "emparejado en tres Sitios %s, se ve igual desde cualquiera de sus Fichas",
  async (_, pares) => {
    const { pc } = await setUp();
    await publicar(pc);
    for (const [one, other] of pares.map((par) => par.split(" ")))
      expect(await pc.pair(`${one}/karin`, `${other}/karin`)).toBe("paired");
    await pc.follow("jkanime/karin");

    const vistas = await Promise.all(
      enLosTres.map((ficha) => pc.read<FichasDeAnime>(`/fichas/${ficha}/anime`)),
    );
    expect(await estados(pc, "jkanime/karin")).toEqual(enLosTres.map((one) => `${one} paired`));
    for (const vista of vistas) expect(vista).toEqual(vistas[0]);
    for (const { id } of losTres)
      expect(await pc.read(`/emparejamientos/faltan/${id}`)).toEqual([]);
  },
);

test("sale una sola vez en todas las listas, aunque se siguiera, calificara y bajara desde las tres", async () => {
  const { pc } = await setUp();
  for (const { id } of losTres)
    await pc.send("PUT", `/fichas/${id}/karin`, {
      ...{ title: "Karin", imageUrl: null, description: null, tipo: "series", estado: "finished" },
      episodios: upTo(12).map((number) => ({ number })),
      listed: { count: 12, last: 12 },
    });
  const [a, b, c] = enLosTres as [string, string, string];
  for (const [index, ficha] of [c, a, b].entries()) {
    await pc.send("PUT", `/vistos/${ficha}`, { calificacion: 3 + index / 2 });
    wait();
    await pc.follow(ficha, 5 + index);
    await pc.finish(ficha, 5 + index, "completed");
    wait();
  }
  await pc.ask(b, 1, "download");
  const [{ createdAt }] = (await pc.seguimientos()).filter(({ sitio }) => sitio === "jkanime") as [
    Seguimiento,
  ];

  await pc.pair(a, b);
  await pc.pair(b, c);

  expect(await fichasSeguidas(pc)).toEqual([enLosTres]);
  expect(await pc.seguimientos()).toMatchObject([{ startEpisodio: 5, createdAt }]);
  const { vistos } = await pc.read<IndiceDeVistos>("/vistos");
  expect(vistos).toMatchObject([{ calificacion: 4, fichas: [{}, {}, {}] }]);
  expect(await pc.cola()).toEqual(["animeav1/karin 1, 8, 9, 10, 11, 12"]);
  for (const ficha of enLosTres)
    expect(await pc.read<object[]>(`/descargas/${ficha}`)).toHaveLength(3);
  const { fichas } = (await (await pc.send("POST", "/revision/lock")).json()) as RevisionLock;
  expect(fichas).toMatchObject([{ sitio: "animeav1", respaldos: [{}, {}] }]);

  await pc.unfollow(b);
  expect(await pc.seguimientos()).toEqual([]);
});

test("dos Fichas del mismo Sitio no caben en un grupo: queda como dudoso y no cambia nada", async () => {
  const { pc } = await setUp();
  await publicar(pc);
  await pc.publish("jkanime/karin-tv", upTo(12), "karin");
  await pc.pair("animeav1/karin", "jkanime/karin");
  await pc.pair("animeflv/karin", "jkanime/karin-tv");

  expect(await pc.pair("animeav1/karin", "animeflv/karin")).toBe("unclear");
  expect(await pc.pair("animeflv/karin", "animeav1/karin")).toBe("unclear");

  expect(await estados(pc, "animeav1/karin")).toEqual([
    "animeav1/karin paired",
    "animeflv unclear",
    "jkanime/karin paired",
  ]);
  expect(await grupo(pc, "animeflv/karin")).toEqual(["animeflv/karin", "jkanime/karin-tv"]);
  // Tampoco si ya hay tres.
  await pc.publish("animeav1/karin-2", upTo(12), "karin");
  expect(await pc.pair("jkanime/karin-tv", "animeav1/karin-2")).toBe("paired");
  expect(await pc.pair("animeav1/karin-2", "jkanime/karin")).toBe("paired");
  expect(await grupo(pc, "animeav1/karin-2")).toEqual([
    "animeav1/karin-2",
    "animeflv/karin",
    "jkanime/karin-tv",
  ]);
});

/** Karin emparejado en los tres, y seguido por dos Usuarios. */
async function conTres() {
  const { api, pc } = await setUp();
  await publicar(pc);
  await pc.pair("animeav1/karin", "animeflv/karin");
  await pc.pair("animeflv/karin", "jkanime/karin");
  const otro = await open(api);
  for (const one of [pc, otro]) await one.follow("animeflv/karin", 3);
  wait();
  return { api, pc, otro };
}

test.each([
  ["animeav1", ["animeav1/karin-tv chosen", "animeflv/karin paired", "jkanime/karin paired"]],
  ["animeflv", ["animeav1/karin paired", "animeflv/karin-tv chosen", "jkanime/karin paired"]],
  ["jkanime", ["animeav1/karin paired", "animeflv/karin paired", "jkanime/karin-tv chosen"]],
])(
  "corregir a mano la Ficha de %s no toca las demás, y vale solo para ese Usuario",
  async (sitio, quedan) => {
    const { pc, otro } = await conTres();
    await pc.publish(`${sitio}/karin-tv`, upTo(12), "Karin TV");

    expect(await pc.choose("animeflv/karin", `${sitio}/karin-tv`)).toBe(200);

    const suyas = quedan.map((one) => one.split(" ")[0] as string);
    for (const ficha of suyas) expect(await estados(pc, ficha)).toEqual(quedan);
    expect(await fichasSeguidas(pc)).toEqual([suyas]);
    expect(await pc.seguimientos()).toMatchObject([{ startEpisodio: 3 }]);
    expect(await grupo(pc, `${sitio}/karin`)).toEqual([`${sitio}/karin`]);
    expect(await fichasSeguidas(otro)).toEqual([enLosTres]);
  },
);

test("quitar una deja las otras dos juntas, y volver a elegirla las deja como estaban", async () => {
  const { pc, otro } = await conTres();

  expect(await pc.choose("jkanime/karin", "animeflv")).toBe(200);

  const quedan = ["animeav1/karin paired", "animeflv none", "jkanime/karin paired"];
  expect(await estados(pc, "animeav1/karin")).toEqual(quedan);
  expect(await estados(pc, "jkanime/karin")).toEqual(quedan);
  for (const ficha of ["animeav1/karin", "jkanime/karin"]) {
    const { anteriores } = await pc.read<FichasDeAnime>(`/fichas/${ficha}/anime`);
    expect(anteriores).toMatchObject([{ sitio: "animeflv", slug: "karin" }]);
  }

  expect(await pc.choose("animeav1/karin", "animeflv/karin")).toBe(200);
  for (const ficha of enLosTres) {
    expect(await grupo(pc, ficha)).toEqual(enLosTres);
    const { anteriores } = await pc.read<FichasDeAnime>(`/fichas/${ficha}/anime`);
    expect(anteriores).toBeUndefined();
  }
  expect(await fichasSeguidas(otro)).toEqual([enLosTres]);
});

test("si la que está mal es la primera, al quitar las otras dos ellas siguen juntas", async () => {
  const { pc } = await conTres();

  await pc.choose("animeav1/karin", "jkanime");
  await pc.choose("animeav1/karin", "animeflv");

  expect(await grupo(pc, "animeav1/karin")).toEqual(["animeav1/karin"]);
  expect(await grupo(pc, "animeflv/karin")).toEqual(["animeflv/karin", "jkanime/karin"]);
  expect(await grupo(pc, "jkanime/karin")).toEqual(["animeflv/karin", "jkanime/karin"]);
});

test("al elegir una que ya va con otra, se unen los dos Animes si caben", async () => {
  const { pc } = await setUp();
  await publicar(pc);
  await pc.publish("animeav1/chibi-vampire", upTo(24), "Chibi Vampire");
  await pc.pair("animeflv/karin", "jkanime/karin");
  await pc.follow("jkanime/karin", 4);
  wait();
  await pc.follow("animeav1/chibi-vampire", 9);

  expect(await pc.choose("animeav1/chibi-vampire", "jkanime/karin")).toBe(200);

  const todas = ["animeav1/chibi-vampire", "animeflv/karin", "jkanime/karin"];
  for (const ficha of todas) expect(await grupo(pc, ficha)).toEqual(todas);
  expect(await pc.seguimientos()).toMatchObject([{ startEpisodio: 4 }]);
});

test("y si no caben, la elegida deja el suyo, que sigue con las demás", async () => {
  const { pc } = await conTres();
  await publicar(pc, "bleach");
  await pc.pair("animeav1/bleach", "animeflv/bleach");
  await pc.follow("animeav1/bleach", 7);

  expect(await pc.choose("animeav1/bleach", "jkanime/karin")).toBe(200);

  const suyas = ["animeav1/bleach", "animeflv/bleach", "jkanime/karin"];
  for (const ficha of suyas) expect(await grupo(pc, ficha)).toEqual(suyas);
  const otras = ["animeav1/karin paired", "animeflv/karin paired", "jkanime none"];
  for (const ficha of ["animeav1/karin", "animeflv/karin"])
    expect(await estados(pc, ficha)).toEqual(otras);
  expect((await pc.seguimientos()).map(({ startEpisodio }) => startEpisodio).sort()).toEqual([
    3, 7,
  ]);
});

test("lo que se empareja solo se une también a lo que un Usuario eligió a mano", async () => {
  const { api, pc } = await setUp();
  const otro = await open(api);
  await publicar(pc);
  await pc.publish("jkanime/karin-tv", upTo(24), "Karin TV");
  await pc.follow("animeav1/karin");
  await pc.choose("animeav1/karin", "jkanime/karin-tv");

  expect(await pc.pair("animeav1/karin", "animeflv/karin")).toBe("paired");
  expect(await pc.pair("animeflv/karin", "jkanime/karin")).toBe("paired");

  const suyas = ["animeav1/karin", "animeflv/karin", "jkanime/karin-tv"];
  for (const ficha of suyas)
    expect(await estados(pc, ficha)).toEqual([
      "animeav1/karin paired",
      "animeflv/karin paired",
      "jkanime/karin-tv chosen",
    ]);
  expect(await grupo(pc, "jkanime/karin")).toEqual(["jkanime/karin"]);
  expect(await grupo(otro, "jkanime/karin")).toEqual(enLosTres);
});

test("lo que dijo que no está sigue sin estar, aunque se empareje con otra de sus Fichas", async () => {
  const { pc } = await setUp();
  await publicar(pc);
  await pc.follow("animeav1/karin");
  await pc.choose("animeav1/karin", "jkanime");

  await pc.pair("animeav1/karin", "animeflv/karin");
  await pc.pair("animeflv/karin", "jkanime/karin");

  for (const ficha of ["animeav1/karin", "animeflv/karin"])
    expect(await estados(pc, ficha)).toEqual([
      "animeav1/karin paired",
      "animeflv/karin paired",
      "jkanime none",
    ]);
  expect(await grupo(pc, "jkanime/karin")).toEqual(["jkanime/karin"]);
});

test("si lo automático choca con lo que eligió un Usuario, a él le queda como dudoso", async () => {
  const { api, pc } = await setUp();
  const otro = await open(api);
  await publicar(pc);
  await pc.publish("jkanime/karin-tv", upTo(24), "Karin TV");
  await pc.pair("animeflv/karin", "jkanime/karin");
  await pc.follow("animeav1/karin");
  await pc.choose("animeav1/karin", "jkanime/karin-tv");

  expect(await pc.pair("animeav1/karin", "animeflv/karin")).toBe("paired");

  expect(await grupo(otro, "animeav1/karin")).toEqual(enLosTres);
  for (const ficha of ["animeav1/karin", "jkanime/karin-tv"])
    expect(await estados(pc, ficha)).toEqual([
      "animeav1/karin own",
      "animeflv unclear",
      "jkanime/karin-tv chosen",
    ]);
  for (const ficha of ["animeflv/karin", "jkanime/karin"])
    expect(await estados(pc, ficha)).toEqual([
      "animeav1 unclear",
      "animeflv/karin paired",
      "jkanime/karin paired",
    ]);
  // Decide él cuál es, y las demás no se tocan.
  await pc.choose("animeav1/karin", "animeflv/karin");
  const suyas = ["animeav1/karin", "animeflv/karin", "jkanime/karin-tv"];
  for (const ficha of suyas) expect(await grupo(pc, ficha)).toEqual(suyas);
});

test("la duda se resuelve sola si el Usuario cambia lo que chocaba", async () => {
  const { pc } = await setUp();
  await publicar(pc);
  await pc.publish("jkanime/karin-tv", upTo(24), "Karin TV");
  await pc.pair("animeflv/karin", "jkanime/karin");
  await pc.choose("animeav1/karin", "jkanime/karin-tv");
  await pc.pair("animeav1/karin", "animeflv/karin");
  expect(await grupo(pc, "animeav1/karin")).toEqual(["animeav1/karin", "jkanime/karin-tv"]);

  await pc.choose("animeav1/karin", "jkanime/karin");

  for (const ficha of enLosTres) expect(await grupo(pc, ficha)).toEqual(enLosTres);
  expect(await grupo(pc, "jkanime/karin-tv")).toEqual(["jkanime/karin-tv"]);
});

test("una Ficha de un Sitio que no está activo sigue uniendo a otras dos, aunque no se vea", async () => {
  const { pc } = await setUp({ activos: [animeav1, jkanime] });
  await publicar(pc);
  await pc.pair("animeav1/karin", "animeflv/karin");
  await pc.pair("animeflv/karin", "jkanime/karin");
  await pc.follow("jkanime/karin");

  const quedan = ["animeav1/karin paired", "jkanime/karin paired"];
  for (const ficha of ["animeav1/karin", "jkanime/karin"])
    expect(await estados(pc, ficha)).toEqual(quedan);
  expect(await pc.seguimientos()).toMatchObject([{ sitio: "animeav1" }]);
});

test("al unirse no entra en la cola lo que ya se conocía por una Ficha que se quitó", async () => {
  const { pc } = await setUp();
  await pc.publish("animeav1/karin", upTo(5));
  await pc.publish("jkanime/karin", upTo(6));
  await pc.pair("animeav1/karin", "jkanime/karin");
  await pc.follow("animeav1/karin");
  wait();
  await pc.send("PUT", "/dispositivo/descarga", { enabled: false });
  await pc.send("PUT", "/dispositivo/descarga", { enabled: true });
  wait();
  await pc.choose("animeav1/karin", "jkanime");
  await pc.publish("animeflv/karin", upTo(6));
  await pc.pair("animeav1/karin", "animeflv/karin");

  const { episodios } = await pc.read<Ficha>("/fichas/animeflv/karin");
  expect(await grupo(pc, "animeflv/karin")).toEqual(["animeav1/karin", "animeflv/karin"]);
  expect(episodios.every(({ detectedAt }) => detectedAt < new Date().toISOString())).toBe(true);
});

test("emparejar dos veces a la vez no deja un grupo a medias", async () => {
  const { pc } = await setUp();
  await publicar(pc);
  await pc.publish("jkanime/karin-tv", upTo(12), "karin");

  await Promise.all([
    pc.pair("animeav1/karin", "animeflv/karin"),
    pc.pair("animeflv/karin", "jkanime/karin"),
    pc.pair("jkanime/karin-tv", "animeav1/karin"),
  ]);

  for (const ficha of [...enLosTres, "jkanime/karin-tv"])
    for (const otra of await grupo(pc, ficha))
      expect(await grupo(pc, otra)).toEqual(await grupo(pc, ficha));
});

/** Números que parecen al azar y son siempre los mismos. */
function createRandom(seed: number) {
  let state = seed;
  return (below: number) => {
    state = (state * 48271) % 2147483647;
    return state % below;
  };
}

/** Para cada Usuario, todas las Fichas de un Anime dicen lo mismo de él. */
async function assertGrupos(api: TestApi, pcs: Pc[], fichas: string[]) {
  for (const pc of pcs) {
    const de = new Map<string, FichasDeAnime>();
    for (const ficha of fichas)
      de.set(ficha, await pc.read<FichasDeAnime>(`/fichas/${ficha}/anime`));
    const suyas = (ficha: string) =>
      de
        .get(ficha)
        ?.sitios.flatMap(({ sitio, ficha }) => (ficha ? [`${sitio}/${ficha.slug}`] : []));
    for (const ficha of fichas) {
      expect(suyas(ficha)).toContain(ficha);
      for (const otra of suyas(ficha) ?? []) expect(de.get(otra)).toEqual(de.get(ficha));
    }
  }
  expect(api.errors).toEqual([]);
}

// Las últimas son las que encontraron algo al escribirlo.
test.each([1, 2, 3, 4, 16, 40, 57])(
  "pase lo que pase, un Anime es el mismo desde cualquiera de sus Fichas (%i)",
  async (seed) => {
    const random = createRandom(seed * 7919);
    const api = await createTestApi({ activos: losTres });
    const pcs = [await open(api), await open(api)];
    const sitios = losTres.map(({ id }) => id);
    const fichas = sitios.flatMap((sitio) => [1, 2, 3].map((slug) => `${sitio}/k${slug}`));
    // El mismo título: cualquiera se puede emparejar con cualquiera.
    for (const ficha of fichas) await pcs[0]?.publish(ficha, upTo(3), "Karin");
    for (const pc of pcs) for (const ficha of fichas) if (random(2) === 0) await pc.follow(ficha);

    for (let step = 0; step < 25; step++) {
      const pc = pcs[random(2)] as Pc;
      const ficha = fichas[random(9)] as string;
      const otra = fichas[random(9)] as string;
      const sitio = otra.split("/")[0] as string;
      if (ficha.startsWith(sitio)) continue;
      const antes = await Promise.all(pcs.map((one) => one.seguimientos()));
      const kind = random(5);
      wait(1000);
      if (kind < 2) await pc.pair(ficha, otra);
      else {
        const elegida = kind === 4 ? sitio : otra;
        const ajeno = pcs[1 - pcs.indexOf(pc)] as Pc;
        const delOtro = await fichasSeguidas(ajeno);
        const demas = (await grupo(pc, ficha)).filter((one) => !one.startsWith(sitio));
        expect(await pc.choose(ficha, elegida)).toBe(200);
        // Lo que tenía en los demás Sitios no cambia.
        expect(await grupo(pc, ficha)).toEqual(expect.arrayContaining(demas));
        const enEse = (await grupo(pc, ficha)).filter((one) => one.startsWith(sitio));
        expect(enEse).toEqual(kind === 4 ? [] : [otra]);
        expect(await fichasSeguidas(ajeno)).toEqual(delOtro);
      }
      await assertGrupos(api, pcs, fichas);
      // Nadie deja de seguir nada, y lo que se sigue sale una vez.
      for (const [index, one] of pcs.entries()) {
        const seguidas = (await fichasSeguidas(one)).flat();
        expect(new Set(seguidas).size).toBe(seguidas.length);
        const deAntes = antes[index]?.length ?? 0;
        if (deAntes > 0) expect(seguidas.length).toBeGreaterThan(0);
      }
    }
  },
);
