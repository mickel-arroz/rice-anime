import { join } from "node:path";
import {
  type FichaPorEmparejar,
  porSitio,
  type RevisionStatus,
  type Seguimiento,
} from "@rice-anime/shared";
import { expect, onTestFinished, test, vi } from "vitest";
import type { SitioReading, SitiosState } from "../shared/sitios.ts";
import { dir, downloading, prepareDescargas } from "./descargas/testing-descargas.ts";
import { enJkanime, getActivosDeLaApp, sitiosCon } from "./testing.ts";
import { createUsuarioServices } from "./usuario-services.ts";

/* Cada lista de la API se pide una sola vez a la vez, la pida quien la pida. */

prepareDescargas();

const now = "2026-12-25T10:00:00.000Z";
const seguido = (slug: string, createdAt = now): Seguimiento => ({
  ...{ ...enJkanime(slug), fichas: [enJkanime(slug)], isSoloEnRespaldo: false },
  ...{ title: slug, imageUrl: null, startEpisodio: 1, createdAt },
  ...{ lastEpisodio: null, recentEpisodios: [] },
});

const listas = [
  "/seguimientos",
  "/ultimos-agregados",
  "/animes-nuevos",
  "/descargas",
  "/dispositivos",
  "/vistos",
] as const;

const settle = async () => {
  for (let turn = 0; turn < 20; turn++) await new Promise(setImmediate);
};

/** Los servicios de un Usuario, con una API que decide lo que responde al llegar la petición y puede retenerlo. */
function setUp() {
  const world = {
    seguimientos: [seguido("karin")],
    /** Lo que falta buscar en AnimeAV1. */
    faltan: [] as FichaPorEmparejar[],
    /** Cada petición, en orden. */
    requests: [] as string[],
    /** Las que llegó a haber a la vez de cada una. */
    most: {} as Record<string, number>,
    /** Se espera antes de responder. */
    hold: async (_name: string) => {},
    /** Las que fallan. */
    broken: [] as string[],
    /** Las veces que se pidió. */
    count: (name: string) => world.requests.filter((one) => one === name).length,
    /** Lo que se fue viendo de los que sigue. */
    seguidos: [] as (string[] | undefined)[],
    changes: 0,
  };
  const status: RevisionStatus = {
    ...{ now, lastCompletedAt: now, nextAt: "2099-01-01T00:00:00.000Z" },
    ...{ manualAt: null, ultimosAt: now, running: null },
  };
  const answers: Record<string, () => unknown> = {
    "GET /vistos": () => ({ version: 0, vistos: [] }),
    "DELETE /vistos/jkanime/bleach": () => ({
      version: 1,
      seguimiento: seguido("bleach", "2026-12-20T10:00:00.000Z"),
    }),
    "DELETE /vistos/jkanime/karin": () => ({ version: 2, seguimiento: seguido("karin") }),
    "GET /seguimientos": () => world.seguimientos,
    "POST /revision/lock": () => ({ status, fichas: null }),
    "GET /emparejamientos/faltan/animeav1": () => world.faltan,
    "PUT /emparejamientos/jkanime/karin/animeav1": () => {
      world.faltan = [];
      return { result: "missing" };
    },
    "PUT /seguimientos/jkanime/bleach": () => {
      world.seguimientos = [seguido("bleach"), ...world.seguimientos];
      return seguido("bleach");
    },
  };
  const open: Record<string, number> = {};
  const request = async (path: string, init?: RequestInit) => {
    const name = `${init?.method ?? "GET"} ${path}`;
    world.requests.push(name);
    open[name] = (open[name] ?? 0) + 1;
    world.most[name] = Math.max(world.most[name] ?? 0, open[name]);
    const response = world.broken.includes(name)
      ? new Response(null, { status: 500 })
      : Response.json(answers[name]?.() ?? []);
    await world.hold(name);
    open[name]--;
    return response;
  };

  const fine = { needsVerification: false, isBlocked: false, caida: null };
  const sitios = {
    getState: (): SitiosState => porSitio(() => fine),
    restUntil: () => {},
    readInicio: async () => ({ status: "read" as const, value: { ultimos: [], nuevos: [] } }),
    hasHorario: () => false,
    readHorario: async () => ({ status: "read" as const, value: null }),
    readAnime: async () => ({ status: "read" as const, value: null }),
    readBusqueda: async (): Promise<SitioReading<never[]>> => ({ status: "read", value: [] }),
  };
  const ignore = () => {};
  const changed = () => void world.changes++;
  const services = createUsuarioServices({
    request,
    catalogo: { ensureSaved: async () => {} },
    seguimientos: {
      onFailure: ignore,
      onChange: ({ seguimientos }) => {
        changed();
        world.seguidos.push(seguimientos?.map(({ slug }) => slug));
      },
    },
    vistos: { onFailure: ignore, onChange: changed },
    ultimosAgregados: { onChange: changed },
    animesNuevos: {
      avisos: {
        file: join(dir, "animes-nuevos.json"),
        ...{ ajuste: { isEnabled: () => true, enabledAt: () => null } },
        ...{ isInFront: () => false, notify: ignore },
      },
      ...{ onFailure: ignore, onChange: changed },
    },
    dispositivos: { checkSession: ignore, onChange: changed },
    revision: {
      getActivos: getActivosDeLaApp,
      hasInternet: async () => true,
      sitios,
      onEpisodiosSaved: ignore,
      onChange: ignore,
    },
    emparejador: {
      ...{ reader: sitios, getActivos: getActivosDeLaApp, getSitios: () => sitiosCon(() => null) },
      ...{ file: join(dir, "paso.json"), onChange: ignore },
    },
    validador: {
      openRoot: async () => ({ ok: false, path: null, problem: "missing" }),
      onChange: ignore,
    },
    descargas: {
      descargar: () => async () => ({ status: "cancelled" }),
      ...{ shareCarpeta: () => false, releaseCarpeta: ignore, adoptCarpeta: ignore },
      comprobar: async () => null,
      buscarVideos: async () => ({ status: "no-folder", path: null, problem: "missing" }),
      ...{
        registroFile: join(dir, "registro.json"),
        colaFile: join(dir, "cola.json"),
        pausaFile: join(dir, "pausa.json"),
      },
      ...{ notifyDownloaded: ignore, notifyFailed: ignore, notifyChoose: ignore },
      ...{ notifyWaiting: ignore, onChange: changed, onProgress: ignore },
    },
  });
  onTestFinished(services.dispose);
  /** Retiene lo que se pida desde ahora de esas, hasta que se llame a lo que devuelve. */
  const holdOnly = (...names: string[]) => {
    const { promise, resolve } = Promise.withResolvers<void>();
    world.hold = (name) => (names.includes(name) ? promise : Promise.resolve());
    return () => {
      world.hold = async () => {};
      resolve();
    };
  };
  return { world, services, holdOnly };
}

test("por muchas veces que se pidan, hay una carga en curso y como mucho otra después", async () => {
  const { world, services, holdOnly } = setUp();
  const names = listas.map((path) => `GET ${path}`);
  const release = holdOnly(...names);
  services.sessionChecked(downloading);
  for (let time = 0; time < 5; time++) {
    services.sessionChecked(downloading);
    services.ultimosAgregados.reload();
    services.episodiosSaved(enJkanime("karin"));
  }
  await settle();
  expect(names.map(world.count)).toEqual([1, 1, 1, 1, 1, 1]);

  release();
  await settle();
  expect(names.map(world.count)).toEqual([2, 2, 2, 2, 2, 2]);
  expect(names.map((name) => world.most[name])).toEqual([1, 1, 1, 1, 1, 1]);
});

test("lo que se pide durante una carga trae lo que haya desde entonces, y no lo de antes", async () => {
  const { world, services, holdOnly } = setUp();
  const release = holdOnly("GET /seguimientos");
  services.sessionChecked(downloading);
  // Lo siguió en otro Dispositivo, con la primera respuesta ya decidida.
  world.seguimientos = [seguido("toriko")];
  const slugs = () => services.seguimientos.getState().seguimientos?.map(({ slug }) => slug);
  const asked = [services.seguimientos.reload(), services.seguimientos.reload()].map((reloaded) =>
    reloaded.then(slugs),
  );

  release();

  expect(await Promise.all(asked)).toEqual([["toriko"], ["toriko"]]);
  expect(world.count("GET /seguimientos")).toBe(2);
});

test("lo que se acaba de seguir no desaparece al llegar una carga de antes, con otra ya pendiente", async () => {
  const { world, services, holdOnly } = setUp();
  services.sessionChecked(downloading);
  await settle();
  const release = holdOnly("GET /seguimientos");
  services.seguimientos.reload();
  services.seguimientos.reload();

  await services.seguimientos.follow(enJkanime("bleach"), 1);
  const from = world.seguidos.findIndex((slugs) => slugs?.includes("bleach"));
  expect(from).toBeGreaterThan(0);
  release();
  await settle();

  const shown = world.seguidos.slice(from);
  expect(shown).toEqual(shown.map(() => ["bleach", "karin"]));
  expect(world.count("GET /seguimientos")).toBe(3);
});

test("al cerrar sesión no se pide lo pendiente, ni cambia nada lo que estaba en curso", async () => {
  const { world, services, holdOnly } = setUp();
  const names = listas.map((path) => `GET ${path}`);
  const release = holdOnly(...names);
  services.sessionChecked(downloading);
  services.sessionChecked(downloading);
  services.ultimosAgregados.reload();
  await settle();

  services.dispose();
  const { changes } = world;
  const asked = world.requests.length;
  release();
  await settle();

  expect(world.changes).toBe(changes);
  expect(world.requests).toHaveLength(asked);
});

test.each(listas)("si %s falla, o tarda, las demás se cargan igual", async (path) => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { world, services, holdOnly } = setUp();
  const failed = () => [
    services.seguimientos.getState().failed,
    services.ultimosAgregados.getState().failed,
    services.animesNuevos.getState().failed,
    services.descargas.getState().failed,
    services.dispositivos.getState().failed,
    services.vistos.getState().failed,
  ];
  world.broken = [`GET ${path}`];
  services.sessionChecked(downloading);
  await settle();
  expect(failed()).toEqual(listas.map((one) => one === path));

  world.broken = [];
  const release = holdOnly(`GET ${path}`);
  services.sessionChecked(downloading);
  services.sessionChecked(downloading);
  await settle();
  const others = listas.filter((one) => one !== path && one !== "/ultimos-agregados");
  expect(others.map((one) => world.count(`GET ${one}`))).toEqual(others.map(() => 3));

  release();
  await settle();
  expect(failed()).toEqual(listas.map(() => false));
});

test("al abrir se pide cada cosa una vez, y en cada Sincronización solo lo que pudo cambiar", async () => {
  const { world, services } = setUp();
  services.sessionChecked(downloading);
  await settle();
  expect(world.requests.toSorted()).toEqual([
    "GET /animes-nuevos",
    "GET /descargas",
    "GET /dispositivos",
    "GET /emparejamientos/faltan/animeav1",
    "GET /seguimientos",
    "GET /ultimos-agregados",
    "GET /vistos",
    "POST /revision/lock",
  ]);

  world.requests.length = 0;
  services.sessionChecked(downloading);
  await settle();
  expect(world.requests.toSorted()).toEqual([
    "GET /animes-nuevos",
    "GET /descargas",
    "GET /dispositivos",
    "GET /seguimientos",
    "GET /vistos",
  ]);
});

test("quien busca los Animes en AnimeAV1 no pide los Seguimientos aparte", async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
  onTestFinished(() => void vi.useRealTimers());
  const { world, services, holdOnly } = setUp();
  world.faltan = [{ ...enJkanime("karin"), title: "Karin" }];
  services.sessionChecked(downloading);
  await settle();
  const release = holdOnly("GET /seguimientos");
  for (let second = 0; second < 60; second++) {
    await vi.advanceTimersByTimeAsync(1000);
    await settle();
  }
  expect(world.requests).toContain("PUT /emparejamientos/jkanime/karin/animeav1");
  release();
  await settle();

  expect(world.most["GET /seguimientos"]).toBe(1);
  expect(services.emparejador.getState()).toEqual({
    ...{ status: "finished", passed: 0, siguen: ["karin"] },
  });
});

test("al quitar la marca de Visto, el que vuelve se ve enseguida, y luego se pregunta qué hay que bajar", async () => {
  const { world, services } = setUp();
  world.seguimientos.push(seguido("toriko", "2026-12-10T10:00:00.000Z"));
  services.sessionChecked(downloading);
  await settle();
  world.requests.length = 0;
  world.seguidos.length = 0;

  expect(await services.vistos.remove(enJkanime("bleach"))).toBe(true);
  await settle();
  // En su lugar, que es el de su fecha.
  expect(world.seguidos).toEqual([["karin", "bleach", "toriko"]]);
  expect(world.requests[0]).toBe("DELETE /vistos/jkanime/bleach");
  expect(world.count("GET /descargas")).toBe(1);
  expect(world.count("GET /seguimientos")).toBe(0);

  // El que ya lo veía otra vez sigue como estaba.
  world.requests.length = 0;
  expect(await services.vistos.remove(enJkanime("karin"))).toBe(true);
  await settle();
  expect(world.requests).toEqual(["DELETE /vistos/jkanime/karin"]);
  expect(world.seguidos).toHaveLength(1);
});
