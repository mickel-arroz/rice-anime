import type { AnimeEnCola } from "@rice-anime/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { signedIn } from "../testing.ts";
import { type ColaState, createCola } from "./cola.ts";

const now = "2026-12-24T20:00:00.000Z";
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse(now) });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const nothing: ColaState = { cola: null, syncedAt: null, failed: false };
const downloading = signedIn({ downloadsSince: now });
const enCola = (slug: string, ...episodios: number[]): AnimeEnCola => ({
  slug,
  title: slug,
  startEpisodio: 1,
  episodios,
});

function setUp() {
  const api = {
    cola: [enCola("karin", 1, 2)],
    respond: async () => Response.json(api.cola),
    requests: [] as string[],
  };
  const states: ColaState[] = [];
  const cola = createCola({
    request: async (path, init) => {
      api.requests.push(`${init?.method ?? "GET"} ${path}`);
      return api.respond();
    },
    onChange: (state) => states.push(state),
  });
  return { api, cola, states };
}

test("cada comprobación de la sesión es una Sincronización", async () => {
  const { api, cola, states } = setUp();
  expect(cola.getState()).toEqual(nothing);

  cola.sessionChecked(downloading);
  await cola.synced();
  const first = { cola: [enCola("karin", 1, 2)], syncedAt: now, failed: false };
  expect(cola.getState()).toEqual(first);
  expect(states).toEqual([first]);

  vi.setSystemTime(Date.parse("2026-12-24T20:15:00.000Z"));
  api.cola = [enCola("karin", 1, 2, 3)];
  cola.sessionChecked(downloading);
  await cola.synced();

  expect(states.at(-1)).toEqual({
    cola: [enCola("karin", 1, 2, 3)],
    syncedAt: "2026-12-24T20:15:00.000Z",
    failed: false,
  });
  expect(api.requests).toEqual(["GET /descargas", "GET /descargas"]);
});

test("si esta PC no descarga no pregunta, y al desactivarla olvida la cola", async () => {
  const { api, cola, states } = setUp();
  cola.sessionChecked(signedIn());
  await cola.reload();
  expect(api.requests).toEqual([]);

  cola.sessionChecked(downloading);
  await cola.synced();
  cola.sessionChecked(signedIn());
  await cola.reload();

  expect(states.at(-1)).toEqual(nothing);
  expect(api.requests).toHaveLength(1);
});

test("una cola que llega después de desactivarla no aparece", async () => {
  const { api, cola, states } = setUp();
  const { promise, resolve } = Promise.withResolvers<Response>();
  api.respond = () => promise;
  cola.sessionChecked(downloading);
  cola.sessionChecked(signedIn());

  resolve(Response.json(api.cola));
  await cola.synced();

  expect(states).toEqual([]);
});

test("sin conexión no pregunta y conserva la cola; si falla lo dice, sin perderla", async () => {
  const { api, cola } = setUp();
  cola.sessionChecked(downloading);
  await cola.synced();
  const known = cola.getState();

  cola.sessionChecked(signedIn({ downloadsSince: now, offline: true }));
  await cola.synced();
  expect(cola.getState()).toEqual(known);
  expect(api.requests).toHaveLength(1);

  api.respond = async () => new Response(null, { status: 500 });
  cola.sessionChecked(downloading);
  await cola.synced();
  expect(cola.getState()).toEqual({ ...known, failed: true });
});

test("al desecharla no queda nada ni vuelve a preguntar", async () => {
  const { api, cola, states } = setUp();
  cola.sessionChecked(downloading);
  await cola.synced();

  cola.dispose();
  await cola.reload();

  expect(states.at(-1)).toEqual(nothing);
  expect(api.requests).toHaveLength(1);
});
