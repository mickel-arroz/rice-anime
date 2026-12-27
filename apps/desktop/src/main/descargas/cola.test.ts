import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AnimeEnCola } from "@rice-anime/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { enJkanime, signedIn } from "../testing.ts";
import { type ColaState, createCola } from "./cola.ts";

const now = "2026-12-24T20:00:00.000Z";
let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "rice-anime-cola-"));
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse(now) });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

const nothing: ColaState = { cola: null, syncedAt: null, failed: false };
const downloading = signedIn({ downloadsSince: now });
const enCola = (slug: string, ...episodios: number[]): AnimeEnCola => ({
  ...enJkanime(slug),
  fichas: [enJkanime(slug)],
  title: slug,
  startEpisodio: 1,
  episodios: episodios.map((number) => ({
    number,
    isAgain: false,
    isRequested: false,
    readyAt: null,
  })),
});
/** Lo mismo, pedido a mano. */
const pedido = (slug: string, ...episodios: number[]): AnimeEnCola => ({
  ...enCola(slug),
  episodios: episodios.map((number) => ({
    number,
    isAgain: false,
    isRequested: true,
    readyAt: null,
  })),
});

function setUp() {
  const api = {
    cola: [enCola("karin", 1, 2)],
    respond: async () => Response.json(api.cola),
    requests: [] as string[],
  };
  const states: ColaState[] = [];
  const cola = createCola({
    file: join(dir, "cola.json"),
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

test("si esta PC no descarga sola, pregunta igual por lo que se pidió a mano", async () => {
  const { api, cola } = setUp();
  api.cola = [pedido("karin", 2)];
  cola.sessionChecked(signedIn());
  await cola.synced();

  expect(cola.getState().cola).toEqual([pedido("karin", 2)]);
});

test("al desactivarla queda enseguida solo lo que se pidió a mano, aunque la API no responda", async () => {
  const { api, cola, states } = setUp();
  const again = { number: 1, isAgain: true, isRequested: false, readyAt: null };
  const never = { number: 2, isAgain: false, isRequested: false, readyAt: null };
  const requested = { number: 3, isAgain: true, isRequested: true, readyAt: null };
  api.cola = [{ ...enCola("karin"), episodios: [again, never, requested] }, enCola("bleach", 1)];
  cola.sessionChecked(downloading);
  await cola.synced();
  const left = [{ ...enCola("karin"), episodios: [requested] }];

  api.respond = async () => new Response(null, { status: 500 });
  cola.sessionChecked(signedIn());
  expect(states.at(-1)?.cola).toEqual(left);
  await cola.synced();
  expect(cola.getState()).toMatchObject({ cola: left, failed: true });
});

test("de una cola que llega después de desactivarla, solo vale lo que se pidió a mano", async () => {
  const { api, cola } = setUp();
  const { promise, resolve } = Promise.withResolvers<Response>();
  api.respond = () => promise;
  cola.sessionChecked(downloading);
  // Sin conexión no vuelve a preguntar.
  cola.sessionChecked(signedIn({ offline: true }));

  resolve(Response.json([enCola("bleach", 1), pedido("karin", 2)]));
  await cola.synced();

  expect(cola.getState().cola).toEqual([pedido("karin", 2)]);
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

test("si la API falla al reabrir la app, sigue con la que se guardó, sin decir que está al día", async () => {
  const before = setUp();
  before.cola.sessionChecked(downloading);
  await before.cola.synced();
  before.cola.remove([{ ...enJkanime("karin"), number: 1 }]);
  before.cola.dispose();

  const { api, cola } = setUp();
  api.respond = async () => new Response(null, { status: 500 });
  cola.sessionChecked(downloading);
  expect(cola.getState()).toEqual(nothing);
  await cola.synced();
  expect(cola.getState()).toEqual({ cola: [enCola("karin", 2)], syncedAt: null, failed: true });

  api.respond = async () => Response.json(api.cola);
  await cola.reload();
  expect(cola.getState()).toEqual({ cola: api.cola, syncedAt: now, failed: false });
});

test("al desactivar la descarga también olvida la que guardó", async () => {
  const before = setUp();
  before.cola.sessionChecked(downloading);
  await before.cola.synced();
  before.cola.sessionChecked(signedIn({ offline: true }));

  const { api, cola } = setUp();
  api.respond = async () => new Response(null, { status: 500 });
  cola.sessionChecked(downloading);
  await cola.synced();
  expect(cola.getState()).toEqual({ ...nothing, failed: true });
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
