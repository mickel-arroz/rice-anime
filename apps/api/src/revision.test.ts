import { randomUUID } from "node:crypto";
import type {
  Ficha,
  ListedEpisodios,
  RevisionEnd,
  RevisionLock,
  RevisionStatus,
  Seguimiento,
  UltimoAgregado,
} from "@rice-anime/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createTestApi } from "./testing.ts";

const minute = 60_000;
const hour = 60 * minute;
const start = Date.parse("2026-12-23T10:00:00.000Z");
const at = (ms: number) => new Date(start + ms).toISOString();

// Solo la hora: la base y la API siguen funcionando de verdad.
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: start }));
afterEach(() => void vi.useRealTimers());
const wait = (ms: number) => vi.setSystemTime(Date.now() + ms);

type TestApi = Awaited<ReturnType<typeof createTestApi>>;

/** Un Dispositivo con sesión. Por defecto, cada uno es de otro Usuario. */
async function open(
  api: TestApi,
  { email = `${randomUUID()}@example.com`, id = randomUUID() } = {},
) {
  const { token, userId } = await api.seedSession({ email });
  const send = (method: string, path: string, body?: unknown) =>
    api.requestAs(token, path, {
      method,
      headers: { "x-dispositivo-id": id },
      body: JSON.stringify(body),
    });
  const read = async <T>(response: Response) => {
    expect(response.status).toBe(200);
    return (await response.json()) as T;
  };
  const anime = (slug: string, numbers: number[], listed?: ListedEpisodios) => ({
    title: slug,
    imageUrl: null,
    description: null,
    tipo: null,
    estado: null,
    episodios: numbers.map((number) => ({ number })),
    listed,
  });
  const uploadUltimos = async (ultimos: unknown) =>
    (await send("PUT", "/revision/inicio", { ultimos, nuevos: [] })).status;
  const end = (result: RevisionEnd["result"]) => send("POST", "/revision/end", { result });
  return {
    id,
    email,
    userId,
    send,
    follow: async (slug: string) => {
      await send("PUT", `/fichas/jkanime/${slug}`, anime(slug, [1]));
      expect(
        (await send("PUT", `/seguimientos/jkanime/${slug}`, { startEpisodio: 1 })).status,
      ).toBe(200);
    },
    detail: async (slug: string) => read<Ficha>(await send("GET", `/fichas/jkanime/${slug}`)),
    status: async () => read<RevisionStatus>(await send("GET", "/revision")),
    take: async () => read<RevisionLock>(await send("POST", "/revision/lock")),
    /** Lo que hace "Revisar ahora". */
    takeNow: async () => read<RevisionLock>(await send("POST", "/revision/lock/manual")),
    upload: async (slug: string, numbers: number[], listed?: ListedEpisodios) =>
      (await send("PUT", `/revision/fichas/jkanime/${slug}`, anime(slug, numbers, listed))).status,
    uploadUltimos,
    ultimos: async () => read<UltimoAgregado[]>(await send("GET", "/ultimos-agregados")),
    seguimientos: async () => read<Seguimiento[]>(await send("GET", "/seguimientos")),
    end,
    /** Lo mínimo de una Revisión completada. */
    complete: async () => {
      expect(await uploadUltimos([ultimo("toriko", 1)])).toBe(204);
      return end("completed");
    },
  };
}

test("sin ninguna Revisión previa se puede revisar ya, y completarla mueve la fecha", async () => {
  const pc = await open(await createTestApi());
  const never = {
    now: at(0),
    lastCompletedAt: null,
    nextAt: null,
    manualAt: null,
    ultimosAt: null,
    running: null,
  };
  expect(await pc.status()).toEqual(never);

  // Sin ningún Seguimiento también se concede, con la lista vacía.
  expect(await pc.take()).toEqual({ status: { ...never, running: "here" }, fichas: [] });
  wait(5 * minute);
  const ended = await pc.complete();

  expect(ended.status).toBe(200);
  const status = {
    now: at(5 * minute),
    lastCompletedAt: at(5 * minute),
    nextAt: at(4 * hour + 5 * minute),
    manualAt: at(20 * minute),
    ultimosAt: at(5 * minute),
    running: null,
  };
  expect(await ended.json()).toEqual(status);
  expect(await pc.status()).toEqual(status);
});

test("tras una Revisión completada, nadie toma el candado hasta que pasan 4 horas", async () => {
  const api = await createTestApi();
  const [ana, beto] = [await open(api), await open(api)];
  await ana.take();
  await ana.complete();

  wait(4 * hour - 1);
  expect((await ana.take()).fichas).toBeNull();
  expect((await beto.take()).fichas).toBeNull();
  wait(1);
  expect((await beto.take()).fichas).toEqual([]);
});

test("a mano se puede antes de las 4 horas, si pasaron 15 minutos desde la última de cualquiera", async () => {
  const api = await createTestApi();
  const [ana, beto] = [await open(api), await open(api)];
  await ana.take();
  await ana.complete();

  wait(15 * minute - 1);
  expect(await beto.takeNow()).toMatchObject({
    status: { manualAt: at(15 * minute), running: null },
    fichas: null,
  });
  expect((await ana.takeNow()).fichas).toBeNull();
  wait(1);
  // Las automáticas siguen esperando.
  expect((await beto.take()).fichas).toBeNull();
  expect((await beto.takeNow()).fichas).toEqual([]);
});

test("la primera de todas también se puede pedir a mano", async () => {
  const pc = await open(await createTestApi());

  expect((await pc.takeNow()).fichas).toEqual([]);
});

test("completar una pedida a mano reinicia las 4 horas y los 15 minutos, y cancelarla no", async () => {
  const pc = await open(await createTestApi());
  await pc.take();
  await pc.complete();
  wait(hour);

  await pc.takeNow();
  const cancelled = await (await pc.end("cancelled")).json();
  expect(cancelled).toMatchObject({ lastCompletedAt: at(0), nextAt: at(4 * hour) });
  // No hay que esperar otra vez los 15 minutos.
  expect((await pc.takeNow()).fichas).toEqual([]);
  const completed = await (await pc.complete()).json();

  expect(completed).toMatchObject({
    lastCompletedAt: at(hour),
    nextAt: at(5 * hour),
    manualAt: at(hour + 15 * minute),
  });
});

test("a mano tampoco se puede mientras otro Dispositivo revisa, y lo dice", async () => {
  const api = await createTestApi();
  const [ana, beto] = [await open(api), await open(api)];
  await ana.takeNow();

  expect(await beto.takeNow()).toMatchObject({ status: { running: "elsewhere" }, fichas: null });
  expect((await ana.status()).running).toBe("here");
});

test("a mano se leen también los Animes que leyó hace poco una Revisión completada", async () => {
  const api = await createTestApi();
  const pc = await open(api);
  for (const slug of ["bleach", "karin"]) await pc.follow(slug);
  const revised = async () =>
    (await pc.takeNow()).fichas
      ?.filter(({ alreadyRevised }) => alreadyRevised)
      .map(({ slug }) => slug);
  await pc.take();
  for (const slug of ["bleach", "karin"]) await pc.upload(slug, [], { count: 1, last: 1 });
  await pc.complete();
  wait(15 * minute);

  expect(await revised()).toEqual([]);
  // Si se cancela, la que la retoma no repite lo que esta ya leyó.
  await pc.upload("karin", [], { count: 1, last: 1 });
  await pc.end("cancelled");
  expect(await revised()).toEqual(["karin"]);
});

test("mientras un Dispositivo revisa, a los demás se les niega, sin decir cuál es", async () => {
  const api = await createTestApi();
  const [ana, beto] = [await open(api), await open(api)];
  await ana.follow("karin");
  await ana.take();

  const denied = await beto.take();

  expect(denied).toEqual({
    status: {
      now: at(0),
      lastCompletedAt: null,
      nextAt: null,
      manualAt: null,
      ultimosAt: null,
      running: "elsewhere",
    },
    fichas: null,
  });
  expect((await beto.status()).running).toBe("elsewhere");
  expect((await ana.status()).running).toBe("here");
  // Tampoco se le vuelve a conceder a quien ya lo tiene.
  expect(await ana.take()).toMatchObject({ status: { running: "here" }, fichas: null });
});

test("si varios lo piden a la vez, lo toma uno solo", async () => {
  const api = await createTestApi();
  const pcs = await Promise.all(Array.from({ length: 6 }, () => open(api)));

  // La primera vez aún no hay registro; la segunda, sí.
  for (let round = 0; round < 2; round++) {
    const locks = await Promise.all(pcs.map((pc) => pc.take()));
    expect(locks.filter(({ fichas }) => fichas !== null)).toHaveLength(1);
    wait(30 * minute);
  }
});

test("un candado abandonado expira a los 30 minutos, y quien lo perdió ya no puede nada", async () => {
  const api = await createTestApi();
  const [ana, beto] = [await open(api), await open(api)];
  await ana.take();

  wait(30 * minute - 1);
  expect((await beto.take()).fichas).toBeNull();
  wait(1);
  expect((await beto.status()).running).toBeNull();
  // Expirado, ya no sirve aunque nadie lo haya tomado.
  expect(await ana.upload("karin", [1])).toBe(409);
  expect((await ana.end("completed")).status).toBe(409);
  expect((await beto.take()).fichas).toEqual([]);

  expect(await ana.upload("karin", [1])).toBe(409);
  expect((await ana.end("completed")).status).toBe(409);
  expect((await ana.end("cancelled")).status).toBe(409);
  expect((await ana.send("GET", "/fichas/jkanime/karin")).status).toBe(404);
  expect(await beto.status()).toMatchObject({ running: "here", lastCompletedAt: null });
});

test("cada parte que se sube renueva el candado, así que una Revisión larga no lo pierde", async () => {
  const api = await createTestApi();
  const [ana, beto] = [await open(api), await open(api)];
  await ana.take();
  for (let i = 0; i < 3; i++) {
    wait(25 * minute);
    expect(await ana.upload("karin", [i + 1])).toBe(204);
  }

  wait(29 * minute);
  expect((await beto.take()).fichas).toBeNull();
  // Si se apaga, los 30 minutos cuentan desde lo último que subió.
  wait(minute);
  expect((await beto.take()).fichas).toEqual([]);
});

test("solo el dueño sube y termina: el Dispositivo se conoce por su Usuario y su id", async () => {
  const api = await createTestApi();
  const ana = await open(api);
  const others = [
    await open(api),
    // La misma computadora con la sesión de otro Usuario, y otra computadora del mismo Usuario.
    await open(api, { id: ana.id }),
    await open(api, { email: ana.email }),
  ];
  await ana.take();

  for (const other of others) {
    expect((await other.status()).running).toBe("elsewhere");
    expect(await other.upload("karin", [1])).toBe(409);
    expect((await other.end("completed")).status).toBe(409);
    expect((await other.end("cancelled")).status).toBe(409);
  }
  expect((await ana.send("GET", "/fichas/jkanime/karin")).status).toBe(404);
  expect((await ana.complete()).status).toBe(200);
});

test("cancelar suelta el candado sin mover la fecha, y otro puede revisar enseguida", async () => {
  const api = await createTestApi();
  const [ana, beto] = [await open(api), await open(api)];
  await ana.take();
  await ana.complete();
  wait(5 * hour);
  await ana.take();

  const cancelled = await ana.end("cancelled");

  expect(await cancelled.json()).toEqual({
    now: at(5 * hour),
    lastCompletedAt: at(0),
    nextAt: at(4 * hour),
    manualAt: at(15 * minute),
    ultimosAt: at(0),
    running: null,
  });
  expect((await beto.take()).fichas).toEqual([]);
});

test("al tomarlo llegan los Animes con algún Seguimiento, una vez cada uno y sin decir de quién", async () => {
  const api = await createTestApi();
  const [ana, beto, carla] = [await open(api), await open(api), await open(api)];
  await ana.follow("karin");
  await ana.follow("bleach");
  await beto.follow("karin");
  await beto.follow("toriko");
  await beto.send("DELETE", "/seguimientos/jkanime/toriko");

  const lock = await carla.take();

  const pending = { listed: null, expected: null, respaldos: [], alreadyRevised: false };
  expect(lock.fichas?.sort((a, b) => a.slug.localeCompare(b.slug))).toEqual([
    { sitio: "jkanime", slug: "bleach", ...pending },
    { sitio: "jkanime", slug: "karin", ...pending },
  ]);
  for (const { userId, email, id } of [ana, beto]) {
    for (const secret of [userId, email, id]) expect(JSON.stringify(lock)).not.toContain(secret);
  }
});

test("lo que se sube llega al Catálogo de todos, y la siguiente Revisión sabe hasta dónde se leyó", async () => {
  const api = await createTestApi();
  const [ana, beto] = [await open(api), await open(api)];
  await beto.follow("karin");
  await ana.take();

  expect(await ana.upload("karin", [2, 3])).toBe(204);
  expect(await ana.upload("karin", [4], { count: 3, last: 4 })).toBe(204);
  await ana.complete();

  const { episodios, listed } = await beto.detail("karin");
  expect(episodios.map(({ number }) => number)).toEqual([1, 2, 3, 4]);
  // jkanime quitó uno: su lista es más corta que la del Catálogo.
  expect(listed).toEqual({ count: 3, last: 4 });
  wait(4 * hour);
  expect((await beto.take()).fichas).toEqual([
    {
      ...{ sitio: "jkanime", slug: "karin", listed: { count: 3, last: 4 } },
      ...{ expected: null, alreadyRevised: false, respaldos: [] },
    },
  ]);
});

test("la lista trae las Fichas de los dos Sitios, y tampoco dice quién sigue cuál", async () => {
  const api = await createTestApi();
  const [ana, beto, carla] = [await open(api), await open(api), await open(api)];
  await ana.follow("karin");
  // El mismo Anime, desde el otro Sitio.
  for (const slug of ["karin", "bleach"]) {
    const leida = {
      title: slug,
      imageUrl: null,
      description: null,
      tipo: null,
      estado: null,
      episodios: [{ number: 1 }],
    };
    await beto.send("PUT", `/fichas/animeav1/${slug}`, leida);
    await beto.send("PUT", `/seguimientos/animeav1/${slug}`, { startEpisodio: 1 });
  }

  const { fichas } = await carla.take();

  expect(fichas?.map(({ sitio, slug }) => `${sitio}/${slug}`).sort()).toEqual([
    "animeav1/bleach",
    "animeav1/karin",
    "jkanime/karin",
  ]);
  for (const { userId, email, id } of [ana, beto]) {
    for (const secret of [userId, email, id]) expect(JSON.stringify(fichas)).not.toContain(secret);
  }
});

test("guarda la fecha prevista del siguiente Episodio, y solo la cambia quien la sabe", async () => {
  const api = await createTestApi();
  const ana = await open(api);
  const upload = (changes: object) =>
    ana.send("PUT", "/revision/fichas/animeav1/karin", {
      ...{
        title: "Karin",
        imageUrl: null,
        description: null,
        tipo: null,
        estado: null,
        episodios: [{ number: 1 }],
      },
      ...changes,
    });
  /** La que recibe quien revisa después. */
  const nextExpected = async () => {
    await ana.end("cancelled");
    return (await ana.take()).fichas?.[0]?.expected;
  };
  await ana.take();
  await upload({});
  await ana.send("PUT", "/seguimientos/animeav1/karin", { startEpisodio: 1 });
  expect(await nextExpected()).toBeNull();

  const expected = { number: 2, at: "2026-12-30T16:13:55.571Z" };
  expect((await upload({ expected })).status).toBe(204);
  expect(await nextExpected()).toEqual(expected);

  // No se pudo saber, o solo la mencionaron los Últimos agregados: sigue la que había.
  await upload({});
  await ana.uploadUltimos([ultimo("karin", 2, { sitio: "animeav1", imageUrl: null })]);
  expect(await nextExpected()).toEqual(expected);

  // El Anime terminó.
  await upload({ expected: null });
  expect(await nextExpected()).toBeNull();
});

const ultimo = (slug: string, number: number, changes: Partial<UltimoAgregado> = {}) => ({
  sitio: "jkanime",
  slug,
  number,
  title: slug.toUpperCase(),
  imageUrl: `https://cdn.jkdesa.com/assets/images/animes/video/image/${slug}-${number}.jpg`,
  ...changes,
});

test("los Últimos agregados se guardan en su orden, y los ve cualquier Usuario", async () => {
  const api = await createTestApi();
  const [ana, beto] = [await open(api), await open(api)];
  expect(await beto.ultimos()).toEqual([]);
  await ana.take();
  const ultimos = [
    ultimo("toriko", 9),
    ultimo("bleach", 6.5),
    ultimo("karin", 12, { imageUrl: null }),
    ultimo("bleach", 6),
  ];

  expect(await ana.uploadUltimos(ultimos)).toBe(204);

  // Ya se ven, aunque la Revisión no haya terminado.
  expect(await beto.ultimos()).toEqual(ultimos);
});

test("cada lista de Últimos agregados reemplaza a la anterior, y el Catálogo conserva todo", async () => {
  const api = await createTestApi();
  const ana = await open(api);
  await ana.take();
  await ana.uploadUltimos([ultimo("toriko", 9), ultimo("bleach", 6), ultimo("karin", 12)]);

  await ana.uploadUltimos([ultimo("bleach", 7), ultimo("toriko", 9)]);

  expect((await ana.ultimos()).map(({ slug, number }) => [slug, number])).toEqual([
    ["bleach", 7],
    ["toriko", 9],
  ]);
  const { episodios, ...bleach } = await ana.detail("bleach");
  expect(bleach).toEqual({
    sitio: "jkanime",
    slug: "bleach",
    title: "BLEACH",
    // La imagen de la lista es la de un Episodio: no es su portada.
    imageUrl: null,
    description: null,
    updatedAt: at(0),
    expected: null,
    // Conocer un par de Episodios no es haber leído su lista.
    listed: null,
  });
  expect(episodios).toEqual([
    { number: 6, detectedAt: at(0) },
    { number: 7, detectedAt: at(0) },
  ]);
  expect((await ana.detail("karin")).episodios).toHaveLength(1);
});

test("los Últimos agregados no estropean un Anime que ya se había leído", async () => {
  const api = await createTestApi();
  const ana = await open(api);
  const imageUrl = "https://cdn.jkdesa.com/assets/images/animes/image/karin.jpg";
  const listed = { count: 10, last: 10 };
  await ana.send("PUT", "/fichas/jkanime/karin", {
    title: "Karin",
    imageUrl,
    description: "Una vampira.",
    tipo: null,
    estado: null,
    episodios: [{ number: 10 }],
    listed,
  });
  await ana.send("PUT", "/seguimientos/jkanime/karin", { startEpisodio: 10 });
  wait(minute);
  await ana.take();

  await ana.uploadUltimos([ultimo("karin", 13), ultimo("karin", 10)]);

  const { episodios, ...karin } = await ana.detail("karin");
  expect(karin).toMatchObject({ title: "Karin", imageUrl, description: "Una vampira.", listed });
  expect(episodios.map(({ number, detectedAt }) => [number, detectedAt])).toEqual([
    [10, at(0)],
    [13, at(minute)],
  ]);
  // Quien lo sigue ya sabe del 13, aunque falten el 11 y el 12.
  expect(await ana.seguimientos()).toMatchObject([
    { lastEpisodio: { number: 13 }, recentEpisodios: [10, 13] },
  ]);
  // La Revisión sigue leyendo desde donde iba la lista, y no lo da por revisado.
  await ana.end("cancelled");
  expect((await ana.take()).fichas).toEqual([
    {
      sitio: "jkanime",
      slug: "karin",
      listed,
      expected: null,
      respaldos: [],
      alreadyRevised: false,
    },
  ]);
});

test("los Últimos agregados solo los sube quien tiene el candado, y con eso lo renueva", async () => {
  const api = await createTestApi();
  const [ana, beto] = [await open(api), await open(api)];
  await ana.take();
  await ana.uploadUltimos([ultimo("karin", 12)]);

  expect(await beto.uploadUltimos([ultimo("bleach", 1)])).toBe(409);
  expect(await ana.ultimos()).toEqual([ultimo("karin", 12)]);
  wait(25 * minute);
  expect(await ana.uploadUltimos([ultimo("karin", 13)])).toBe(204);
  wait(25 * minute);
  expect((await beto.take()).fichas).toBeNull();

  wait(5 * minute);
  expect(await ana.uploadUltimos([ultimo("karin", 14)])).toBe(409);
  expect(await ana.ultimos()).toEqual([ultimo("karin", 13)]);
});

test("al volver AnimeAV1 su lista reemplaza a la de jkanime sin el candado, y no al revés", async () => {
  const api = await createTestApi();
  const [ana, beto] = [await open(api), await open(api)];
  const late = async (ultimos: unknown) =>
    (await beto.send("PUT", "/ultimos-agregados", ultimos)).status;
  const enAnimeav1 = (number: number) =>
    ultimo("karin", number, { sitio: "animeav1", imageUrl: null });
  // Sin ninguna Revisión no hay nada que reemplazar.
  expect(await late([enAnimeav1(12)])).toBe(409);
  await ana.take();
  await ana.uploadUltimos([ultimo("bleach", 6)]);
  // Mientras alguien revisa, la lista es suya.
  expect(await late([enAnimeav1(12)])).toBe(409);
  await ana.end("completed");
  wait(minute);

  expect(await late([ultimo("toriko", 1)])).toBe(409);
  expect(await late([enAnimeav1(12)])).toBe(204);
  expect(await ana.ultimos()).toEqual([enAnimeav1(12)]);
  // Los demás se enteran de que hay otra lista, y no cambia cuándo toca revisar.
  expect(await ana.status()).toMatchObject({ ultimosAt: at(minute), lastCompletedAt: at(0) });

  // La que ya es de AnimeAV1 solo la cambia una Revisión.
  expect(await late([enAnimeav1(13)])).toBe(409);
});

test.each([
  ["vacía", []],
  ["sin forma de lista", { ultimos: [] }],
  ["con un slug inválido", [ultimo("karin", 1), ultimo("../karin", 1)]],
  ["con una imagen de otro sitio", [ultimo("karin", 1, { imageUrl: "https://x.example/a.jpg" })]],
  ["con un número inválido", [ultimo("karin", -1)]],
  ["con un Episodio repetido", [ultimo("karin", 1), ultimo("karin", 1)]],
])("una lista de Últimos agregados %s se rechaza, y sigue la que había", async (_case, ultimos) => {
  const ana = await open(await createTestApi());
  await ana.take();
  await ana.uploadUltimos([ultimo("bleach", 6)]);

  expect(await ana.uploadUltimos(ultimos)).toBe(400);

  expect(await ana.ultimos()).toEqual([ultimo("bleach", 6)]);
  expect((await ana.send("GET", "/fichas/jkanime/karin")).status).toBe(404);
});

test("los Últimos agregados se ven con sesión, sin que haga falta un Dispositivo", async () => {
  const api = await createTestApi();
  const { token } = await api.seedSession();

  expect((await api.app.request("/ultimos-agregados")).status).toBe(401);
  expect((await api.requestAs(token, "/ultimos-agregados")).status).toBe(200);
});

test("quien retoma una Revisión cancelada no repite los Animes que ya se leyeron completos", async () => {
  const api = await createTestApi();
  const [ana, beto] = [await open(api), await open(api)];
  for (const slug of ["bleach", "karin", "toriko"]) await ana.follow(slug);
  await ana.take();
  await ana.upload("bleach", [], { count: 1, last: 1 });
  // De este faltaron partes.
  await ana.upload("karin", [2]);
  await ana.end("cancelled");
  // Abrir su detalle no es revisarlo.
  await ana.send("PUT", "/fichas/jkanime/toriko", {
    title: "Toriko",
    imageUrl: null,
    description: null,
    tipo: null,
    estado: null,
    episodios: [],
    listed: { count: 1, last: 1 },
  });
  const revised = async () =>
    (await beto.take()).fichas
      ?.filter(({ alreadyRevised }) => alreadyRevised)
      .map(({ slug }) => slug);

  expect(await revised()).toEqual(["bleach"]);
  // Pasada una hora aquello ya es viejo, aunque nadie la haya completado.
  await beto.end("cancelled");
  wait(hour - 1);
  expect(await revised()).toEqual(["bleach"]);
  await beto.end("cancelled");
  wait(1);
  expect(await revised()).toEqual([]);
});

test("sin haber subido los Últimos agregados, una Revisión no cuenta como completada", async () => {
  const api = await createTestApi();
  const [ana, beto] = [await open(api), await open(api)];
  await ana.take();

  expect((await ana.end("completed")).status).toBe(400);
  // Conserva el candado: todavía puede subirlos, o cancelar.
  expect(await ana.status()).toMatchObject({ running: "here", lastCompletedAt: null });
  await ana.uploadUltimos([ultimo("karin", 1)]);
  await ana.end("cancelled");

  // Los que subió otra Revisión no valen para esta.
  wait(minute);
  await beto.take();
  expect((await beto.end("completed")).status).toBe(400);
  expect((await beto.complete()).status).toBe(200);
});

test("el estado dice cuándo cambiaron los Últimos agregados, aunque la Revisión se cancele", async () => {
  const api = await createTestApi();
  const [ana, beto] = [await open(api), await open(api)];
  await ana.take();
  wait(minute);
  await ana.uploadUltimos([ultimo("karin", 12)]);
  wait(minute);
  await ana.end("cancelled");

  expect(await beto.status()).toMatchObject({ lastCompletedAt: null, ultimosAt: at(minute) });
});

test.each<[string, string, unknown]>([
  ["PUT", "/revision/fichas/jkanime/karin", { title: "" }],
  ["PUT", "/revision/fichas/jkanime/a.b", { title: "Karin" }],
  [
    "PUT",
    "/revision/fichas/animeav1/karin",
    {
      ...{
        title: "Karin",
        imageUrl: null,
        description: null,
        tipo: null,
        estado: null,
        episodios: [],
      },
      expected: { number: 2, at: "mañana" },
    },
  ],
  ["POST", "/revision/end", { result: "otra cosa" }],
  ["POST", "/revision/end", undefined],
])(
  "rechaza %s %s con un cuerpo o un slug inválido, y conserva el candado",
  async (method, path, body) => {
    const pc = await open(await createTestApi());
    await pc.take();

    expect((await pc.send(method, path, body)).status).toBe(400);
    expect((await pc.status()).running).toBe("here");
  },
);

const routes = [
  ["GET", "/revision"],
  ["POST", "/revision/lock"],
  ["POST", "/revision/lock/manual"],
  ["PUT", "/revision/fichas/jkanime/karin"],
  ["PUT", "/revision/inicio"],
  ["GET", "/revision/animes-nuevos"],
  ["GET", "/revision/atrasados"],
  ["POST", "/revision/end"],
] as const;

test("sin sesión responde 401, y sin un Dispositivo válido, 400", async () => {
  const api = await createTestApi();
  const { token } = await api.seedSession();
  const pc = await open(api);

  for (const [method, path] of routes) {
    expect((await api.app.request(path, { method })).status).toBe(401);
    expect((await api.requestAs(token, path, { method })).status).toBe(400);
    const headers = { "x-dispositivo-id": "no-es-un-id" };
    expect((await api.requestAs(token, path, { method, headers })).status).toBe(400);
  }
  expect((await pc.status()).running).toBeNull();
});
