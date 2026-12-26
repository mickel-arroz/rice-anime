import type {
  AnimeEnCola,
  AnimeEnDispositivo,
  DescargaRegistrada,
  Ficha,
  RevisionLock,
  Seguimiento,
} from "@rice-anime/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createTestApi } from "./testing.ts";
import { fichasSeguidas, open, upTo, wait } from "./testing-fichas.ts";

// Solo la hora: la base y la API siguen funcionando de verdad.
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-24T10:00Z") }));
afterEach(() => void vi.useRealTimers());

const day = 24 * 60 * 60_000;

test("con el mismo slug y la numeración que cuadra, las dos Fichas son el mismo Anime para todos", async () => {
  const api = await createTestApi();
  const [ana, luis] = [await open(api), await open(api)];
  await ana.publish("jkanime/karin", upTo(12), "Karin");
  await ana.publish("animeav1/karin", upTo(12), "Chibi Vampire");
  await ana.follow("jkanime/karin");
  await luis.follow("jkanime/karin", 5);

  expect(await ana.pair("jkanime/karin", "animeav1/karin")).toBe("paired");

  for (const [pc, startEpisodio] of [[ana, 1] as const, [luis, 5] as const]) {
    expect(await pc.seguimientos()).toMatchObject([
      {
        ...{ sitio: "animeav1", slug: "karin", title: "Chibi Vampire", startEpisodio },
        fichas: [
          { sitio: "animeav1", slug: "karin" },
          { sitio: "jkanime", slug: "karin" },
        ],
      },
    ]);
  }
});

test.each([
  ["el mismo título, sin contar mayúsculas, acentos ni signos", "Karin!", "KÁRIN", 12, true],
  ["la numeración separada por 2 Episodios", "Karin", "Karin", 14, true],
  ["otro título", "Karin", "Karin 2nd Season", 12, false],
  ["títulos sin letras ni números", "!!", "??", 12, false],
  ["la numeración separada por 3 Episodios", "Karin", "Karin", 15, false],
])("con otro slug y %s", async (_, enJkanime, enAnimeav1, last, isPaired) => {
  const pc = await open(await createTestApi());
  await pc.publish("jkanime/karin-tv", upTo(12), enJkanime);
  await pc.publish("animeav1/karin", upTo(last), enAnimeav1);
  await pc.follow("jkanime/karin-tv");

  const result = await pc.pair("jkanime/karin-tv", "animeav1/karin");

  expect(result).toBe(isPaired ? "paired" : "unclear");
  expect(await fichasSeguidas(pc)).toEqual([
    isPaired ? ["animeav1/karin", "jkanime/karin-tv"] : ["jkanime/karin-tv"],
  ]);
});

test.each([
  ["si empiezan en otro número", [2, 3, 4], [1, 2, 3, 4]],
  ["si ninguna tiene Episodios", [], []],
  ["si solo una tiene Episodios", [1, 2], []],
])("aunque el slug sea el mismo no se emparejan %s", async (_, enJkanime, enAnimeav1) => {
  const pc = await open(await createTestApi());
  await pc.publish("jkanime/karin", enJkanime);
  await pc.publish("animeav1/karin", enAnimeav1);

  expect(await pc.pair("jkanime/karin", "animeav1/karin")).toBe("unclear");
});

test("el último de una numeración es el mayor, aunque un especial vaya al final de la lista", async () => {
  const pc = await open(await createTestApi());
  await pc.publish("jkanime/sao", upTo(24));
  await pc.publish("animeav1/sao", [...upTo(24), 14.5]);

  expect(await pc.pair("jkanime/sao", "animeav1/sao")).toBe("paired");
});

test("no se empareja una lista que no se leyó entera, ni una Ficha que no está en el Catálogo", async () => {
  const pc = await open(await createTestApi());
  await pc.publish("animeav1/karin", upTo(12));
  // Como la dejan los Últimos agregados: con un Episodio, y sin saber si hay más.
  const body = {
    title: "Karin",
    imageUrl: null,
    description: null,
    tipo: null,
    estado: null,
    episodios: [{ number: 12 }],
  };
  await pc.send("PUT", "/fichas/jkanime/karin", body);

  expect(await pc.pair("jkanime/karin", "animeav1/karin")).toBe("unclear");
  for (const [ficha, slug] of [
    ["jkanime/karin", "no-existe"],
    ["jkanime/no-existe", "karin"],
  ]) {
    const path = `/emparejamientos/${ficha}/animeav1`;
    expect((await pc.send("PUT", path, { found: "one", slug })).status).toBe(404);
  }
  // Dos Fichas del mismo Sitio nunca son el mismo Anime.
  const path = "/emparejamientos/animeav1/karin/animeav1";
  expect((await pc.send("PUT", path, { found: "one", slug: "karin" })).status).toBe(400);
  expect((await pc.send("GET", "/emparejamientos/faltan/otro")).status).toBe(400);
});

test("una Ficha ya emparejada no se empareja con otra, ni la suelta una búsqueda posterior", async () => {
  const pc = await open(await createTestApi());
  await pc.publish("jkanime/karin", upTo(12));
  await pc.publish("jkanime/karin-tv", upTo(12));
  await pc.publish("animeav1/karin", upTo(12));
  await pc.publish("animeav1/karin-tv", upTo(12));
  await pc.follow("jkanime/karin");
  await pc.pair("jkanime/karin", "animeav1/karin");

  expect(await pc.pair("jkanime/karin-tv", "animeav1/karin")).toBe("unclear");
  // Otro Dispositivo que buscaba a la vez encontró otra cosa.
  expect(await pc.pair("jkanime/karin", "animeav1/karin-tv")).toBe("paired");
  await pc.search("jkanime/karin", "none");

  expect(await fichasSeguidas(pc)).toEqual([["animeav1/karin", "jkanime/karin"]]);
});

test("falta buscar lo que el Usuario sigue en jkanime, hasta que alguien lo busca", async () => {
  const api = await createTestApi();
  const [ana, luis] = [await open(api), await open(api)];
  for (const slug of ["karin", "bleach", "toriko"]) {
    await ana.publish(`jkanime/${slug}`, upTo(12), slug);
    await ana.follow(`jkanime/${slug}`);
    wait();
  }
  await ana.publish("animeav1/naruto", upTo(12), "naruto");
  await ana.follow("animeav1/naruto");
  await luis.follow("jkanime/karin");
  expect(await ana.faltan()).toEqual(["jkanime/toriko", "jkanime/bleach", "jkanime/karin"]);

  // Lo que busca un Usuario no lo repite otro.
  await luis.publish("animeav1/karin", upTo(12), "karin");
  await luis.pair("jkanime/karin", "animeav1/karin");
  expect(await ana.faltan()).toEqual(["jkanime/toriko", "jkanime/bleach"]);
  await ana.search("jkanime/toriko", "none");
  await ana.search("jkanime/bleach", "unclear");

  expect(await ana.faltan()).toEqual([]);
  expect(await luis.faltan()).toEqual([]);
});

test("lo que no se emparejó se busca otra vez cuando sale otro Episodio", async () => {
  const pc = await open(await createTestApi());
  await pc.publish("jkanime/karin", upTo(3));
  await pc.follow("jkanime/karin");
  await pc.search("jkanime/karin", "none");
  await pc.publish("jkanime/karin", upTo(3));
  expect(await pc.faltan()).toEqual([]);

  await pc.publish("jkanime/karin", upTo(4));

  expect(await pc.faltan()).toEqual(["jkanime/karin"]);
  // Mientras no se vuelva a buscar, sigue valiendo lo que se sabía.
  expect(await pc.seguimientos()).toMatchObject([{ isSoloEnRespaldo: true }]);
});

test("un “no está” se comprueba con el Catálogo: si la otra Ficha ya está ahí y cuadra, se emparejan", async () => {
  const api = await createTestApi();
  const [ana, luis] = [await open(api), await open(api)];
  await ana.publish("jkanime/karin", upTo(24));
  await ana.publish("animeav1/karin", upTo(24));
  await luis.follow("jkanime/karin");

  await ana.search("jkanime/karin", "none");

  expect(await fichasSeguidas(luis)).toEqual([["animeav1/karin", "jkanime/karin"]]);
});

test("si la que está en el Catálogo con ese slug no cuadra, no se dice que no está: hay dudas", async () => {
  const pc = await open(await createTestApi());
  await pc.publish("jkanime/karin", upTo(24));
  await pc.publish("animeav1/karin", upTo(12));
  await pc.follow("jkanime/karin");

  await pc.search("jkanime/karin", "none");

  expect(await pc.fichas("jkanime/karin")).toMatchObject([{ estado: "unclear" }, {}]);
  expect(await pc.seguimientos()).toMatchObject([{ isSoloEnRespaldo: false }]);
});

test.each(["none", "unclear"] as const)(
  "lo que no se emparejó (%s) se busca otra vez a los 7 días, aunque el Anime haya terminado",
  async (found) => {
    const pc = await open(await createTestApi());
    await pc.publish("jkanime/karin", upTo(24));
    await pc.follow("jkanime/karin");
    await pc.search("jkanime/karin", found);
    // Usarla a menudo mantiene abierta la sesión.
    wait(4 * day);
    expect(await pc.faltan()).toEqual([]);
    wait(3 * day - 1);
    expect(await pc.faltan()).toEqual([]);

    wait(1);
    expect(await pc.faltan()).toEqual(["jkanime/karin"]);
    expect(await pc.fichas("jkanime/karin")).toMatchObject([{ isOutdated: true }, {}]);

    await pc.search("jkanime/karin", found);
    expect(await pc.faltan()).toEqual([]);
  },
);

test("solo está en jkanime si se buscó en AnimeAV1 y no estaba, no si falta buscarlo o hay dudas", async () => {
  const pc = await open(await createTestApi());
  for (const slug of ["karin", "bleach", "toriko"]) {
    await pc.publish(`jkanime/${slug}`, upTo(12), slug);
    await pc.follow(`jkanime/${slug}`);
  }
  await pc.search("jkanime/toriko", "none");
  await pc.search("jkanime/bleach", "unclear");

  const seguimientos = await pc.seguimientos();
  expect(
    Object.fromEntries(seguimientos.map(({ slug, isSoloEnRespaldo }) => [slug, isSoloEnRespaldo])),
  ).toEqual({ karin: false, bleach: false, toriko: true });
});

/** Un Usuario que sigue Karin en jkanime, con 12 Episodios que ya se conocían, y AnimeAV1 sin leer. */
async function setUp(startEpisodio = 1) {
  const api = await createTestApi();
  const pc = await open(api);
  await pc.publish("jkanime/karin", upTo(12));
  await pc.follow("jkanime/karin", startEpisodio);
  wait();
  /** Se lee en AnimeAV1 y se empareja. */
  const migrate = async (last = 12) => {
    await pc.publish("animeav1/karin", upTo(last));
    expect(await pc.pair("jkanime/karin", "animeav1/karin")).toBe("paired");
    wait();
  };
  return { api, pc, migrate };
}

test("una Descarga exitosa o cancelada cuenta en las dos Fichas, y lo atrasado sigue atrasado", async () => {
  const { pc, migrate } = await setUp(8);
  await pc.finish("jkanime/karin", 8, "completed");
  await pc.finish("jkanime/karin", 9, "cancelled");
  await pc.finish("jkanime/karin", 10, "failed");
  expect(await pc.cola()).toEqual(["jkanime/karin 11, 12"]);

  await migrate();
  // La fallida sigue esperando a la siguiente Revisión.
  expect(await pc.cola()).toEqual(["animeav1/karin 11, 12"]);

  await pc.finish("animeav1/karin", 11, "completed");
  expect(await pc.cola()).toEqual(["animeav1/karin 12"]);
});

test("al emparejar no entra en la cola ningún Episodio que ya se conocía, y sí los que salgan después", async () => {
  const api = await createTestApi();
  const pc = await open(api);
  await pc.publish("jkanime/karin", [1, 2, 4, 5]);
  await pc.follow("jkanime/karin");
  wait();
  // Empieza a descargar ahora: lo publicado antes no le toca.
  await pc.send("PUT", "/dispositivo/descarga", { enabled: false });
  await pc.send("PUT", "/dispositivo/descarga", { enabled: true });
  wait();
  expect(await pc.cola()).toEqual([]);

  // El 3 no estaba en jkanime, pero es anterior al último que se conocía. El 6 es nuevo.
  await pc.publish("animeav1/karin", upTo(6));
  await pc.pair("jkanime/karin", "animeav1/karin");

  expect(await pc.cola()).toEqual(["animeav1/karin 6"]);
  const { lastEpisodio } = (await pc.seguimientos())[0] as Seguimiento;
  expect(lastEpisodio?.number).toBe(6);
});

test("los Episodios de la Ficha nueva se detectaron cuando los tuvo la que ya se conocía", async () => {
  const { pc, migrate } = await setUp();
  const { episodios: before } = await pc.read<Ficha>("/fichas/jkanime/karin");

  await migrate();

  expect((await pc.read<Ficha>("/fichas/animeav1/karin")).episodios).toEqual(before);
  expect(await pc.seguimientos()).toMatchObject([{ lastEpisodio: before.at(-1) }]);
});

test("un Episodio que solo tiene jkanime sigue en la cola, con la Ficha de jkanime", async () => {
  const { pc } = await setUp(10);
  await pc.publish("animeav1/karin", upTo(11), "Chibi Vampire");
  await pc.pair("jkanime/karin", "animeav1/karin");

  const fichas = [
    { sitio: "animeav1", slug: "karin" },
    { sitio: "jkanime", slug: "karin" },
  ];
  expect(await pc.read<AnimeEnCola[]>("/descargas")).toMatchObject([
    { ...fichas[0], fichas, title: "Chibi Vampire", startEpisodio: 10 },
    { ...fichas[1], fichas, title: "Chibi Vampire", startEpisodio: 10 },
  ]);
  expect(await pc.cola()).toEqual(["animeav1/karin 10, 11", "jkanime/karin 12"]);
  expect(await pc.seguimientos()).toMatchObject([
    { lastEpisodio: { number: 12 }, recentEpisodios: [4, 5, 6, 7, 8, 9, 10, 11, 12] },
  ]);
});

test("si bajó de una Ficha en la que todavía no se había visto, queda en ella", async () => {
  const { pc, migrate } = await setUp(13);
  await migrate();
  await pc.publish("animeav1/karin", upTo(13));
  expect(await pc.cola()).toEqual(["animeav1/karin 13"]);

  await pc.finish("jkanime/karin", 13, "completed");

  expect(await pc.cola()).toEqual([]);
  expect((await pc.read<DescargaRegistrada[]>("/descargas/animeav1/karin")).at(-1)).toMatchObject({
    ...{ sitio: "jkanime", slug: "karin", number: 13 },
  });
  expect((await pc.read<Ficha>("/fichas/jkanime/karin")).episodios.at(-1)).toMatchObject({
    number: 13,
  });

  // Uno que no tiene ninguna no existe.
  const response = await pc.send("POST", "/descargas", {
    ...{ sitio: "jkanime", slug: "karin", number: 14, result: "completed", reason: null },
    ...{ videoServer: null, attempts: 1, sizeBytes: 1, startedAt: new Date().toISOString() },
  });
  expect(response.status).toBe(404);
});

test("el historial es el de las dos Fichas, y cada Descarga dice de cuál salió", async () => {
  const { pc, migrate } = await setUp();
  await pc.finish("jkanime/karin", 1, "completed");
  await pc.finish("jkanime/karin", 2, "failed");
  await migrate();
  await pc.finish("animeav1/karin", 2, "completed");

  for (const ficha of ["animeav1/karin", "jkanime/karin"]) {
    expect(await pc.read<DescargaRegistrada[]>(`/descargas/${ficha}`)).toMatchObject([
      { sitio: "jkanime", slug: "karin", number: 1, result: "completed" },
      { sitio: "animeav1", slug: "karin", number: 2, result: "completed" },
    ]);
    const enDispositivos = await pc.read<AnimeEnDispositivo[]>(`/descargas/${ficha}/dispositivos`);
    expect(enDispositivos[0]?.episodios.map(({ number, result }) => [number, result])).toEqual([
      [1, "completed"],
      [2, "completed"],
    ]);
  }
});

test("lo que se pide a mano cuenta lo que pasó en cualquiera de las dos Fichas", async () => {
  const { pc, migrate } = await setUp(13);
  await pc.finish("jkanime/karin", 1, "completed");
  await pc.finish("jkanime/karin", 2, "failed");
  // Se pidió antes de emparejar: sigue en la cola, una sola vez.
  await pc.ask("jkanime/karin", 3, "download");
  await migrate(11);

  expect(await pc.ask("animeav1/karin", 1, "download")).toBe(409);
  expect(await pc.ask("animeav1/karin", 1, "redownload")).toBe(204);
  expect(await pc.ask("animeav1/karin", 2, "retry")).toBe(204);
  expect(await pc.ask("animeav1/karin", 3, "download")).toBe(204);
  // AnimeAV1 no tiene el 12: se descarga de donde está.
  expect(await pc.ask("animeav1/karin", 12, "download")).toBe(204);
  expect(await pc.ask("animeav1/karin", 13, "download")).toBe(409);
  expect(await pc.cola()).toEqual(["animeav1/karin 1, 2, 3", "jkanime/karin 12"]);

  for (const number of [1, 2, 3]) await pc.finish("animeav1/karin", number, "completed");
  expect(await pc.cola()).toEqual(["jkanime/karin 12"]);
});

test("Descargar los que faltan aquí no pide lo que ya bajó de la otra Ficha", async () => {
  const { pc, migrate } = await setUp(9);
  await pc.send("PUT", "/dispositivo/descarga", { enabled: false });
  await pc.finish("jkanime/karin", 9, "completed");
  await migrate(11);
  expect(await pc.cola()).toEqual([]);

  await pc.askFaltan("jkanime/karin");

  expect(await pc.cola()).toEqual(["animeav1/karin 10, 11", "jkanime/karin 12"]);
});

test("dos Seguimientos del mismo Anime se unen, con el inicio del más antiguo y el historial de ambos", async () => {
  const { pc, migrate } = await setUp(5);
  const [{ createdAt }] = (await pc.seguimientos()) as [Seguimiento];
  await pc.publish("animeav1/karin", upTo(12));
  await pc.follow("animeav1/karin", 1);
  await pc.finish("jkanime/karin", 5, "completed");
  await pc.finish("animeav1/karin", 6, "completed");
  expect(await pc.seguimientos()).toHaveLength(2);

  await migrate();

  const seguimientos = await pc.seguimientos();
  expect(seguimientos).toHaveLength(1);
  expect(seguimientos).toMatchObject([{ sitio: "animeav1", startEpisodio: 5, createdAt }]);
  expect(await pc.cola()).toEqual(["animeav1/karin 7, 8, 9, 10, 11, 12"]);
});

test("cambiar el Episodio de inicio desde cualquier Ficha cambia el del Anime", async () => {
  const { pc, migrate } = await setUp(5);
  await migrate(13);

  const response = await pc.follow("animeav1/karin", 13);

  expect(await response.json()).toMatchObject({ sitio: "animeav1", startEpisodio: 13 });
  expect(await pc.seguimientos()).toMatchObject([{ startEpisodio: 13 }]);
  await pc.follow("jkanime/karin", 14);
  expect(await pc.seguimientos()).toMatchObject([{ startEpisodio: 14 }]);
});

test.each(["animeav1/karin", "jkanime/karin"])(
  "dejar de ver un Anime desde %s vale para todas sus Fichas",
  async (ficha) => {
    const { api, pc, migrate } = await setUp();
    const otro = await open(api);
    await otro.follow("jkanime/karin");
    await pc.publish("animeav1/karin", upTo(12));
    await pc.follow("animeav1/karin");
    await pc.ask("jkanime/karin", 1, "download");
    await migrate();

    await pc.unfollow(ficha);

    expect(await pc.seguimientos()).toEqual([]);
    expect(await pc.cola()).toEqual([]);
    expect(await otro.seguimientos()).toHaveLength(1);
  },
);

test("de un Anime emparejado la Revisión lee su Ficha de AnimeAV1, y conoce la de jkanime", async () => {
  const { pc, migrate } = await setUp();
  await pc.publish("jkanime/bleach", upTo(12), "Bleach");
  await pc.follow("jkanime/bleach");
  await migrate();
  const take = async () => {
    const response = await pc.send("POST", "/revision/lock");
    const { fichas } = (await response.json()) as RevisionLock;
    return (fichas ?? []).sort((a, b) => a.sitio.localeCompare(b.sitio));
  };

  expect(await take()).toMatchObject([
    {
      ...{ sitio: "animeav1", slug: "karin", alreadyRevised: false },
      respaldos: [
        { sitio: "jkanime", slug: "karin", listed: { count: 12 }, alreadyRevised: false },
      ],
    },
    { sitio: "jkanime", slug: "bleach", respaldos: [] },
  ]);

  // Leer la de jkanime no hace pasar por leída la de AnimeAV1.
  const leida = {
    title: "Karin",
    imageUrl: null,
    description: null,
    tipo: null,
    estado: null,
    episodios: [{ number: 13 }],
  };
  const listed = { count: 13, last: 13 };
  await pc.send("PUT", "/revision/fichas/jkanime/karin", { ...leida, listed });
  await pc.send("POST", "/revision/end", { result: "cancelled" });
  expect((await take())[0]).toMatchObject({
    alreadyRevised: false,
    respaldos: [{ listed, alreadyRevised: true }],
  });
});

test("lo que se detectó en jkanime con AnimeAV1 caído no es nuevo otra vez cuando AnimeAV1 lo tiene", async () => {
  const { pc, migrate } = await setUp();
  await migrate();
  await pc.publish("jkanime/karin", upTo(13));
  const [seguido] = await pc.seguimientos();
  expect(seguido?.lastEpisodio?.number).toBe(13);
  const antes = await pc.cola();
  expect(antes.join()).toContain("13");
  await pc.finish("jkanime/karin", 13, "completed");
  wait();

  // AnimeAV1 vuelve, y lo tiene todo.
  await pc.publish("animeav1/karin", upTo(13));

  expect((await pc.cola()).join()).not.toContain("13");
  const [despues] = await pc.seguimientos();
  expect(despues?.lastEpisodio).toEqual(seguido?.lastEpisodio);
  // El siguiente sí es nuevo.
  await pc.publish("animeav1/karin", upTo(14));
  expect((await pc.cola()).join()).toContain("14");
});
