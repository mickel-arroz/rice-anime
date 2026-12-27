import type {
  DescargaRegistrada,
  Ficha,
  FichasDeAnime,
  RevisionLock,
  Seguimiento,
} from "@rice-anime/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createTestApi } from "./testing.ts";
import { fichasSeguidas, open, type Pc, upTo, wait } from "./testing-fichas.ts";

// Solo la hora: la base y la API siguen funcionando de verdad.
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-24T10:00Z") }));
afterEach(() => void vi.useRealTimers());

test("el Usuario elige una Ficha aunque la numeración no cuadre, y solo le afecta a él", async () => {
  const api = await createTestApi();
  const [ana, luis] = [await open(api), await open(api)];
  await ana.publish("jkanime/karin", upTo(12));
  await ana.publish("animeav1/chibi-vampire", upTo(24), "Chibi Vampire");
  await ana.follow("jkanime/karin");
  await luis.follow("jkanime/karin");
  expect(await ana.pair("jkanime/karin", "animeav1/chibi-vampire")).toBe("unclear");

  expect(await ana.choose("jkanime/karin", "animeav1/chibi-vampire")).toBe(200);

  expect(await fichasSeguidas(ana)).toEqual([["animeav1/chibi-vampire", "jkanime/karin"]]);
  expect(await ana.seguimientos()).toMatchObject([{ title: "Chibi Vampire", startEpisodio: 1 }]);
  expect(await fichasSeguidas(luis)).toEqual([["jkanime/karin"]]);
});

/** Karin, seguido en jkanime y emparejado solo con AnimeAV1, con 12 Episodios en los dos. */
async function setUp({ startEpisodio = 1, last = 12 } = {}) {
  const api = await createTestApi();
  const pc = await open(api);
  await pc.publish("jkanime/karin", upTo(12));
  await pc.follow("jkanime/karin", startEpisodio);
  wait();
  await pc.publish("animeav1/karin", upTo(last), "Chibi Vampire");
  expect(await pc.pair("jkanime/karin", "animeav1/karin")).toBe("paired");
  wait();
  return { api, pc };
}

/** El estado de cada Sitio: "animeav1/karin paired", o "jkanime none" si no hay Ficha. */
const estados = async (pc: Pc, ficha: string) =>
  (await pc.fichas(ficha)).map(({ sitio, estado, ficha }) =>
    [ficha ? `${sitio}/${ficha.slug}` : sitio, estado].join(" "),
  );

test("al quitar una Ficha el Anime sigue con la otra, y solo para ese Usuario", async () => {
  const { api, pc } = await setUp({ startEpisodio: 5 });
  const otro = await open(api);
  await otro.follow("jkanime/karin", 3);
  const [{ createdAt }] = (await pc.seguimientos()) as [Seguimiento];

  expect(await pc.choose("animeav1/karin", "animeav1")).toBe(200);

  expect(await pc.seguimientos()).toMatchObject([
    {
      ...{ sitio: "jkanime", slug: "karin", title: "Karin", startEpisodio: 5, createdAt },
      fichas: [{ sitio: "jkanime", slug: "karin" }],
      isSoloEnRespaldo: true,
    },
  ]);
  expect(await fichasSeguidas(otro)).toEqual([["animeav1/karin", "jkanime/karin"]]);
});

test("si se seguía desde la Ficha que se quita, se sigue desde la otra con lo mismo", async () => {
  const { pc } = await setUp({ startEpisodio: 5 });
  const [{ createdAt }] = (await pc.seguimientos()) as [Seguimiento];

  await pc.choose("animeav1/karin", "jkanime");

  expect(await pc.seguimientos()).toMatchObject([
    { sitio: "animeav1", startEpisodio: 5, createdAt, isSoloEnRespaldo: false },
  ]);
  expect(await fichasSeguidas(pc)).toEqual([["animeav1/karin"]]);
});

test("lo automático no deshace lo que se decidió a mano, ni se vuelve a buscar", async () => {
  const { pc } = await setUp();
  await pc.choose("jkanime/karin", "animeav1");

  await pc.publish("jkanime/karin", upTo(13));
  expect(await pc.faltan()).toEqual([]);
  expect(await pc.pair("jkanime/karin", "animeav1/karin")).toBe("paired");
  expect(await fichasSeguidas(pc)).toEqual([["jkanime/karin"]]);

  // Tampoco si primero lo decidió, y después otro Usuario lo empareja.
  await pc.publish("jkanime/bleach", upTo(12), "Bleach");
  await pc.publish("animeav1/bleach", upTo(12), "Bleach");
  await pc.publish("animeav1/bleach-2", upTo(12), "Bleach 2");
  await pc.follow("jkanime/bleach");
  await pc.choose("jkanime/bleach", "animeav1/bleach-2");
  await pc.pair("jkanime/bleach", "animeav1/bleach");
  expect(await fichasSeguidas(pc)).toEqual([
    ["animeav1/bleach-2", "jkanime/bleach"],
    ["jkanime/karin"],
  ]);
});

test("un Anime nunca tiene dos Fichas del mismo Sitio", async () => {
  const { pc } = await setUp();
  await pc.publish("animeav1/karin-tv", upTo(12), "Karin TV");
  await pc.follow("animeav1/karin-tv", 2);

  await pc.choose("jkanime/karin", "animeav1/karin-tv");
  // Se seguían las dos: queda una, con el inicio del más antiguo.
  expect(await fichasSeguidas(pc)).toEqual([["animeav1/karin-tv", "jkanime/karin"]]);
  expect(await pc.seguimientos()).toMatchObject([{ startEpisodio: 1 }]);

  // Una que ya es de otro Anime lo deja, y ese sigue con lo que le queda.
  await pc.publish("jkanime/bleach", upTo(12), "Bleach");
  await pc.follow("jkanime/bleach", 7);
  wait();
  await pc.choose("jkanime/bleach", "animeav1/karin-tv");
  expect(await fichasSeguidas(pc)).toEqual([
    ["animeav1/karin-tv", "jkanime/bleach"],
    ["jkanime/karin"],
  ]);
  expect(await pc.seguimientos()).toMatchObject([{ startEpisodio: 7 }, { startEpisodio: 1 }]);
});

test("no se puede dejar un Anime sin ninguna Ficha, ni elegir una que no está en el Catálogo", async () => {
  const { pc } = await setUp();
  await pc.publish("jkanime/bleach", upTo(12), "Bleach");

  expect(await pc.choose("jkanime/bleach", "jkanime")).toBe(409);
  expect(await pc.choose("jkanime/bleach", "jkanime/karin")).toBe(409);
  expect(await pc.choose("jkanime/bleach", "animeav1/no-existe")).toBe(404);
  expect(await pc.choose("jkanime/no-existe", "animeav1/karin")).toBe(404);
  expect(await pc.choose("jkanime/bleach", "otro/karin")).toBe(400);
  expect(await fichasSeguidas(pc)).toEqual([["animeav1/karin", "jkanime/karin"]]);
});

test("si la Ficha elegida no llega al Episodio de inicio, no se guarda nada hasta elegir otro", async () => {
  const { pc } = await setUp({ startEpisodio: 12 });
  await pc.publish("animeav1/karin-2", upTo(6), "Karin 2");

  expect(await pc.choose("jkanime/karin", "animeav1/karin-2")).toBe(409);
  expect(await pc.choose("jkanime/karin", "animeav1/karin-2", 8)).toBe(400);
  expect(await fichasSeguidas(pc)).toEqual([["animeav1/karin", "jkanime/karin"]]);

  expect(await pc.choose("jkanime/karin", "animeav1/karin-2", 6)).toBe(200);
  expect(await fichasSeguidas(pc)).toEqual([["animeav1/karin-2", "jkanime/karin"]]);
  expect(await pc.seguimientos()).toMatchObject([{ startEpisodio: 6 }]);
});

test("cada Sitio dice qué Ficha hay y por qué, o por qué no hay ninguna", async () => {
  const { pc } = await setUp();
  await pc.publish("jkanime/karin-tv", upTo(24), "Karin TV");
  for (const slug of ["bleach", "toriko", "naruto"]) {
    await pc.publish(`jkanime/${slug}`, upTo(1), slug);
  }
  await pc.search("jkanime/toriko", "none");
  await pc.search("jkanime/naruto", "unclear");
  expect(await estados(pc, "jkanime/bleach")).toEqual(["animeav1 pending", "jkanime/bleach own"]);
  expect(await estados(pc, "jkanime/toriko")).toEqual(["animeav1 missing", "jkanime/toriko own"]);
  expect(await estados(pc, "jkanime/naruto")).toEqual(["animeav1 unclear", "jkanime/naruto own"]);

  const paired = ["animeav1/karin paired", "jkanime/karin paired"];
  expect(await estados(pc, "jkanime/karin")).toEqual(paired);
  expect(await estados(pc, "animeav1/karin")).toEqual(paired);
  await pc.choose("animeav1/karin", "jkanime/karin-tv");
  const chosen = ["animeav1/karin own", "jkanime/karin-tv chosen"];
  expect(await estados(pc, "animeav1/karin")).toEqual(chosen);
  expect(await estados(pc, "jkanime/karin-tv")).toEqual(chosen);
  await pc.choose("animeav1/karin", "jkanime");
  expect(await estados(pc, "animeav1/karin")).toEqual(["animeav1/karin own", "jkanime none"]);

  expect((await pc.fichas("jkanime/karin-tv"))[1]).toEqual({
    sitio: "jkanime",
    estado: "own",
    ficha: {
      ...{ slug: "karin-tv", title: "Karin TV", imageUrl: null },
      episodios: { first: 1, last: 24, lastDetectedAt: "2026-12-24T13:00:00.000Z" },
      isListed: true,
    },
  });
  expect((await pc.send("GET", "/fichas/jkanime/no-existe/anime")).status).toBe(404);
});

test("los Episodios de un Anime son los de todas sus Fichas, con la fecha más antigua de cada número", async () => {
  const { pc } = await setUp({ last: 11 });
  await pc.publish("animeav1/karin", [14], "Chibi Vampire");

  for (const ficha of ["animeav1/karin", "jkanime/karin"]) {
    const response = await pc.send("GET", `/fichas/${ficha}/anime`);
    const { episodios } = (await response.json()) as FichasDeAnime;
    expect(episodios.map(({ number }) => number)).toEqual([...upTo(12), 14]);
    const [primero, ultimo] = [episodios.at(0), episodios.at(-1)].map((one) => one?.detectedAt);
    // El 1 se detectó en jkanime una hora antes que en AnimeAV1.
    expect([primero, ultimo]).toEqual(["2026-12-24T11:00:00.000Z", "2026-12-24T13:00:00.000Z"]);
  }
});

test("de una búsqueda que no la encontró, dice si ya toca buscar otra vez", async () => {
  const pc = await open(await createTestApi());
  await pc.publish("jkanime/karin", upTo(12));
  await pc.search("jkanime/karin", "none");
  expect((await pc.fichas("jkanime/karin"))[0]).toEqual({
    ...{ sitio: "animeav1", estado: "missing", ficha: null },
  });

  await pc.publish("jkanime/karin", upTo(13));
  expect((await pc.fichas("jkanime/karin"))[0]).toEqual({
    ...{ sitio: "animeav1", estado: "missing", isOutdated: true, ficha: null },
  });
});

test("lo que ya bajó de la Ficha que se quita no se repite solo, y se puede volver a descargar", async () => {
  const { pc } = await setUp({ startEpisodio: 8, last: 10 });
  await pc.finish("animeav1/karin", 8, "completed");
  await pc.finish("animeav1/karin", 9, "cancelled");
  await pc.finish("jkanime/karin", 11, "completed");
  expect(await pc.cola()).toEqual(["animeav1/karin 10", "jkanime/karin 12"]);

  await pc.choose("jkanime/karin", "animeav1");

  expect(await pc.cola()).toEqual(["jkanime/karin 10, 12"]);
  expect(await pc.read<DescargaRegistrada[]>("/descargas/jkanime/karin")).toMatchObject([
    { sitio: "animeav1", number: 8, result: "completed" },
    { sitio: "animeav1", number: 9, result: "cancelled" },
    { sitio: "jkanime", number: 11, result: "completed" },
  ]);
  wait();
  expect(await pc.ask("jkanime/karin", 8, "redownload")).toBe(204);
  expect(await pc.cola()).toEqual(["jkanime/karin 8, 10, 12"]);
  // La que se quitó ya no sabe nada: si es otro Anime, empieza de cero.
  expect(await pc.read("/descargas/animeav1/karin")).toEqual([]);
});

test("una Descarga que empezó antes de quitar su Ficha cuenta para el Anime, aunque se registre después", async () => {
  const { pc } = await setUp({ startEpisodio: 12 });
  const startedAt = new Date().toISOString();
  wait();
  await pc.choose("jkanime/karin", "animeav1");
  await pc.send("POST", "/descargas", {
    ...{ sitio: "animeav1", slug: "karin", number: 12, result: "completed", reason: null },
    ...{ videoServer: null, attempts: 1, sizeBytes: null, startedAt },
  });

  expect(await pc.cola()).toEqual([]);
});

test("lo mismo si llega con otras, que cuentan cada una para su Anime", async () => {
  const { pc } = await setUp({ startEpisodio: 11 });
  const before = new Date().toISOString();
  wait();
  await pc.choose("jkanime/karin", "animeav1");
  wait();
  const comun = {
    ...{ result: "completed", reason: null, videoServer: null, attempts: 1, sizeBytes: null },
  };
  const response = await pc.send("POST", "/descargas/terminadas", [
    { ...comun, sitio: "animeav1", slug: "karin", number: 12, startedAt: before },
    { ...comun, sitio: "animeav1", slug: "karin", number: 1, startedAt: new Date().toISOString() },
  ]);

  expect(await response.json()).toEqual({ unknown: [] });
  expect(await pc.read("/descargas/jkanime/karin")).toMatchObject([
    { sitio: "animeav1", number: 12 },
  ]);
  expect(await pc.read("/descargas/animeav1/karin")).toMatchObject([{ number: 1 }]);
});

test("un video que ya estaba en el disco no dice de qué Ficha es: cuenta para la que tiene ese Episodio", async () => {
  const { pc } = await setUp({ last: 11 });
  const comun = {
    ...{ sitio: "animeav1", slug: "karin", result: "completed", reason: "already-on-disk" },
    ...{ videoServer: null, attempts: 1, sizeBytes: 1000, startedAt: new Date().toISOString() },
  };
  await pc.send("POST", "/descargas/terminadas", [
    { ...comun, number: 11 },
    { ...comun, number: 12 },
  ]);

  expect(await pc.read("/descargas/animeav1/karin")).toMatchObject([
    { sitio: "animeav1", number: 11 },
    { sitio: "jkanime", number: 12 },
  ]);
  // La otra no gana un Episodio que nadie ha visto en ella.
  const [animeav1] = await pc.fichas("animeav1/karin");
  expect(animeav1?.ficha?.episodios?.last).toBe(11);
});

test("al quitar o cambiar una Ficha no entra en la cola nada que ya se conocía", async () => {
  const api = await createTestApi();
  const pc = await open(api);
  await pc.publish("jkanime/karin", upTo(5));
  await pc.follow("jkanime/karin");
  wait();
  // Empieza a descargar ahora: lo publicado antes no le toca.
  await pc.send("PUT", "/dispositivo/descarga", { enabled: false });
  await pc.send("PUT", "/dispositivo/descarga", { enabled: true });
  wait();
  await pc.publish("animeav1/karin", upTo(5));
  await pc.pair("jkanime/karin", "animeav1/karin");
  expect(await pc.cola()).toEqual([]);

  await pc.publish("jkanime/karin-tv", upTo(5), "Karin TV");
  await pc.choose("animeav1/karin", "jkanime/karin-tv");
  expect(await pc.cola()).toEqual([]);
  wait();
  await pc.choose("animeav1/karin", "jkanime");
  expect(await pc.cola()).toEqual([]);
  // Lo que salga después sí es nuevo, aunque la que se quitó ya lo tuviera.
  wait();
  await pc.publish("jkanime/karin", upTo(9));
  wait();
  await pc.publish("animeav1/karin", upTo(6));
  expect(await pc.cola()).toEqual(["animeav1/karin 6"]);
  const { episodios } = await pc.read<Ficha>("/fichas/animeav1/karin");
  expect(episodios.at(-1)?.detectedAt).toBe(new Date().toISOString());
});

test("lo que se pidió desde la Ficha que se quita se descarga de la otra, si lo tiene", async () => {
  const { pc } = await setUp({ startEpisodio: 13, last: 14 });
  await pc.finish("animeav1/karin", 13, "cancelled");
  await pc.finish("animeav1/karin", 14, "cancelled");
  await pc.ask("animeav1/karin", 3, "download");
  await pc.ask("animeav1/karin", 14, "retry");

  await pc.choose("jkanime/karin", "animeav1");

  expect(await pc.cola()).toEqual(["jkanime/karin 3"]);
});

test("la Revisión lee la Ficha con la que cada Usuario ve su Anime, sin decir de quién es", async () => {
  const { api, pc } = await setUp();
  const otro = await open(api);
  await otro.follow("jkanime/karin");
  await pc.choose("jkanime/karin", "animeav1");

  const response = await pc.send("POST", "/revision/lock");

  const { fichas } = (await response.json()) as RevisionLock;
  expect(fichas?.map(({ sitio, slug }) => `${sitio}/${slug}`).sort()).toEqual([
    "animeav1/karin",
    "jkanime/karin",
  ]);
});

test("el Seguimiento dice qué Fichas se quitaron y cuándo, hasta que se vuelven a elegir", async () => {
  const { pc } = await setUp();
  await pc.publish("jkanime/karin-tv", upTo(12), "Karin TV");
  const removedAt = new Date().toISOString();
  await pc.choose("animeav1/karin", "jkanime/karin-tv");
  wait();
  const anteriores = [{ sitio: "jkanime", slug: "karin", removedAt }];
  expect(await pc.seguimientos()).toMatchObject([{ anteriores }]);

  // También si después se cambia la otra.
  await pc.publish("animeav1/karin-tv", upTo(12), "Karin TV");
  await pc.choose("jkanime/karin-tv", "animeav1/karin-tv");
  expect((await pc.seguimientos())[0]?.anteriores).toEqual([
    { sitio: "animeav1", slug: "karin", removedAt: new Date().toISOString() },
    ...anteriores,
  ]);
  await pc.choose("animeav1/karin-tv", "jkanime/karin");
  expect((await pc.seguimientos())[0]?.anteriores?.map(({ slug }) => slug)).toEqual([
    "karin",
    "karin-tv",
  ]);
});

test("de una Ficha cuya lista nunca se leyó, lo dice: sus Episodios son sueltos", async () => {
  const pc = await open(await createTestApi());
  const suelto = {
    title: "Karin",
    imageUrl: null,
    description: null,
    tipo: null,
    estado: null,
    episodios: [{ number: 12 }],
  };
  await pc.send("PUT", "/fichas/animeav1/karin", suelto);

  const [enAnimeAV1] = await pc.fichas("animeav1/karin");

  expect(enAnimeAV1?.ficha).toMatchObject({ isListed: false, episodios: { first: 12, last: 12 } });
});

test("con AnimeAV1 caído, la Revisión tiene la Ficha de jkanime de cada Usuario", async () => {
  const { api, pc } = await setUp();
  const otro = await open(api);
  await otro.follow("animeav1/karin");
  await pc.publish("jkanime/karin-tv", upTo(12));
  await pc.choose("animeav1/karin", "jkanime/karin-tv");

  const response = await pc.send("POST", "/revision/lock");

  const { fichas } = (await response.json()) as RevisionLock;
  expect(fichas).toHaveLength(1);
  expect(fichas?.[0]).toMatchObject({ sitio: "animeav1", slug: "karin" });
  expect(fichas?.[0]?.respaldos.map(({ slug }) => slug).sort()).toEqual(["karin", "karin-tv"]);
});
