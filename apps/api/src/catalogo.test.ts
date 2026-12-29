import type { Ficha, FichaUpload } from "@rice-anime/shared";
import { expect, test } from "vitest";
import { episodio as episodioTable, ficha as fichaTable } from "./db/schema.ts";
import { createTestApi } from "./testing.ts";

const longAgo = new Date("2026-01-01T00:00:00.000Z");
const imageUrl = "https://cdn.jkdesa.com/assets/images/animes/image/karin.jpg";

type TestApi = Awaited<ReturnType<typeof createTestApi>>;

const episodios = (...numbers: number[]) => numbers.map((number) => ({ number }));

const karin = (changes: Partial<FichaUpload> = {}): FichaUpload => ({
  title: "Karin",
  imageUrl,
  description: "Una vampira que produce sangre.",
  tipo: null,
  estado: null,
  episodios: episodios(1, 2),
  ...changes,
});

async function setUp() {
  const api = await createTestApi();
  const { token } = await api.seedSession();
  return {
    api,
    upload: (body: unknown, slug = "karin") =>
      api.requestAs(token, `/fichas/jkanime/${slug}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    async detail(slug = "karin") {
      const response = await api.requestAs(token, `/fichas/jkanime/${slug}`);
      expect(response.status).toBe(200);
      return (await response.json()) as Ficha;
    },
    get: (slug: string) => api.requestAs(token, `/fichas/jkanime/${slug}`),
  };
}

/** Deja todo el Catálogo como leído hace mucho. */
async function makeOld({ db }: TestApi) {
  await db.update(fichaTable).set({ updatedAt: longAgo });
  await db.update(episodioTable).set({ detectedAt: longAgo });
}

test("guarda un Anime con sus Episodios y devuelve su detalle, en orden y con los especiales", async () => {
  const { upload, detail } = await setUp();
  const before = Date.now();

  expect((await upload(karin({ episodios: episodios(10, 7, 6.5, 6) }))).status).toBe(204);

  const { updatedAt, ...rest } = await detail();
  const detectedAt = expect.any(String);
  expect(rest).toEqual({
    sitio: "jkanime",
    slug: "karin",
    title: "Karin",
    imageUrl,
    description: "Una vampira que produce sangre.",
    listed: null,
    expected: null,
    episodios: [
      { number: 6, detectedAt },
      { number: 6.5, detectedAt },
      { number: 7, detectedAt },
      { number: 10, detectedAt },
    ],
  });
  for (const date of [updatedAt, ...rest.episodios.map((episodio) => episodio.detectedAt)]) {
    expect(Date.parse(date)).toBeGreaterThanOrEqual(before);
  }
});

test("dice cuál es el siguiente Episodio que se espera", async () => {
  const { upload, detail } = await setUp();
  const expected = { number: 11, at: "2026-12-30T15:00:00.000Z" };

  await upload(karin({ expected }));

  expect((await detail()).expected).toEqual(expected);
});

test("leer dos veces el mismo Anime no duplica nada y conserva la primera detección", async () => {
  const { api, upload, detail } = await setUp();
  await upload(karin());
  await makeOld(api);

  await upload(karin({ title: "Karin (TV)", episodios: episodios(1, 2, 3) }));

  const after = await detail();
  expect(after.title).toBe("Karin (TV)");
  expect(Date.parse(after.updatedAt)).toBeGreaterThan(longAgo.getTime());
  expect(after.episodios.map(({ number }) => number)).toEqual([1, 2, 3]);
  expect(after.episodios[0]?.detectedAt).toBe(longAgo.toISOString());
  expect(after.episodios[1]?.detectedAt).toBe(longAgo.toISOString());
  expect(Date.parse(after.episodios[2]?.detectedAt ?? "")).toBeGreaterThan(longAgo.getTime());
  expect(await api.db.select().from(fichaTable)).toHaveLength(1);
});

test("dos subidas a la vez del mismo Anime dejan uno solo, con un Episodio por número", async () => {
  const { upload, detail } = await setUp();

  const responses = await Promise.all([
    upload(karin({ episodios: episodios(1, 2, 2) })),
    upload(karin({ episodios: episodios(2, 3) })),
  ]);

  expect(responses.map(({ status }) => status)).toEqual([204, 204]);
  expect((await detail()).episodios.map(({ number }) => number)).toEqual([1, 2, 3]);
});

test("un Anime largo se sube por partes, y cada parte conserva las anteriores", async () => {
  const { upload, detail } = await setUp();
  const numbers = Array.from({ length: 1180 }, (_, index) => index + 1);

  for (let start = 0; start < numbers.length; start += 200) {
    const part = episodios(...numbers.slice(start, start + 200));
    expect((await upload(karin({ episodios: part }))).status).toBe(204);
  }

  expect((await detail()).episodios.map(({ number }) => number)).toEqual(numbers);
});

test.each([
  { imageUrl: null, description: null },
  { imageUrl: null, description: "  " },
])("una lectura sin imagen ni descripción no borra las guardadas: %j", async (missing) => {
  const { upload, detail } = await setUp();
  await upload(karin());

  expect((await upload(karin({ ...missing, episodios: [] }))).status).toBe(204);

  const { imageUrl: savedImage, description, episodios: saved } = await detail();
  expect(savedImage).toBe(imageUrl);
  expect(description).toBe("Una vampira que produce sangre.");
  expect(saved).toHaveLength(2);
});

test("guarda la URL de cada Episodio, que sale de su número aunque el cliente mande otra, y si es especial", async () => {
  const { api, upload } = await setUp();
  await upload(karin({ episodios: episodios(1) }));
  const url = "https://jkanime.net/karin/2/";

  await upload(karin({ episodios: [1, 6.5].map((number) => ({ number, url })) }));

  const { number, url: storedUrl, special } = episodioTable;
  const stored = await api.db
    .select({ number, url: storedUrl, special })
    .from(episodioTable)
    .orderBy(number);
  expect(stored).toEqual([
    { number: 1, url: "https://jkanime.net/karin/1/", special: false },
    { number: 6.5, url: "https://jkanime.net/karin/6.5/", special: true },
  ]);
});

test("recuerda hasta dónde llegaba la lista de jkanime, aunque el Catálogo tenga más", async () => {
  const { upload, detail } = await setUp();
  await upload(karin({ episodios: episodios(1, 2, 3), listed: { count: 3, last: 3 } }));
  expect((await detail()).listed).toEqual({ count: 3, last: 3 });

  await upload(karin({ episodios: [], listed: { count: 2, last: 3 } }));
  // Una parte sin ella no dice nada de la lista.
  await upload(karin({ episodios: episodios(4) }));
  expect((await detail()).listed).toEqual({ count: 2, last: 3 });

  await upload(karin({ episodios: [], listed: { count: 0, last: null } }));
  const { listed, episodios: saved } = await detail();
  expect(listed).toEqual({ count: 0, last: null });
  expect(saved).toHaveLength(4);
});

test("lo que sube un Usuario lo ven los demás", async () => {
  const { api, upload } = await setUp();
  await upload(karin());
  const beto = await api.seedSession({ email: "beto@example.com" });

  const response = await api.requestAs(beto.token, "/fichas/jkanime/karin");

  expect(await response.json()).toMatchObject({ sitio: "jkanime", slug: "karin", title: "Karin" });
});

test("la fecha de detección la pone la API, aunque el cliente mande otra", async () => {
  const { upload, detail } = await setUp();
  const [first] = episodios(1);
  const before = Date.now();

  await upload(karin({ episodios: [{ ...first, detectedAt: longAgo } as never] }));

  const detectedAt = (await detail()).episodios[0]?.detectedAt ?? "";
  expect(Date.parse(detectedAt)).toBeGreaterThanOrEqual(before);
});

test("sin sesión responde 401 y no guarda nada", async () => {
  const { api, get } = await setUp();
  const init = { method: "PUT", body: JSON.stringify(karin()) };

  expect((await api.app.request("/fichas/jkanime/karin", init)).status).toBe(401);
  expect((await api.app.request("/fichas/jkanime/karin")).status).toBe(401);
  expect((await get("karin")).status).toBe(404);
});

test("un Anime que nadie ha leído responde 404", async () => {
  const { get } = await setUp();
  expect((await get("karin")).status).toBe(404);
});

test.each<[string, unknown]>([
  ["nada", undefined],
  ["un título vacío", karin({ title: " " })],
  ["un título enorme", karin({ title: "a".repeat(301) })],
  ["una descripción enorme", karin({ description: "a".repeat(5001) })],
  ["una imagen de otro sitio", karin({ imageUrl: "https://otro.example/karin.jpg" })],
  ["una imagen sin https", karin({ imageUrl: imageUrl.replace("https", "http") })],
  ["una imagen que no es una URL", karin({ imageUrl: "javascript:alert(1)" })],
  ["una lista con un total imposible", karin({ listed: { count: -1, last: 1 } })],
  ["un número negativo", karin({ episodios: episodios(-1) })],
  ["un número enorme", karin({ episodios: episodios(100_000) })],
  ["un número con demasiados decimales", karin({ episodios: episodios(1.23456) })],
  ["un número en texto", karin({ episodios: [{ ...episodios(1)[0], number: "1" } as never] })],
  [
    "más Episodios de los que caben en una parte",
    karin({ episodios: episodios(...Array(201).keys()) }),
  ],
])("rechaza %s, y no guarda nada", async (_case, body) => {
  const { upload, get } = await setUp();

  expect((await upload(body)).status).toBe(400);
  expect((await get("karin")).status).toBe(404);
});

test.each(["a.b", "a%20b", "a%2Fb", "a".repeat(301)])("rechaza el slug %s", async (slug) => {
  const { upload, get } = await setUp();

  expect((await upload(karin({ episodios: [] }), slug)).status).toBe(400);
  expect((await get(slug)).status).toBe(400);
});

test("rechaza un cuerpo enorme sin leerlo", async () => {
  const { upload } = await setUp();
  expect((await upload({ ...karin(), extra: "a".repeat(300_000) })).status).toBe(413);
});
