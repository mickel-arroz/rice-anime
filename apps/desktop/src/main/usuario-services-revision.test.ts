import { join } from "node:path";
import {
  type AnimeNuevo,
  animeav1,
  type FichaPorEmparejar,
  hourMs,
  minuteMs,
  type RevisionStatus,
  type Seguimiento,
  secondMs,
  sitiosActivos,
  type VistoEnIndice,
} from "@rice-anime/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SitioReading, SitiosState } from "../shared/sitios.ts";
import type { DescargasOptions } from "./descargas/descargas.ts";
import { dir, downloading, enCola, prepareDescargas } from "./descargas/testing-descargas.ts";
import { enJkanime, sitiosCon } from "./testing.ts";
import { createUsuarioServices } from "./usuario-services.ts";

prepareDescargas();
beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "Date"],
    now: Date.parse("2026-12-25T10:00:00Z"),
  });
});
afterEach(() => void vi.useRealTimers());

/** Deja que terminen las escrituras en el disco, que no dependen del reloj. */
const settle = async () => {
  for (let turn = 0; turn < 20; turn++) await new Promise(setImmediate);
};
const advance = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms);
  await settle();
};

/**
 * Los servicios de un Usuario mientras otro Dispositivo revisa. Tiene en la cola un Episodio que espera la
 * verificación de jkanime.
 */
async function openWhileOtherRevises(options: Partial<Pick<DescargasOptions, "descargar">> = {}) {
  const world = {
    activos: sitiosActivos,
    seguimientos: [] as Seguimiento[],
    cola: [enCola("karin", "Karin", 1)],
    /** La última Revisión completada. */
    last: Date.now() - hourMs,
    /** Los Últimos agregados que subió. */
    ultimosAt: Date.now() - hourMs,
    running: "elsewhere" as RevisionStatus["running"],
    /** Las veces que se pidieron los Animes nuevos. */
    nuevos: 0,
    /** Y las que se pidió lo que sigue. */
    seguidos: 0,
    /** Los que da la API, y los avisos que salieron. */
    animesNuevos: [] as AnimeNuevo[],
    avisos: [] as string[],
    vistos: [] as VistoEnIndice[],
    /** Lo que responde la API a lo demás. */
    respuestas: {} as Record<string, () => unknown>,
    /** Lo que se le pidió a la API. */
    pedidos: [] as string[],
    /** Las veces que se intentó bajar el Episodio. */
    attempts: 0,
    /** Lo que falta buscar en AnimeAV1, y las Fichas que se visitaron ahí. */
    faltan: [] as FichaPorEmparejar[],
    visited: [] as string[],
  };
  const status = (): RevisionStatus => ({
    now: new Date().toISOString(),
    lastCompletedAt: new Date(world.last).toISOString(),
    nextAt: new Date(world.last + 4 * hourMs).toISOString(),
    manualAt: null,
    ultimosAt: new Date(world.ultimosAt).toISOString(),
    running: world.running,
  });
  const answers: Record<string, () => unknown> = {
    "GET /revision": status,
    "POST /revision/lock": () => ({ status: status(), fichas: world.running ? null : [] }),
    "POST /revision/end": () => {
      world.last = Date.now();
      return status();
    },
    "GET /descargas": () => world.cola,
    "GET /seguimientos": () => {
      world.seguidos++;
      return world.seguimientos;
    },
    "GET /animes-nuevos": () => {
      world.nuevos++;
      return world.animesNuevos;
    },
    "GET /vistos": () => ({ version: world.vistos.length, vistos: world.vistos }),
    "GET /emparejamientos/faltan/animeav1": () => world.faltan,
    "PUT /seguimientos/jkanime/bleach": () => {
      world.faltan = [{ ...enJkanime("bleach"), title: "Bleach" }];
      return {
        ...{ ...enJkanime("bleach"), fichas: [enJkanime("bleach")], title: "Bleach" },
        ...{ imageUrl: null, isSoloEnRespaldo: false, startEpisodio: 1 },
        ...{ createdAt: new Date().toISOString(), lastEpisodio: null, recentEpisodios: [] },
      };
    },
    "PUT /emparejamientos/jkanime/bleach/animeav1": () => {
      world.faltan = [];
      return { result: "missing" };
    },
  };
  const request = async (path: string, init?: RequestInit) => {
    const name = `${init?.method ?? "GET"} ${path}`;
    world.pedidos.push(name);
    return Response.json((answers[name] ?? world.respuestas[name])?.() ?? []);
  };

  const fine = { needsVerification: false, isBlocked: false, caida: null };
  const nothing = async (): Promise<SitioReading<never[]>> => ({ status: "read", value: [] });
  const sitios = {
    getState: (): SitiosState => ({ animeav1: fine, jkanime: fine }),
    restUntil: () => {},
    readInicio: async () => ({
      status: "read" as const,
      value: { ultimos: [], nuevos: [] },
    }),
    hasHorario: () => false,
    readHorario: async () => ({ status: "read" as const, value: null }),
    readAnime: async ({ slug }: { slug: string }) => {
      world.visited.push(slug);
      return { status: "read" as const, value: null };
    },
    readBusqueda: nothing,
  };
  const ignore = () => {};
  const descargar: DescargasOptions["descargar"] = () => async () => {
    world.attempts++;
    return {
      status: "apart",
      cause: { name: "verification", sitio: "jkanime" },
      enPrincipal: "no-episodio",
      porElegir: null,
      untilSolved: () => new Promise(ignore),
    };
  };
  const services = createUsuarioServices({
    request,
    catalogo: { ensureSaved: async () => {} },
    seguimientos: { onFailure: ignore, onChange: ignore },
    vistos: { onFailure: ignore, onChange: ignore },
    ultimosAgregados: { onChange: ignore },
    animesNuevos: {
      avisos: {
        file: join(dir, "animes-nuevos.json"),
        ...{ ajuste: { isEnabled: () => true, enabledAt: () => null }, isInFront: () => false },
        notify: (_title, body) => world.avisos.push(body),
      },
      ...{ onFailure: ignore, onChange: ignore },
    },
    dispositivos: { checkSession: async () => {}, onChange: ignore },
    revision: {
      ...{ hasInternet: async () => true, sitios, getActivos: () => world.activos },
      ...{ onEpisodiosSaved: ignore, onChange: ignore },
    },
    emparejador: {
      ...{
        reader: sitios,
        getActivos: () => world.activos,
        getSitios: () => sitiosCon(() => null),
      },
      ...{ file: join(dir, "paso.json"), onChange: ignore },
    },
    validador: {
      openRoot: async () => ({ ok: false, path: null, problem: "missing" }),
      onChange: ignore,
    },
    descargas: {
      ...{
        descargar: options.descargar ?? descargar,
        shareCarpeta: () => false,
        releaseCarpeta: ignore,
        adoptCarpeta: ignore,
        comprobar: async () => null,
        buscarVideos: async () => ({ status: "no-folder", path: null, problem: "missing" }),
      },
      ...{
        registroFile: join(dir, "registro.json"),
        colaFile: join(dir, "cola.json"),
        pausaFile: join(dir, "pausa.json"),
      },
      ...{ notifyDownloaded: ignore, notifyFailed: ignore, notifyChoose: ignore },
      ...{ notifyWaiting: ignore, onChange: ignore, onProgress: ignore },
    },
  });
  services.sessionChecked(downloading);
  await settle();
  await advance(secondMs);
  return { world, services };
}

test("cuando otro Dispositivo completa una Revisión, los apartados se vuelven a probar una vez", async () => {
  const { world, services } = await openWhileOtherRevises();
  expect(services.descargas.getState().apartados).toHaveLength(1);
  expect(world.attempts).toBe(1);

  // Que suba la lista no es terminar.
  world.ultimosAt = Date.now();
  await advance(2 * minuteMs);
  expect(world.attempts).toBe(1);

  Object.assign(world, { last: Date.now(), running: null });
  await advance(2 * minuteMs);
  expect(world.attempts).toBe(2);
  await advance(hourMs);
  expect(world.attempts).toBe(2);
  services.dispose();
});

test("si cambian los Sitios activos, se prueban otra vez los apartados y se vuelve a cargar lo que se ve", async () => {
  const { world, services } = await openWhileOtherRevises();
  const { nuevos, seguidos, pedidos } = world;
  world.pedidos = [];

  services.activosChanged();
  await advance(secondMs);
  expect(world.attempts).toBe(2);
  expect(pedidos).toContain("GET /ultimos-agregados");
  expect(new Set(world.pedidos)).toEqual(
    new Set([
      ...["GET /seguimientos", "GET /vistos", "GET /ultimos-agregados", "GET /animes-nuevos"],
      "GET /descargas",
    ]),
  );
  expect([world.nuevos, world.seguidos]).toEqual([nuevos + 1, seguidos + 1]);
  services.dispose();
});

test("también se busca en AnimeAV1 lo que falte emparejar", async () => {
  const { world, services } = await openWhileOtherRevises();
  world.faltan = [{ ...enJkanime("bleach"), title: "Bleach" }];
  await advance(hourMs);
  expect(world.visited).toEqual([]);

  Object.assign(world, { last: Date.now(), running: null });
  await advance(2 * minuteMs);
  expect(world.visited).toEqual(["bleach"]);
  services.dispose();
});

test("un Anime que se empieza a seguir desde jkanime se busca enseguida en AnimeAV1", async () => {
  const { world, services } = await openWhileOtherRevises();
  await advance(minuteMs);

  await services.seguimientos.follow(enJkanime("bleach"), 1);
  await advance(minuteMs);

  expect(world.visited).toEqual(["bleach"]);
  services.dispose();
});

test("los Animes nuevos se vuelven a cargar cuando otro sube la lista, y cuando termina", async () => {
  const { world, services } = await openWhileOtherRevises();
  const loaded = world.nuevos;
  expect(loaded).toBeGreaterThan(0);

  world.ultimosAt = Date.now();
  await advance(2 * minuteMs);
  expect(world.nuevos).toBe(loaded + 1);

  // Los que no tenían Episodios se leen al final.
  Object.assign(world, { last: Date.now(), running: null });
  await advance(2 * minuteMs);
  expect(world.nuevos).toBe(loaded + 2);
  services.dispose();
});

test("lo que sigue se vuelve a cargar al completar la Revisión: un Anime puede terminar sin sacar otro Episodio", async () => {
  const { world, services } = await openWhileOtherRevises();
  Object.assign(world, { last: Date.now(), running: null });
  await advance(2 * minuteMs);
  const [loaded, before] = [world.seguidos, world.last];

  // La siguiente la hace esta PC.
  await advance(4 * hourMs + 20 * minuteMs);

  expect(world.last).toBeGreaterThan(before);
  // Con los Últimos agregados, y al terminar.
  expect(world.seguidos).toBe(loaded + 2);
  services.dispose();
});

test("también al seguir uno", async () => {
  const { world, services } = await openWhileOtherRevises();
  const loaded = world.nuevos;

  await services.seguimientos.follow(enJkanime("bleach"), 1);
  await settle();

  expect(world.nuevos).toBe(loaded + 1);
  services.dispose();
});

test("de los Animes nuevos se avisa cuando otro completa la Revisión, no cuando sube la lista", async () => {
  const { world, services } = await openWhileOtherRevises();
  const nuevo = (slug: string): AnimeNuevo => ({
    ...{ ...enJkanime(slug), fichas: [enJkanime(slug)], title: slug },
    ...{ imageUrl: null, since: new Date().toISOString() },
  });
  // La primera desde que se usa la app: ya estaban.
  world.animesNuevos = [nuevo("karin")];
  world.last = Date.now();
  await advance(2 * minuteMs);
  expect(world.avisos).toEqual([]);

  world.animesNuevos = [nuevo("trigun"), nuevo("karin")];
  world.ultimosAt = Date.now();
  await advance(2 * minuteMs);
  expect(world.avisos).toEqual([]);

  Object.assign(world, { last: Date.now(), running: null });
  await advance(2 * minuteMs);
  expect(world.avisos).toEqual(["trigun"]);
  services.dispose();
});

test("no se avisa de un Anime nuevo que ya es Visto", async () => {
  const { world, services } = await openWhileOtherRevises();
  world.last = Date.now();
  await advance(2 * minuteMs);
  const bleach = { ...enJkanime("bleach"), fichas: [enJkanime("bleach")], title: "Bleach" };
  const now = new Date().toISOString();
  world.vistos = [{ fichas: bleach.fichas, calificacion: 4, markedAt: now }];
  world.animesNuevos = [{ ...bleach, imageUrl: null, since: now }];
  services.sessionChecked(downloading);
  Object.assign(world, { last: Date.now(), running: null });
  await advance(2 * minuteMs);
  expect(services.animesNuevos.getState().animes).toHaveLength(1);
  expect(world.avisos).toEqual([]);
  services.dispose();
});

test("no se avisa de un Anime que vuelve a ser nuevo porque se dejó de seguir en otro Dispositivo", async () => {
  const { world, services } = await openWhileOtherRevises();
  world.last = Date.now();
  await advance(2 * minuteMs);
  await services.seguimientos.follow(enJkanime("bleach"), 1);

  world.animesNuevos = [
    {
      ...{ ...enJkanime("bleach"), fichas: [enJkanime("bleach")], title: "Bleach" },
      ...{ imageUrl: null, since: new Date().toISOString() },
    },
  ];
  Object.assign(world, { last: Date.now(), running: null });
  await advance(2 * minuteMs);
  expect(world.avisos).toEqual([]);
  services.dispose();
});

/** Karin, que sigue desde el 1, baja de jkanime cuando se apaga, y la Cola deja de traerla. */
async function openBajandoDeUnoApagado() {
  const seguido: Seguimiento = {
    ...{ ...enJkanime("karin"), fichas: [enJkanime("karin")], title: "Karin", imageUrl: null },
    ...{ isSoloEnRespaldo: false, startEpisodio: 1, createdAt: "2026-12-01T00:00:00.000Z" },
    ...{ lastEpisodio: null, recentEpisodios: [] },
  };
  const opened = await openWhileOtherRevises({
    descargar:
      () =>
      async ({ onStage, signal }) => {
        const origen = { sitio: "jkanime" as const, videoServer: "Uno" };
        const received = { receivedBytes: 1, totalBytes: 2, bytesPerSecond: null, resumed: null };
        onStage({ name: "downloading", origen, ...received });
        await new Promise((resolve) => signal.addEventListener("abort", resolve));
        return { status: "cancelled" };
      },
  });
  const { world, services } = opened;
  world.seguimientos = [seguido];
  await services.seguimientos.reload();
  Object.assign(world, { activos: [animeav1], cola: [] });
  services.activosChanged();
  await advance(secondMs);
  const isBajando = () => services.descargas.getState().current !== null;
  expect(isBajando()).toBe(true);
  return { ...opened, seguido, isBajando };
}

test("la que ya bajaba de un Sitio que se apagó se corta si deja de seguir el Anime", async () => {
  const { services, seguido, isBajando } = await openBajandoDeUnoApagado();
  await services.seguimientos.unfollow(seguido);
  await advance(secondMs);
  expect(isBajando()).toBe(false);
  services.dispose();
});

test("también si lo deja de seguir en otro Dispositivo, o si cambia a uno posterior el de inicio", async () => {
  for (const seguimientos of [[], [{ startEpisodio: 2 }]]) {
    const { world, services, seguido, isBajando } = await openBajandoDeUnoApagado();
    world.seguimientos = seguimientos.map((change) => ({ ...seguido, ...change }));
    services.sessionChecked(downloading);
    await advance(secondMs);
    expect(isBajando()).toBe(false);
    services.dispose();
  }
});

test("y termina si lo marca como Visto", async () => {
  const { world, services, seguido, isBajando } = await openBajandoDeUnoApagado();
  const { fichas, createdAt: markedAt } = seguido;
  const visto = { fichas, calificacion: 4, markedAt };
  world.respuestas["PUT /vistos/jkanime/karin"] = () => {
    Object.assign(world, { seguimientos: [], vistos: [visto] });
    return { version: 1, visto };
  };
  expect(await services.vistos.mark(seguido, 4)).toBe(true);
  await advance(secondMs);
  expect(services.seguimientos.getState().seguimientos).toEqual([]);
  expect(isBajando()).toBe(true);
  services.dispose();
});
