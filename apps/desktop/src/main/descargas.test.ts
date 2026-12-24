import type { AnimeEnCola } from "@rice-anime/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { DescargasState } from "../shared/descargas.ts";
import { createDescargas } from "./descargas.ts";
import { signedIn } from "./testing.ts";

const now = "2026-12-24T20:00:00.000Z";
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse(now) });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const nothing: DescargasState = { cola: null, syncedAt: null, failed: false };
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
  const states: DescargasState[] = [];
  const descargas = createDescargas({
    request: async (path, init) => {
      api.requests.push(`${init?.method ?? "GET"} ${path}`);
      return api.respond();
    },
    onChange: (state) => states.push(state),
  });
  return { api, descargas, states };
}

test("cada comprobación de la sesión es una Sincronización", async () => {
  const { api, descargas, states } = setUp();
  expect(descargas.getState()).toEqual(nothing);

  descargas.sessionChecked(downloading);
  await descargas.synced();
  const first = { cola: [enCola("karin", 1, 2)], syncedAt: now, failed: false };
  expect(descargas.getState()).toEqual(first);
  expect(states).toEqual([first]);

  vi.setSystemTime(Date.parse("2026-12-24T20:15:00.000Z"));
  api.cola = [enCola("karin", 1, 2, 3)];
  descargas.sessionChecked(downloading);
  await descargas.synced();

  expect(states.at(-1)).toEqual({
    cola: [enCola("karin", 1, 2, 3)],
    syncedAt: "2026-12-24T20:15:00.000Z",
    failed: false,
  });
  expect(api.requests).toEqual(["GET /descargas", "GET /descargas"]);
});

test("si esta PC no descarga no pregunta, y al desactivarla olvida la cola", async () => {
  const { api, descargas, states } = setUp();
  descargas.sessionChecked(signedIn());
  await descargas.reload();
  expect(api.requests).toEqual([]);

  descargas.sessionChecked(downloading);
  await descargas.synced();
  descargas.sessionChecked(signedIn());
  await descargas.reload();

  expect(states.at(-1)).toEqual(nothing);
  expect(api.requests).toHaveLength(1);
});

test("una cola que llega después de desactivarla no aparece", async () => {
  const { api, descargas, states } = setUp();
  const { promise, resolve } = Promise.withResolvers<Response>();
  api.respond = () => promise;
  descargas.sessionChecked(downloading);
  descargas.sessionChecked(signedIn());

  resolve(Response.json(api.cola));
  await descargas.synced();

  expect(states).toEqual([]);
});

test("sin conexión no pregunta y conserva la cola; si falla lo dice, sin perderla", async () => {
  const { api, descargas } = setUp();
  descargas.sessionChecked(downloading);
  await descargas.synced();
  const known = descargas.getState();

  descargas.sessionChecked(signedIn({ downloadsSince: now, offline: true }));
  await descargas.synced();
  expect(descargas.getState()).toEqual(known);
  expect(api.requests).toHaveLength(1);

  api.respond = async () => new Response(null, { status: 500 });
  descargas.sessionChecked(downloading);
  await descargas.synced();
  expect(descargas.getState()).toEqual({ ...known, failed: true });
});

test("al desecharla no queda nada ni vuelve a preguntar", async () => {
  const { api, descargas, states } = setUp();
  descargas.sessionChecked(downloading);
  await descargas.synced();

  descargas.dispose();
  await descargas.reload();

  expect(states.at(-1)).toEqual(nothing);
  expect(api.requests).toHaveLength(1);
});
