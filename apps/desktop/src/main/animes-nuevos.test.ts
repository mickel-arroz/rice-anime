import { join } from "node:path";
import type { AnimeNuevo, DescarteRequest, FichaRef } from "@rice-anime/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { noVistos } from "../shared/vistos.ts";
import { createAnimesNuevos } from "./animes-nuevos.ts";

beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => void vi.restoreAllMocks());

const nuevo = (slug: string, since = "2026-12-24T10:00:00.000Z"): AnimeNuevo => ({
  ...{ sitio: "animeav1", slug, title: slug, imageUrl: null },
  fichas: [{ sitio: "animeav1", slug }],
  since,
});

function setUp() {
  const api = {
    animes: [nuevo("karin"), nuevo("bleach")],
    respond: async () => Response.json(api.animes),
    requests: [] as string[],
  };
  const [onChange, onFailure] = [vi.fn(), vi.fn()];
  const nuevos = createAnimesNuevos({
    request: async (path, init) => {
      const { fichas, isDiscarded } = JSON.parse(String(init?.body ?? "{}")) as DescarteRequest;
      const change = fichas?.map(({ slug }) => `${slug} ${isDiscarded}`) ?? [];
      api.requests.push([init?.method ?? "GET", path, ...change].join(" "));
      return api.respond();
    },
    avisos: {
      file: join(import.meta.dirname, "no-existe", "avisos.json"),
      ...{
        ajuste: { isEnabled: () => true, enabledAt: () => null },
        isInFront: () => true,
        notify: () => {},
      },
    },
    vistos: { getState: () => noVistos, loaded: async () => {} },
    ...{ onChange, onFailure },
  });
  return { api, nuevos, onChange, onFailure };
}

test("al entrar carga los de la API, en su orden", async () => {
  const { api, nuevos, onChange } = setUp();
  expect(nuevos.getState()).toEqual({ animes: null, failed: false });

  nuevos.sessionChecked({ offline: false });
  await vi.waitFor(() => expect(onChange).toHaveBeenCalled());

  expect(onChange).toHaveBeenLastCalledWith({
    animes: [nuevo("karin"), nuevo("bleach")],
    failed: false,
  });
  expect(api.requests).toEqual(["GET /animes-nuevos"]);
});

test("se ponen al día en cada Sincronización, y sin conexión se conservan", async () => {
  const { api, nuevos } = setUp();
  nuevos.sessionChecked({ offline: false });
  await nuevos.reload();

  // Pasaron sus 7 días, o lo siguió en otro Dispositivo.
  api.animes = [nuevo("karin")];
  nuevos.sessionChecked({ offline: false });
  await vi.waitFor(() => expect(nuevos.getState().animes).toEqual([nuevo("karin")]));

  const asked = api.requests.length;
  nuevos.sessionChecked({ offline: true });
  expect(nuevos.getState().animes).toEqual([nuevo("karin")]);
  expect(api.requests).toHaveLength(asked);
});

test.each([
  ["no responde", () => Promise.reject(new Error("Sin conexión"))],
  ["responde con un error", async () => new Response(null, { status: 500 })],
  ["responde otra cosa", async () => Response.json({ otra: "cosa" })],
])("si la API %s, conserva los últimos que cargó", async (_case, respond) => {
  const { api, nuevos } = setUp();
  const works = api.respond;
  api.respond = respond;
  await nuevos.reload();
  expect(nuevos.getState()).toEqual({ animes: null, failed: true });

  api.respond = works;
  await nuevos.reload();
  api.respond = respond;
  await nuevos.reload();
  expect(nuevos.getState()).toEqual({ animes: [nuevo("karin"), nuevo("bleach")], failed: true });
});

test("desechado no conserva ni carga ninguno", async () => {
  const { api, nuevos } = setUp();
  await nuevos.reload();
  nuevos.dispose();
  await nuevos.reload();
  expect(nuevos.getState()).toEqual({ animes: null, failed: false });
  expect(api.requests).toHaveLength(1);
});

/* Descartar y deshacer. */

const [karin, bleach, toriko] = [
  nuevo("karin", "2026-12-24T12:00:00.000Z"),
  nuevo("bleach", "2026-12-24T11:00:00.000Z"),
  nuevo("toriko", "2026-12-24T10:00:00.000Z"),
];

/** Con los tres cargados. Cada petición espera a que el test la responda. */
async function setUpLoaded() {
  const app = setUp();
  app.api.animes = [karin, bleach, toriko];
  await app.nuevos.reload();
  app.api.requests.length = 0;
  const waiting: ((response: Response) => void)[] = [];
  app.api.respond = () => new Promise((resolve) => waiting.push(resolve));
  /** La API responde a la más antigua de las que esperan. */
  const answer = async (response = new Response(null, { status: 204 })) => {
    await vi.waitFor(() => expect(waiting).not.toHaveLength(0));
    waiting.shift()?.(response);
  };
  const slugs = () => app.nuevos.getState().animes?.map(({ slug }) => slug);
  return { ...app, answer, slugs };
}

test("descartarlo lo quita de la lista cuando la API lo guarda, y deshacerlo lo devuelve a su lugar", async () => {
  const { api, nuevos, answer, slugs } = await setUpLoaded();

  const discarded = nuevos.setDescartado(bleach, true);
  await answer();
  expect(await discarded).toBe(true);
  expect(slugs()).toEqual(["karin", "toriko"]);

  const restored = nuevos.setDescartado(bleach, false);
  await answer();
  expect(await restored).toBe(true);
  expect(slugs()).toEqual(["karin", "bleach", "toriko"]);
  // No hizo falta volver a pedir la lista.
  expect(api.requests).toEqual([
    "PUT /animes-nuevos/descartes bleach true",
    "PUT /animes-nuevos/descartes bleach false",
  ]);
});

test("descartar y deshacer seguidos llegan a la API en orden, aunque el primero falle", async () => {
  const { api, nuevos, answer, slugs } = await setUpLoaded();
  const changes = [nuevos.setDescartado(bleach, true), nuevos.setDescartado(bleach, false)];
  await vi.waitFor(() => expect(api.requests).toHaveLength(1));
  // Otro Anime no tiene que esperar.
  const other = nuevos.setDescartado(karin, true);
  await vi.waitFor(() =>
    expect(api.requests).toEqual([
      "PUT /animes-nuevos/descartes bleach true",
      "PUT /animes-nuevos/descartes karin true",
    ]),
  );

  await answer(new Response(null, { status: 500 }));
  await answer();
  await answer();
  expect(await Promise.all([...changes, other])).toEqual([false, true, true]);
  expect(api.requests.at(-1)).toBe("PUT /animes-nuevos/descartes bleach false");
  expect(slugs()).toEqual(["bleach", "toriko"]);
});

test("una lista que se estaba cargando al guardarse el cambio no lo pisa: se vuelve a pedir", async () => {
  const { api, nuevos, answer, slugs } = await setUpLoaded();
  const change = nuevos.setDescartado(bleach, true);
  await vi.waitFor(() => expect(api.requests).toHaveLength(1));
  void nuevos.reload();
  await answer();
  expect(await change).toBe(true);

  // La API la había leído antes de guardar el cambio.
  await answer(Response.json([karin, bleach, toriko]));
  expect(slugs()).toEqual(["karin", "toriko"]);
  await answer(Response.json([karin]));
  await vi.waitFor(() => expect(slugs()).toEqual(["karin"]));
});

test("si no se pudo guardar, la lista sigue igual y lo dice", async () => {
  const { nuevos, onFailure, answer, slugs } = await setUpLoaded();
  const change = nuevos.setDescartado(bleach, true);
  await answer(new Response(null, { status: 500 }));

  expect(await change).toBe(false);
  expect(onFailure).toHaveBeenCalledOnce();
  expect(slugs()).toEqual(["karin", "bleach", "toriko"]);
});

test("vale para todo el Anime, aunque en la lista salga ya por otra Ficha", async () => {
  const { api, nuevos, answer, slugs } = await setUpLoaded();
  const ficha: FichaRef = { sitio: "jkanime", slug: "bleach-tv" };
  const anime = { ...bleach, ...ficha, fichas: [ficha, ...bleach.fichas] };
  const change = nuevos.setDescartado(anime, true);
  await answer();
  await change;
  expect(api.requests).toEqual(["PUT /animes-nuevos/descartes bleach-tv true bleach true"]);
  expect(slugs()).toEqual(["karin", "toriko"]);
});

test("si el Usuario sale con un cambio en curso, no vuelve a haber ninguno", async () => {
  const { api, nuevos, answer, onChange } = await setUpLoaded();
  const change = nuevos.setDescartado(bleach, false);
  await vi.waitFor(() => expect(api.requests).toHaveLength(1));
  nuevos.dispose();
  onChange.mockClear();

  await answer();
  await change;
  expect(onChange).not.toHaveBeenCalled();
  expect(nuevos.getState()).toEqual({ animes: null, failed: false });
});
