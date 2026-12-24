import { randomUUID } from "node:crypto";
import type {
  Anime,
  ListedEpisodios,
  RevisionEnd,
  RevisionLock,
  RevisionStatus,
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
    episodios: numbers.map((number) => ({ number, url: `https://jkanime.net/${slug}/${number}/` })),
    listed,
  });
  return {
    id,
    email,
    userId,
    send,
    follow: async (slug: string) => {
      await send("PUT", `/animes/${slug}`, anime(slug, [1]));
      expect((await send("PUT", `/seguimientos/${slug}`, { startEpisodio: 1 })).status).toBe(200);
    },
    detail: async (slug: string) => read<Anime>(await send("GET", `/animes/${slug}`)),
    status: async () => read<RevisionStatus>(await send("GET", "/revision")),
    take: async () => read<RevisionLock>(await send("POST", "/revision/lock")),
    upload: async (slug: string, numbers: number[], listed?: ListedEpisodios) =>
      (await send("PUT", `/revision/animes/${slug}`, anime(slug, numbers, listed))).status,
    end: (result: RevisionEnd["result"]) => send("POST", "/revision/end", { result }),
  };
}

test("sin ninguna Revisión previa se puede revisar ya, y completarla mueve la fecha", async () => {
  const pc = await open(await createTestApi());
  const never = { now: at(0), lastCompletedAt: null, nextAt: null, running: null };
  expect(await pc.status()).toEqual(never);

  // Sin ningún Seguimiento también se concede, con la lista vacía.
  expect(await pc.take()).toEqual({ status: { ...never, running: "here" }, animes: [] });
  wait(5 * minute);
  const ended = await pc.end("completed");

  expect(ended.status).toBe(200);
  const status = {
    now: at(5 * minute),
    lastCompletedAt: at(5 * minute),
    nextAt: at(4 * hour + 5 * minute),
    running: null,
  };
  expect(await ended.json()).toEqual(status);
  expect(await pc.status()).toEqual(status);
});

test("tras una Revisión completada, nadie toma el candado hasta que pasan 4 horas", async () => {
  const api = await createTestApi();
  const [ana, beto] = [await open(api), await open(api)];
  await ana.take();
  await ana.end("completed");

  wait(4 * hour - 1);
  expect((await ana.take()).animes).toBeNull();
  expect((await beto.take()).animes).toBeNull();
  wait(1);
  expect((await beto.take()).animes).toEqual([]);
});

test("mientras un Dispositivo revisa, a los demás se les niega, sin decir cuál es", async () => {
  const api = await createTestApi();
  const [ana, beto] = [await open(api), await open(api)];
  await ana.follow("karin");
  await ana.take();

  const denied = await beto.take();

  expect(denied).toEqual({
    status: { now: at(0), lastCompletedAt: null, nextAt: null, running: "elsewhere" },
    animes: null,
  });
  expect((await beto.status()).running).toBe("elsewhere");
  expect((await ana.status()).running).toBe("here");
  // Tampoco se le vuelve a conceder a quien ya lo tiene.
  expect(await ana.take()).toMatchObject({ status: { running: "here" }, animes: null });
});

test("si varios lo piden a la vez, lo toma uno solo", async () => {
  const api = await createTestApi();
  const pcs = await Promise.all(Array.from({ length: 6 }, () => open(api)));

  // La primera vez aún no hay registro; la segunda, sí.
  for (let round = 0; round < 2; round++) {
    const locks = await Promise.all(pcs.map((pc) => pc.take()));
    expect(locks.filter(({ animes }) => animes !== null)).toHaveLength(1);
    wait(30 * minute);
  }
});

test("un candado abandonado expira a los 30 minutos, y quien lo perdió ya no puede nada", async () => {
  const api = await createTestApi();
  const [ana, beto] = [await open(api), await open(api)];
  await ana.take();

  wait(30 * minute - 1);
  expect((await beto.take()).animes).toBeNull();
  wait(1);
  expect((await beto.status()).running).toBeNull();
  // Expirado, ya no sirve aunque nadie lo haya tomado.
  expect(await ana.upload("karin", [1])).toBe(409);
  expect((await ana.end("completed")).status).toBe(409);
  expect((await beto.take()).animes).toEqual([]);

  expect(await ana.upload("karin", [1])).toBe(409);
  expect((await ana.end("completed")).status).toBe(409);
  expect((await ana.end("cancelled")).status).toBe(409);
  expect((await ana.send("GET", "/animes/karin")).status).toBe(404);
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
  expect((await beto.take()).animes).toBeNull();
  // Si se apaga, los 30 minutos cuentan desde lo último que subió.
  wait(minute);
  expect((await beto.take()).animes).toEqual([]);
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
  expect((await ana.send("GET", "/animes/karin")).status).toBe(404);
  expect((await ana.end("completed")).status).toBe(200);
});

test("cancelar suelta el candado sin mover la fecha, y otro puede revisar enseguida", async () => {
  const api = await createTestApi();
  const [ana, beto] = [await open(api), await open(api)];
  await ana.take();
  await ana.end("completed");
  wait(5 * hour);
  await ana.take();

  const cancelled = await ana.end("cancelled");

  expect(await cancelled.json()).toEqual({
    now: at(5 * hour),
    lastCompletedAt: at(0),
    nextAt: at(4 * hour),
    running: null,
  });
  expect((await beto.take()).animes).toEqual([]);
});

test("al tomarlo llegan los Animes con algún Seguimiento, una vez cada uno y sin decir de quién", async () => {
  const api = await createTestApi();
  const [ana, beto, carla] = [await open(api), await open(api), await open(api)];
  await ana.follow("karin");
  await ana.follow("bleach");
  await beto.follow("karin");
  await beto.follow("toriko");
  await beto.send("DELETE", "/seguimientos/toriko");

  const lock = await carla.take();

  const pending = { listed: null, alreadyRevised: false };
  expect(lock.animes?.sort((a, b) => a.slug.localeCompare(b.slug))).toEqual([
    { slug: "bleach", ...pending },
    { slug: "karin", ...pending },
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
  await ana.end("completed");

  const { episodios, listed } = await beto.detail("karin");
  expect(episodios.map(({ number }) => number)).toEqual([1, 2, 3, 4]);
  // jkanime quitó uno: su lista es más corta que la del Catálogo.
  expect(listed).toEqual({ count: 3, last: 4 });
  wait(4 * hour);
  expect((await beto.take()).animes).toEqual([
    { slug: "karin", listed: { count: 3, last: 4 }, alreadyRevised: false },
  ]);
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
  await ana.send("PUT", "/animes/toriko", {
    title: "Toriko",
    imageUrl: null,
    description: null,
    episodios: [],
    listed: { count: 1, last: 1 },
  });
  const revised = async () =>
    (await beto.take()).animes
      ?.filter(({ alreadyRevised }) => alreadyRevised)
      .map(({ slug }) => slug);

  expect(await revised()).toEqual(["bleach"]);
  // Si nadie la completa en 4 horas, aquello ya es viejo.
  wait(4 * hour);
  expect(await revised()).toEqual([]);
});

test.each<[string, string, unknown]>([
  ["PUT", "/revision/animes/karin", { title: "" }],
  ["PUT", "/revision/animes/a.b", { title: "Karin" }],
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
  ["PUT", "/revision/animes/karin"],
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
