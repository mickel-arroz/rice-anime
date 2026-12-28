import type { Seguimiento } from "@rice-anime/shared";
import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { episodio, seguimiento } from "./db/schema.ts";
import { createTestApi } from "./testing.ts";

const imageUrl = "https://cdn.jkdesa.com/assets/images/animes/image/karin.jpg";
const upTo = (last: number) => Array.from({ length: last }, (_, index) => index + 1);

type TestApi = Awaited<ReturnType<typeof createTestApi>>;

/** Lo que puede hacer un Usuario con sesión. */
async function signIn(api: TestApi, email = "ana@example.com") {
  const { token } = await api.seedSession({ email });
  const send = (method: string, path: string, body?: unknown) =>
    api.requestAs(token, path, { method, body: JSON.stringify(body) });
  return {
    send,
    read: (slug: string, numbers: number[], title = slug) =>
      send("PUT", `/fichas/jkanime/${slug}`, {
        title,
        imageUrl,
        description: null,
        tipo: null,
        estado: null,
        episodios: numbers.map((number) => ({ number })),
      }),
    follow: (slug: string, startEpisodio: unknown) =>
      send("PUT", `/seguimientos/jkanime/${slug}`, { startEpisodio }),
    unfollow: (slug: string) => send("DELETE", `/seguimientos/jkanime/${slug}`),
    async list() {
      const response = await send("GET", "/seguimientos");
      expect(response.status).toBe(200);
      return (await response.json()) as Seguimiento[];
    },
  };
}

async function setUp() {
  const api = await createTestApi();
  return { api, ana: await signIn(api) };
}

test("seguir un Anime lo agrega a la lista, con su Episodio de inicio y el último conocido", async () => {
  const { ana } = await setUp();
  await ana.read("karin", [1, 2, 6, 6.5, 7, 7.5], "Karin");
  expect(await ana.list()).toEqual([]);
  const before = Date.now();

  const response = await ana.follow("karin", 6);

  expect(response.status).toBe(200);
  const followed = (await response.json()) as Seguimiento;
  expect(followed).toEqual({
    sitio: "jkanime",
    slug: "karin",
    fichas: [{ sitio: "jkanime", slug: "karin" }],
    isSoloEnRespaldo: false,
    title: "Karin",
    imageUrl,
    startEpisodio: 6,
    createdAt: expect.any(String),
    // El 7.5 es especial.
    lastEpisodio: { number: 7, detectedAt: expect.any(String) },
    recentEpisodios: [1, 2, 6, 6.5, 7, 7.5],
  });
  expect(Date.parse(followed.createdAt)).toBeGreaterThanOrEqual(before);
  expect(await ana.list()).toEqual([followed]);
});

test("de un Anime largo, la lista trae los últimos nueve Episodios, y aparte los anteriores que caben en su card", async () => {
  const { ana } = await setUp();
  await ana.read("one-piece", upTo(120));
  await ana.follow("one-piece", 3);

  const [seguido] = await ana.list();
  expect(seguido?.recentEpisodios).toEqual([112, 113, 114, 115, 116, 117, 118, 119, 120]);
  expect(seguido?.previousEpisodios).toEqual(upTo(111).slice(-55));
});

test("el último Episodio conocido y su fecha se ponen al día con el Catálogo", async () => {
  const { api, ana } = await setUp();
  await ana.read("karin", [1, 2]);
  await ana.follow("karin", 1);
  const longAgo = new Date("2026-01-01T00:00:00.000Z");
  await api.db.update(episodio).set({ detectedAt: longAgo });
  expect((await ana.list())[0]?.lastEpisodio).toEqual({
    number: 2,
    detectedAt: longAgo.toISOString(),
  });

  const beto = await signIn(api, "beto@example.com");
  await beto.read("karin", [3, 3.5]);

  const [updated] = await ana.list();
  expect(updated?.lastEpisodio?.number).toBe(3);
  expect(Date.parse(updated?.lastEpisodio?.detectedAt ?? "")).toBeGreaterThan(longAgo.getTime());
});

test("los Seguimientos van del más reciente al más antiguo", async () => {
  const { api, ana } = await setUp();
  for (const slug of ["karin", "bleach", "one-piece"]) {
    await ana.read(slug, [1]);
    await ana.follow(slug, 1);
  }
  const days = { karin: "02", bleach: "03", "one-piece": "01" };
  for (const [slug, day] of Object.entries(days)) {
    const createdAt = new Date(`2026-01-${day}T00:00:00.000Z`);
    await api.db.update(seguimiento).set({ createdAt }).where(eq(seguimiento.slug, slug));
  }

  expect((await ana.list()).map(({ slug }) => slug)).toEqual(["bleach", "karin", "one-piece"]);
});

test("solo nuevos empieza en el que sigue al último no especial, y no más allá", async () => {
  const { ana } = await setUp();
  await ana.read("karin", [1, 2, 11, 11.5]);

  expect((await ana.follow("karin", 13)).status).toBe(400);
  expect(await ana.list()).toEqual([]);
  expect((await ana.follow("karin", 12)).status).toBe(200);
  expect((await ana.list())[0]).toMatchObject({
    startEpisodio: 12,
    lastEpisodio: { number: 11 },
  });
});

test.each([
  ["sin Episodios", []],
  ["solo con especiales", [0.5]],
])("un Anime %s se sigue desde el 1", async (_case, numbers) => {
  const { ana } = await setUp();
  await ana.read("karin", numbers);

  expect((await ana.follow("karin", 2)).status).toBe(400);
  expect((await ana.follow("karin", 1)).status).toBe(200);
  expect(await ana.list()).toMatchObject([
    { startEpisodio: 1, lastEpisodio: null, recentEpisodios: numbers },
  ]);
});

test("seguir dos veces el mismo Anime, incluso a la vez, deja un solo Seguimiento", async () => {
  const { api, ana } = await setUp();
  await ana.read("karin", [1, 2, 3]);

  const responses = await Promise.all([ana.follow("karin", 1), ana.follow("karin", 1)]);
  expect(responses.map(({ status }) => status)).toEqual([200, 200]);
  const [{ createdAt } = { createdAt: "" }] = await ana.list();
  await ana.follow("karin", 3);

  expect(await ana.list()).toMatchObject([
    { sitio: "jkanime", slug: "karin", startEpisodio: 3, createdAt },
  ]);
  // La base misma lo impide, no solo la ruta.
  const [row] = await api.db.select().from(seguimiento);
  if (!row) throw new Error("Sin Seguimiento");
  await expect(api.db.insert(seguimiento).values(row)).rejects.toThrow();
});

test("dejar de ver borra el Seguimiento, y se puede volver a seguir desde otro Episodio", async () => {
  const { ana } = await setUp();
  await ana.read("karin", [1, 2, 3]);
  await ana.follow("karin", 1);

  expect((await ana.unfollow("karin")).status).toBe(204);
  expect(await ana.list()).toEqual([]);
  // Repetirlo, por ejemplo desde otro Dispositivo, no es un fallo.
  expect((await ana.unfollow("karin")).status).toBe(204);

  await ana.follow("karin", 3);
  expect(await ana.list()).toMatchObject([{ startEpisodio: 3 }]);
});

test("un Usuario no ve, no cambia y no borra los Seguimientos de otro", async () => {
  const { api, ana } = await setUp();
  await ana.read("karin", [1, 2, 3]);
  await ana.follow("karin", 1);
  const beto = await signIn(api, "beto@example.com");

  expect(await beto.list()).toEqual([]);
  // Quién es sale de la sesión: lo que diga el cuerpo no cuenta.
  const [{ userId } = { userId: "" }] = await api.db.select().from(seguimiento);
  await beto.send("PUT", "/seguimientos/jkanime/karin", { startEpisodio: 3, userId });
  expect(await beto.list()).toMatchObject([{ startEpisodio: 3 }]);
  expect(await ana.list()).toMatchObject([{ startEpisodio: 1 }]);

  await beto.unfollow("karin");
  expect(await beto.list()).toEqual([]);
  expect(await ana.list()).toMatchObject([{ startEpisodio: 1 }]);
});

test("los Seguimientos son los mismos con otra sesión del mismo Usuario", async () => {
  const { api, ana } = await setUp();
  await ana.read("karin", [1]);
  await ana.follow("karin", 1);

  expect(await (await signIn(api)).list()).toEqual(await ana.list());
});

test.each([6.5, -1, "1", null, undefined, 200_000])(
  "rechaza %j como Episodio de inicio",
  async (start) => {
    const { ana } = await setUp();
    await ana.read("karin", [1, 6, 6.5, 7]);

    expect((await ana.follow("karin", start)).status).toBe(400);
    expect(await ana.list()).toEqual([]);
  },
);

test("no se puede seguir un Anime que no está en el Catálogo, ni con un slug inválido", async () => {
  const { ana } = await setUp();

  expect((await ana.follow("karin", 1)).status).toBe(404);
  expect((await ana.follow("a.b", 1)).status).toBe(400);
  expect((await ana.unfollow("a.b")).status).toBe(400);
});

test("sin sesión responde 401 y no cambia nada", async () => {
  const { api, ana } = await setUp();
  await ana.read("karin", [1]);
  await ana.follow("karin", 1);
  const body = JSON.stringify({ startEpisodio: 1 });

  for (const [path, init] of [
    ["/seguimientos", {}],
    ["/seguimientos/jkanime/karin", { method: "PUT", body }],
    ["/seguimientos/jkanime/karin", { method: "DELETE" }],
  ] as const) {
    expect((await api.app.request(path, init)).status).toBe(401);
  }
  expect(await ana.list()).toHaveLength(1);
});
