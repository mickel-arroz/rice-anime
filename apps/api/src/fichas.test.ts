import { randomUUID } from "node:crypto";
import type {
  AnimeEnCola,
  Ficha,
  RevisionLock,
  Seguimiento,
  SitioId,
  UltimoAgregado,
} from "@rice-anime/shared";
import { expect, test } from "vitest";
import { episodio } from "./db/schema.ts";
import { createTestApi } from "./testing.ts";

const images: Record<SitioId, string> = {
  animeav1: "https://cdn.animeav1.com/covers/197.jpg",
  animeflv: "https://animeflv.at/wp-content/uploads/2026/12/4503.jpg",
  jkanime: "https://cdn.jkdesa.com/assets/images/animes/image/karin.jpg",
};

/** Un Usuario en un Dispositivo que ya descarga, con el mismo slug publicado en los dos Sitios. */
async function setUp() {
  const api = await createTestApi();
  const { token } = await api.seedSession();
  const id = randomUUID();
  const send = (method: string, path: string, body?: unknown) =>
    api.requestAs(token, path, {
      method,
      headers: { "x-dispositivo-id": id },
      body: JSON.stringify(body),
    });
  const read = async <T>(path: string, method = "GET") => {
    const response = await send(method, path);
    expect(response.status).toBe(200);
    return (await response.json()) as T;
  };
  const publish = async (sitio: SitioId, title: string, ...numbers: number[]) => {
    const episodios = numbers.map((number) => ({ number }));
    const body = {
      title,
      imageUrl: images[sitio],
      description: null,
      tipo: null,
      estado: null,
      episodios,
    };
    expect((await send("PUT", `/fichas/${sitio}/karin`, body)).status).toBe(204);
  };
  await send("PUT", "/dispositivo", { name: "PC", os: "Windows 11" });
  await send("PUT", "/dispositivo/descarga", { enabled: true });
  await publish("jkanime", "Karin en jkanime", 1, 2);
  await publish("animeav1", "Karin en AnimeAV1", 1, 2, 3);
  return {
    api,
    send,
    read,
    publish,
    follow: async (sitio: SitioId, startEpisodio = 1) =>
      expect((await send("PUT", `/seguimientos/${sitio}/karin`, { startEpisodio })).status).toBe(
        200,
      ),
    seguidos: async () =>
      (await read<Seguimiento[]>("/seguimientos")).map(({ sitio, title, lastEpisodio }) => ({
        sitio,
        title,
        last: lastEpisodio?.number,
      })),
    cola: async () =>
      (await read<AnimeEnCola[]>("/descargas")).map(({ sitio, slug, episodios }) => [
        `${sitio}/${slug}`,
        episodios.map(({ number }) => number),
      ]),
    finish: async (sitio: SitioId, number: number, result: string) => {
      const body = {
        ...{ sitio, slug: "karin", number, result, reason: null, videoServer: null },
        ...{ attempts: 1, sizeBytes: null, startedAt: new Date().toISOString() },
      };
      expect((await send("POST", "/descargas", body)).status).toBe(204);
    },
  };
}

test("el mismo slug en dos Sitios son dos Fichas, cada una con sus datos y sus Episodios", async () => {
  const { api, read, publish } = await setUp();

  await publish("jkanime", "Karin (TV)", 4);

  const [jk, av1] = [
    await read<Ficha>("/fichas/jkanime/karin"),
    await read<Ficha>("/fichas/animeav1/karin"),
  ];
  expect(jk).toMatchObject({ sitio: "jkanime", title: "Karin (TV)", imageUrl: images.jkanime });
  expect(jk.episodios.map(({ number }) => number)).toEqual([1, 2, 4]);
  expect(av1).toMatchObject({
    ...{ sitio: "animeav1", title: "Karin en AnimeAV1", imageUrl: images.animeav1 },
  });
  expect(av1.episodios.map(({ number }) => number)).toEqual([1, 2, 3]);
  // Cada Episodio lleva a la página de su Sitio.
  const urls = (await api.db.select({ url: episodio.url }).from(episodio)).map(({ url }) => url);
  expect(urls).toContain("https://jkanime.net/karin/1/");
  expect(urls).toContain("https://animeav1.com/media/karin/1");
});

test("seguir una Ficha no sigue la del otro Sitio, y dejar de seguirla tampoco la toca", async () => {
  const { follow, seguidos, send } = await setUp();
  await follow("jkanime");
  expect(await seguidos()).toEqual([{ sitio: "jkanime", title: "Karin en jkanime", last: 2 }]);

  await follow("animeav1");
  expect((await seguidos()).map(({ sitio, last }) => [sitio, last]).sort()).toEqual([
    ["animeav1", 3],
    ["jkanime", 2],
  ]);

  expect((await send("DELETE", "/seguimientos/jkanime/karin")).status).toBe(204);
  expect(await seguidos()).toEqual([{ sitio: "animeav1", title: "Karin en AnimeAV1", last: 3 }]);
});

test("cada Descarga y cada solicitud es de su Ficha, y la cola no las mezcla", async () => {
  const { follow, cola, finish, read, send } = await setUp();
  await follow("jkanime");
  await follow("animeav1", 2);
  expect(await cola()).toEqual([
    ["animeav1/karin", [2, 3]],
    ["jkanime/karin", [1, 2]],
  ]);

  await finish("jkanime", 2, "completed");
  await finish("animeav1", 3, "cancelled");

  expect(await cola()).toEqual([
    ["animeav1/karin", [2]],
    ["jkanime/karin", [1]],
  ]);
  expect(await read("/descargas/jkanime/karin")).toMatchObject([
    { number: 2, result: "completed" },
  ]);
  expect(await read("/descargas/animeav1/karin")).toMatchObject([
    { number: 3, result: "cancelled" },
  ]);
  expect(await read("/descargas/animeav1/karin/dispositivos")).toMatchObject([
    { episodios: [{ number: 3, result: "cancelled" }] },
  ]);

  // Solo se puede volver a descargar la que ya bajó.
  const again = { slug: "karin", number: 2, kind: "redownload" };
  const ask = (sitio: SitioId) => send("POST", "/descargas/solicitudes", { sitio, ...again });
  expect((await ask("animeav1")).status).toBe(409);
  expect((await ask("jkanime")).status).toBe(204);
  expect(await cola()).toEqual([
    ["animeav1/karin", [2]],
    ["jkanime/karin", [1, 2]],
  ]);
  // Y los que faltan de una son solo suyos.
  await send("PUT", "/dispositivo/descarga", { enabled: false });
  const faltan = { sitio: "animeav1", slug: "karin" };
  expect((await send("POST", "/descargas/solicitudes/faltan", faltan)).status).toBe(204);
  expect(await cola()).toEqual([
    ["animeav1/karin", [2, 3]],
    ["jkanime/karin", [2]],
  ]);
});

test("la Revisión pide cada Ficha seguida de su Sitio, y los Últimos agregados dicen del que son", async () => {
  const { follow, read, send } = await setUp();
  await follow("jkanime");
  await follow("animeav1");

  const { fichas } = await read<RevisionLock>("/revision/lock", "POST");
  expect(fichas?.map(({ sitio, slug }) => `${sitio}/${slug}`).sort()).toEqual([
    "animeav1/karin",
    "jkanime/karin",
  ]);
  const listed = { count: 3, last: 3 };
  const leida = {
    title: "Karin",
    imageUrl: null,
    description: null,
    tipo: null,
    estado: null,
    episodios: [],
    listed,
  };
  expect((await send("PUT", "/revision/fichas/animeav1/karin", leida)).status).toBe(204);
  expect((await read<Ficha>("/fichas/animeav1/karin")).listed).toEqual(listed);
  expect((await read<Ficha>("/fichas/jkanime/karin")).listed).toBeNull();

  const ultimos: UltimoAgregado[] = (["animeav1", "jkanime"] as const).map((sitio) => ({
    ...{ sitio, slug: "toriko", title: `Toriko en ${sitio}`, number: 7, imageUrl: images[sitio] },
  }));
  const inicio = { ultimos, nuevos: [] };
  expect((await send("PUT", "/revision/inicio", inicio)).status).toBe(204);
  expect(await read("/ultimos-agregados")).toEqual(ultimos);
});

test.each([
  ["GET", "/fichas/otro/karin", undefined],
  [
    "PUT",
    "/fichas/otro/karin",
    { title: "K", imageUrl: null, description: null, tipo: null, estado: null, episodios: [] },
  ],
  ["GET", "/fichas/JKANIME/karin", undefined],
  ["PUT", "/seguimientos/otro/karin", { startEpisodio: 1 }],
  ["DELETE", "/seguimientos/otro/karin", undefined],
  ["GET", "/descargas/otro/karin", undefined],
  ["GET", "/descargas/otro/karin/dispositivos", undefined],
  ["GET", "/descargas/solicitudes/faltan", undefined],
  ["POST", "/descargas/solicitudes", { sitio: "otro", slug: "karin", number: 1, kind: "download" }],
  ["POST", "/descargas/solicitudes", { slug: "karin", number: 1, kind: "download" }],
  ["POST", "/descargas/solicitudes/faltan", { sitio: "otro", slug: "karin" }],
])("rechaza un Sitio que no existe: %s %s", async (method, path, body) => {
  const { send } = await setUp();
  expect((await send(method, path, body)).status).toBe(400);
});

test("rechaza una imagen de otro Sitio, y no guarda nada", async () => {
  const { read, send } = await setUp();
  const body = (sitio: SitioId) => ({
    ...{
      title: "Otra",
      imageUrl: images[sitio],
      description: null,
      tipo: null,
      estado: null,
      episodios: [],
    },
  });

  expect((await send("PUT", "/fichas/jkanime/karin", body("animeav1"))).status).toBe(400);
  expect((await send("PUT", "/fichas/animeav1/karin", body("jkanime"))).status).toBe(400);
  expect((await read<Ficha>("/fichas/jkanime/karin")).title).toBe("Karin en jkanime");

  await read("/revision/lock", "POST");
  const ultimo = { slug: "toriko", title: "Toriko", number: 7, imageUrl: images.jkanime };
  const upload = (one: object) => send("PUT", "/revision/inicio", { ultimos: [one], nuevos: [] });
  expect((await upload({ ...ultimo, sitio: "animeav1" })).status).toBe(400);
  expect((await upload(ultimo)).status).toBe(400);
  expect(await read("/ultimos-agregados")).toEqual([]);
});
