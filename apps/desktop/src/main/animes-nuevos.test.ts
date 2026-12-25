import { join } from "node:path";
import type { AnimeNuevo } from "@rice-anime/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createAnimesNuevos } from "./animes-nuevos.ts";

beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => void vi.restoreAllMocks());

const nuevo = (slug: string): AnimeNuevo => ({
  ...{ sitio: "animeav1", slug, title: slug, imageUrl: null },
  fichas: [{ sitio: "animeav1", slug }],
  since: "2026-12-24T10:00:00.000Z",
});

function setUp() {
  const api = {
    animes: [nuevo("karin"), nuevo("bleach")],
    respond: async () => Response.json(api.animes),
    requests: [] as string[],
  };
  const onChange = vi.fn();
  const nuevos = createAnimesNuevos({
    request: async (path, init) => {
      api.requests.push(`${init?.method ?? "GET"} ${path}`);
      return api.respond();
    },
    avisos: {
      file: join(import.meta.dirname, "no-existe", "avisos.json"),
      ...{ isEnabled: () => true, isInFront: () => true, notify: () => {} },
    },
    onChange,
  });
  return { api, nuevos, onChange };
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
