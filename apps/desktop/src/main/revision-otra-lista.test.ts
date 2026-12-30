import { animeav1, jkanime } from "@rice-anime/shared";
import { tercerSitio } from "@rice-anime/shared/testing";
import { describe, expect, test, vi } from "vitest";
import { verificationPage } from "./sitios/jkanime/testing.ts";
import {
  advance,
  home,
  horario,
  hour,
  minute,
  open,
  prepareRevision,
  second,
  setUp,
} from "./testing-revision.ts";

/* La Revisión cuando la API manda otra lista de Sitios activos con la app abierta. */

vi.mock(import("@rice-anime/shared/sitios"), async (original) =>
  (await import("@rice-anime/shared/testing")).conTercerSitio(original),
);

prepareRevision();

const [a, f, j] = [animeav1.id, tercerSitio.id, jkanime.id] as const;
const down = { status: 503, html: "" };
const slugsOf = (uploads: [string, unknown][]) => uploads.map(([slug]) => slug);
const deQuien = (listas: { sitio: string }[][]) => listas.map(([one]) => one?.sitio);

test("la siguiente la lleva el nuevo primero, sin adelantarla", async () => {
  const { api, sites, setActivos } = await open({
    activos: [animeav1, jkanime],
    fichas: { karin: [a, j] },
  });
  await advance(minute);
  expect(deQuien(api.ultimos)).toEqual([a]);

  setActivos([jkanime, animeav1]);
  const { length } = api.requests;
  await advance(hour);
  expect(api.ends).toEqual(["completed"]);
  expect(sites[j].visits).toEqual([]);
  // Solo preguntó una vez si tocaba.
  expect(api.names().slice(length)).toEqual(["POST /revision/lock"]);

  await advance(4 * hour);
  expect(deQuien(api.ultimos)).toEqual([a, j]);
  expect(api.ends).toEqual(["completed", "completed"]);
});

test("si se apagó el de la lista, la API dice que ya toca, y se leen los Animes en el siguiente", async () => {
  const { api, sites, setActivos } = await open({
    activos: [animeav1, jkanime],
    fichas: { karin: [a, j] },
  });
  await advance(hour);
  expect(api.ends).toEqual(["completed"]);

  api.isSinLista = true;
  setActivos([jkanime]);
  await advance(minute);
  expect(deQuien(api.ultimos)).toEqual([a, j]);
  expect(api.ends).toEqual(["completed", "completed"]);
  // Y desde ahí, cada 4 horas como siempre.
  const { length } = sites[j].visits;
  await advance(3 * hour);
  expect(sites[j].visits).toHaveLength(length);
});

test("en medio de una, deja de leer el que se apagó y la termina con los que quedan, sin repetir lo leído", async () => {
  const { api, sites, setActivos } = await open(
    {
      activos: [animeav1, tercerSitio, jkanime],
      fichas: { uno: [a, f], dos: [a, f], tres: [a, f] },
    },
    ({ sites }) => {
      for (const id of [a, f]) sites[id].delay = second;
    },
  );
  await vi.waitFor(async () => {
    await advance(second);
    expect(slugsOf(api.uploads)).toEqual(["uno"]);
  });
  const before = sites[a].visits.length;

  setActivos([tercerSitio, jkanime]);
  await advance(2 * minute);

  // Como mucho, la página que ya estaba abierta.
  expect(sites[a].visits.length).toBeLessThanOrEqual(before + 1);
  expect(sites[f].slugs().slice(0, 2)).toEqual([home, horario]);
  expect(sites[f].slugs()).toContain("tres");
  expect(api.ends).toEqual(["cancelled", "completed"]);
  expect(deQuien(api.ultimos)).toEqual([a, f]);
});

describe("si se esperaba la verificación de uno que se apagó", () => {
  const caido = { activos: [animeav1, jkanime], fichas: { karin: [a, j] } };

  test("deja de esperarla, y la Revisión sigue en otro", async () => {
    const { api, setActivos } = await open(caido, ({ sites }) => {
      sites[a].respond = () => down;
      sites[j].respond = () => verificationPage;
    });
    await advance(9 * minute);
    expect(api.ends).toEqual([]);

    setActivos([tercerSitio]);
    await advance(minute);
    expect(api.ends).toEqual(["cancelled", "completed"]);
    expect(deQuien(api.ultimos)).toEqual([f]);
  });

  test("si la pidió el Usuario, tampoco tiene que pedirla otra vez", async () => {
    const world = await open({ activos: [jkanime], fichas: { karin: [j] } });
    const { api, sites, revision, setActivos } = world;
    await advance(20 * minute);
    expect(api.ends).toEqual(["completed"]);
    sites[j].respond = () => verificationPage;
    expect(await revision.reviseNow()).toBe(true);
    await advance(minute);
    expect(api.ends).toEqual(["completed"]);

    setActivos([tercerSitio]);
    await advance(minute);
    expect(api.ends).toEqual(["completed", "cancelled", "completed"]);
  });
});

test("si se canceló porque no se podía usar ninguno, empieza en cuanto se activa otro", async () => {
  const { api, setActivos } = await open(
    { activos: [animeav1], fichas: { karin: [a] } },
    ({ sites }) => {
      sites[a].respond = () => down;
    },
  );
  await advance(minute);
  expect(api.ends).toEqual(["cancelled"]);

  setActivos([animeav1, jkanime]);
  await advance(minute);
  expect(api.ends).toEqual(["cancelled", "completed"]);
  expect(deQuien(api.ultimos)).toEqual([j]);
});

test("lo que quedó por leer de uno que se apagó no se lee, aunque vuelva a responder", async () => {
  const { api, sites, setActivos } = await open(
    { activos: [animeav1, jkanime], fichas: { karin: [a, j] } },
    ({ sites }) => {
      sites[a].respond = () => down;
    },
  );
  await advance(minute);
  expect(deQuien(api.ultimos)).toEqual([j]);

  setActivos([jkanime]);
  sites[a].respond = sites[a].normal;
  const before = sites[a].visits.length;
  await advance(hour);
  expect(sites[a].visits.length).toBe(before);
  expect(api.lateUploads).toEqual([]);
});

test("antes de comprobar la sesión, y al cerrar la app, no empieza ninguna", async () => {
  const { api, revision, setActivos } = setUp({ activos: [animeav1], fichas: { karin: [a] } });
  setActivos([jkanime]);
  await advance(minute);
  expect(api.requests).toEqual([]);

  revision.sessionChecked({ offline: false });
  await advance(0);
  const stopped = revision.stop();
  setActivos([animeav1]);
  await advance(minute);
  await stopped;
  expect(api.names().filter((name) => name === "POST /revision/lock")).toHaveLength(1);
});
