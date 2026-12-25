import {
  type AnimeAtrasado,
  type EmparejamientoRequest,
  type FichaRef,
  type FichaUpload,
  fichaKey,
  fichaUpload,
  type ListedEpisodios,
  type RevisionStatus,
  revisionEnd,
  type SitioId,
  type UltimoAgregado,
  ultimosAgregadosUpload,
} from "@rice-anime/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { RevisionState } from "../shared/revision.ts";
import { noDisponible } from "../shared/sitios.ts";
import { createRevision, type Revision } from "./revision.ts";
import type { Page, SitioAdapter } from "./sitios/adapter.ts";
import { createAnimeav1Adapter } from "./sitios/animeav1/adapter.ts";
import { animePage, fixture, upTo } from "./sitios/animeav1/testing.ts";
import { createSitioBrowser, type VerificationWindowEvents } from "./sitios/browser.ts";
import { createJkanimeAdapter } from "./sitios/jkanime/adapter.ts";
import {
  episodioPageJson,
  fixture as jkanimeFixture,
  verificationPage,
} from "./sitios/jkanime/testing.ts";
import { createSitioReader } from "./sitios/sitio-reader.ts";
import { createSitios } from "./sitios/sitios.ts";
import { enJkanime } from "./testing.ts";

const second = 1000;
const minute = 60 * second;
const hour = 60 * minute;
const start = Date.parse("2026-12-23T10:00:00.000Z");
const at = (ms: number) => new Date(start + ms).toISOString();
/** Cómo se anotan las visitas al inicio y al horario. */
const home = "(inicio)";
const horario = "(horario)";
const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers({ now: start });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/**
 * La Revisión de la API, con su candado y su propio reloj. Se la usa por HTTP, como la real. Las de
 * `enRespaldo` son la otra Ficha del Anime que tiene el mismo slug en AnimeAV1.
 */
function fakeApi(fichas: FichaRef[], enRespaldo: FichaRef[]) {
  const guardada = (ficha: FichaRef) => ({
    ...ficha,
    expected: null,
    listed: { count: 12, last: 12 } as ListedEpisodios | null,
    revisedAt: null as number | null,
  });
  const api = {
    /** Lo que el reloj de la API va adelantado al de este Dispositivo. */
    skew: 0,
    last: null as number | null,
    /** Cuándo se guardaron los últimos Últimos agregados, y si fue con el candado de ahora. */
    ultimosAt: null as number | null,
    hasUltimos: false,
    lock: null as { by: "here" | "elsewhere"; expiresAt: number } | null,
    fichas: fichas.map(guardada),
    enRespaldo: enRespaldo.map(guardada),
    fail: null as "offline" | number | null,
    /** Se espera antes de atender cada petición. */
    hold: async (_name: string) => {},
    /** Cada petición, con el segundo en que llegó. */
    requests: [] as [number, string][],
    /** Lo que subió la Revisión, por slug. */
    uploads: [] as [string, FichaUpload][],
    /** Lo que se subió al Catálogo sin el candado. */
    lateUploads: [] as [string, FichaUpload][],
    /** Cada lista de Últimos agregados que llegó. */
    ultimos: [] as UltimoAgregado[][],
    /** Las que llegaron sin el candado. No las acepta si la suya ya es de AnimeAV1. */
    lateUltimos: [] as UltimoAgregado[][],
    keepsUltimos: false,
    ends: [] as string[],
    /** Los Animes de AnimeAV1 que van atrasados. */
    atrasados: [] as Pick<AnimeAtrasado, "slug" | "needsSearch">[],
    /** Lo que se dijo al buscar cada uno en jkanime, y lo que decide la API. */
    busquedas: [] as [string, EmparejamientoRequest][],
    result: "paired" as "paired" | "missing" | "unclear",
    /** Las que se hicieron, sin la hora. */
    names: () => api.requests.map(([, name]) => name),
    request: async (path: string, init?: RequestInit): Promise<Response> => {
      const name = `${init?.method ?? "GET"} ${path}`;
      api.requests.push([(Date.now() - start) / second, name]);
      await api.hold(name);
      if (api.fail === "offline") throw new Error("Sin conexión");
      if (api.fail) return new Response(null, { status: api.fail });
      return answer(name, init);
    },
  };
  const now = () => Date.now() + api.skew;
  const lockNow = () => (api.lock && api.lock.expiresAt > now() ? api.lock.by : null);
  const status = (): RevisionStatus => ({
    now: new Date(now()).toISOString(),
    lastCompletedAt: api.last === null ? null : new Date(api.last).toISOString(),
    nextAt: api.last === null ? null : new Date(api.last + 4 * hour).toISOString(),
    manualAt: api.last === null ? null : new Date(api.last + 15 * minute).toISOString(),
    ultimosAt: api.ultimosAt === null ? null : new Date(api.ultimosAt).toISOString(),
    running: lockNow(),
  });
  const renew = () => {
    api.lock = { by: "here", expiresAt: now() + 30 * minute };
  };
  const porRevisar = ({ revisedAt, ...ficha }: (typeof api.fichas)[number]) => ({
    ...ficha,
    alreadyRevised: revisedAt !== null && now() - revisedAt < hour && revisedAt > (api.last ?? 0),
  });
  const respaldosOf = (slug: string) =>
    api.enRespaldo.filter((one) => one.slug === slug).map(porRevisar);
  const conflict = () => new Response(null, { status: 409 });

  const answer = (name: string, init?: RequestInit) => {
    const [, route, sitio, slug = ""] = /^PUT (\/revision)?\/fichas\/(\w+)\/(.+)$/.exec(name) ?? [];
    if (sitio) {
      if (route && lockNow() !== "here") return conflict();
      const upload = fichaUpload(sitio as SitioId).parse(JSON.parse(String(init?.body)));
      (route ? api.uploads : api.lateUploads).push([slug, upload]);
      if (route) renew();
      const saved = [...api.fichas, ...api.enRespaldo].find(
        (one) => fichaKey(one) === `${sitio}/${slug}`,
      );
      if (saved && upload.listed) {
        saved.listed = upload.listed;
        if (route) saved.revisedAt = now();
      }
      return new Response(null, { status: 204 });
    }
    const [, buscado] = /^PUT \/emparejamientos\/animeav1\/(.+)\/jkanime$/.exec(name) ?? [];
    if (buscado) {
      api.busquedas.push([buscado, JSON.parse(String(init?.body))]);
      return Response.json({ result: api.result });
    }
    switch (name) {
      case "PUT /ultimos-agregados":
        if (api.keepsUltimos || lockNow()) return conflict();
        api.lateUltimos.push(ultimosAgregadosUpload.parse(JSON.parse(String(init?.body))));
        return new Response(null, { status: 204 });
      case "GET /revision/atrasados":
        if (lockNow() !== "here") return conflict();
        return Response.json(
          api.atrasados.map(({ slug, needsSearch }) => ({
            ...{ sitio: "animeav1", slug, title: slug, respaldos: respaldosOf(slug), needsSearch },
          })),
        );
      case "PUT /revision/ultimos-agregados":
        if (lockNow() !== "here") return conflict();
        renew();
        api.ultimosAt = now();
        api.hasUltimos = true;
        api.ultimos.push(ultimosAgregadosUpload.parse(JSON.parse(String(init?.body))));
        return new Response(null, { status: 204 });
      case "GET /revision":
        return Response.json(status());
      case "POST /revision/lock":
      case "POST /revision/lock/manual": {
        const interval = name.endsWith("/manual") ? 15 * minute : 4 * hour;
        const isDue = api.last === null || now() - api.last >= interval;
        if (!isDue || lockNow()) return Response.json({ status: status(), fichas: null });
        renew();
        api.hasUltimos = false;
        const fichas = api.fichas.map((ficha) => ({
          ...porRevisar(ficha),
          respaldos: respaldosOf(ficha.slug),
        }));
        return Response.json({ status: status(), fichas });
      }
      case "POST /revision/end": {
        const { result } = revisionEnd.parse(JSON.parse(String(init?.body)));
        if (lockNow() !== "here") return conflict();
        if (result === "completed" && !api.hasUltimos) return new Response(null, { status: 400 });
        api.ends.push(result);
        api.lock = null;
        if (result === "completed") api.last = now();
        return Response.json(status());
      }
      default:
        throw new Error(`Petición inesperada: ${name}`);
    }
  };
  return api;
}

/** Un Sitio de los tests: su adaptador de verdad, y lo que responde cuando todo va bien. */
interface FakeSitio {
  adapter: SitioAdapter;
  /** Cómo se anota la visita a esa ruta. Las de un Anime, con su slug. */
  nameOf(path: string): string;
  pageOf(name: string, episodios: number[]): Page;
}

const animeav1: FakeSitio = {
  adapter: createAnimeav1Adapter(),
  nameOf: (path) => {
    if (path === "/") return home;
    return path === "/horario" ? horario : path.replace(/^\/(media\/)?/, "");
  },
  pageOf: (name, episodios) => {
    if (name === home) return { status: 200, html: fixture("inicio.html") };
    if (name === horario) return { status: 200, html: fixture("horario.html") };
    return { status: 200, html: animePage(episodios) };
  },
};

const jkanime: FakeSitio = {
  adapter: createJkanimeAdapter({ pause: async () => {} }),
  nameOf: (path) => path.slice(1, -1) || home,
  pageOf: (name) => ({
    status: 200,
    html: jkanimeFixture(name === home ? "inicio.html" : "anime-largo.html"),
  }),
};

/** Un Sitio falso, detrás del Navegador de verdad. `visited` es de todos, con su nombre delante. */
function fakeSite({ adapter, nameOf, pageOf }: FakeSitio, visited: string[]) {
  const { sitio } = adapter;
  const normal = (name: string) => pageOf(name, site.episodios);
  const site = {
    /** Lo que responde cada página. */
    respond: normal,
    normal,
    episodios: upTo(12),
    /** Cada visita, con el segundo en que empezó. */
    visits: [] as [number, string][],
    /** Páginas abiertas ahora, y las que llegó a haber a la vez. */
    openPages: 0,
    maxOpenPages: 0,
    /** Las de su lista de Episodios, si va aparte. */
    episodioPages: 0,
    /** Lo que tarda cada página. */
    delay: 0,
    windows: [] as VerificationWindowEvents[],
    focused: false,
    notifications: 0,
    slugs: () => site.visits.map(([, slug]) => slug),
    /** El Usuario pasa la verificación desde la franja. */
    pass() {
      site.open?.();
      site.solve();
    },
    /** Lo que hace "Pasar verificación". */
    open: null as (() => void) | null,
    /** El Usuario resuelve el reto, y el Sitio ya responde bien. */
    solve() {
      site.respond = normal;
      site.windows.at(-1)?.onPage({ status: 200, html: "" });
    },
  };
  const open = (onStateChange: () => void) => {
    const browser = createSitioBrowser({
      isVerificationPage: adapter.isVerificationPage,
      withPage: async (url, _signal, use) => {
        const slug = nameOf(new URL(url).pathname);
        site.visits.push([(Date.now() - start) / second, slug]);
        visited.push(`${sitio.name}: ${slug}`);
        site.maxOpenPages = Math.max(site.maxOpenPages, ++site.openPages);
        try {
          if (site.delay) await new Promise((resolve) => setTimeout(resolve, site.delay));
          return await use({
            ...site.respond(slug),
            post: async (path) => {
              site.episodioPages++;
              const all = site.episodios.map((number) => ({ id: number, number }));
              const page = Number(path.split("/").at(-1));
              return { status: 200, html: episodioPageJson(all, page) };
            },
          });
        } finally {
          site.openPages--;
        }
      },
      openVerificationWindow: (events) => {
        site.windows.push(events);
        return { focus: () => {}, close: events.onClosed };
      },
      isAppFocused: () => site.focused,
      notifyVerification: (onClick) => {
        site.notifications++;
        onClick();
      },
      onStateChange,
    });
    site.open = browser.openVerification;
    return { browser, reader: createSitioReader({ adapter, browser, siteUrl: sitio.url }) };
  };
  return { site, open };
}

/**
 * `slugs` son los Animes que se siguen en AnimeAV1; `enLosDos`, los que de ellos están también en jkanime,
 * y `respaldo`, los que solo están en jkanime.
 */
function setUp({
  slugs = ["bleach", "karin", "toriko"],
  enLosDos = [] as string[],
  respaldo = [] as string[],
} = {}) {
  const api = fakeApi(
    [
      // Mezclados: el orden no lo pone la API.
      ...respaldo.map(enJkanime),
      ...slugs.map((slug) => ({ sitio: "animeav1" as const, slug })),
    ],
    enLosDos.map(enJkanime),
  );
  const internet = { isUp: true };
  /** Las páginas de los dos Sitios, en el orden en que se visitaron. */
  const visited: string[] = [];
  const principal = fakeSite(animeav1, visited);
  const deRespaldo = fakeSite(jkanime, visited);
  const states: (RevisionState | null)[] = [];
  /** Los Animes que se avisó que cambiaron en el Catálogo. */
  const saved: string[] = [];
  const onUltimosSaved = vi.fn();
  const onRevisedElsewhere = vi.fn();
  const onCompleted = vi.fn<() => void>();
  const onSearched = vi.fn<(result: string) => void>();
  let revision: Revision | undefined;
  const abiertos = {
    animeav1: principal.open(() => sitios.verificationChanged("animeav1")),
    jkanime: deRespaldo.open(() => sitios.verificationChanged("jkanime")),
  };
  const sitios = createSitios(abiertos, {
    hasInternet: async () => internet.isUp,
    onChange: () => revision?.sitiosChanged(),
  });
  revision = createRevision({
    request: api.request,
    sitios,
    onEpisodiosSaved: ({ slug }) => saved.push(slug),
    onUltimosSaved,
    onCompleted,
    onSearched,
    onRevisedElsewhere,
    onChange: (state) => states.push(state),
  });
  return {
    api,
    /** AnimeAV1. */
    site: principal.site,
    browser: abiertos.animeav1.browser,
    jkanime: deRespaldo.site,
    jkanimeBrowser: abiertos.jkanime.browser,
    sitios,
    internet,
    /** Los dos Sitios piden la verificación, o responden lo que se diga. */
    bothRespond(page: Page) {
      principal.site.respond = () => page;
      deRespaldo.site.respond = () => page;
    },
    visited,
    revision,
    states,
    saved,
    onUltimosSaved,
    onCompleted,
    onSearched,
    onRevisedElsewhere,
  };
}

/** Por dónde dijo que iba, sin repetir: "AnimeAV1: 0 de 3". */
const progressOf = (states: (RevisionState | null)[]) =>
  states.flatMap((state) => {
    const { running } = state ?? {};
    return running?.by === "here" ? [`${running.sitio}: ${running.read} de ${running.total}`] : [];
  });

/** Lo mismo, con la sesión ya iniciada. */
async function open(options?: Parameters<typeof setUp>[0], prepare?: (world: World) => void) {
  const world = setUp(options);
  prepare?.(world);
  world.revision.sessionChecked({ offline: false });
  await advance(0);
  return world;
}
type World = ReturnType<typeof setUp>;

test("al abrir revisa los Animes uno por uno, con pausas, y sube lo que falta de cada uno", async () => {
  const { api, site, revision, states, saved } = await open({}, ({ site }) => {
    site.episodios = upTo(14);
    site.delay = 2 * second;
  });
  await advance(minute);

  expect(site.slugs()).toEqual([home, horario, "bleach", "karin", "toriko"]);
  expect(site.maxOpenPages).toBe(1);
  const starts = site.visits.map(([time]) => time);
  for (const [index, time] of starts.slice(1).entries()) {
    // Lo que tardó la página, y al menos tres segundos de pausa.
    expect(time - (starts[index] ?? 0)).toBeGreaterThanOrEqual(2 + 3);
  }
  // Solo lo que falta.
  const upload = api.uploads[0]?.[1];
  expect(upload?.episodios.map(({ number }) => number)).toEqual([13, 14]);
  expect(upload?.listed).toEqual({ count: 14, last: 14 });
  expect(api.uploads.map(([slug]) => slug)).toEqual(["bleach", "karin", "toriko"]);
  expect(api.ends).toEqual(["completed"]);
  expect(saved).toEqual(["bleach", "karin", "toriko"]);

  expect(progressOf(states)).toEqual([0, 1, 2, 3].map((read) => `animeav1: ${read} de 3`));
  // Al terminar se ve de una vez cuándo toca la siguiente.
  expect(states.slice(4)).toEqual([revision.getState()]);
  expect(revision.getState()).toMatchObject({ running: null });
  expect(revision.getState()?.lastCompletedAt).not.toBeNull();
});

test("empieza por los Últimos agregados, y los sube antes de visitar ningún Anime", async () => {
  const { api, site, onUltimosSaved } = await open();
  await advance(second);

  expect(site.slugs()).toEqual([home]);
  expect(api.ultimos).toHaveLength(1);
  expect(api.ultimos[0]).toHaveLength(20);
  expect(api.ultimos[0]?.[1]).toMatchObject({
    slug: "tetsuryou-meet-with-tetsudou-musume",
    number: 12,
  });
  expect(onUltimosSaved).toHaveBeenCalledTimes(1);

  await advance(minute);
  expect(site.slugs()).toEqual([home, horario, "bleach", "karin", "toriko"]);
  expect(api.ultimos).toHaveLength(1);
});

test.each([
  ["no responde", { status: 503, html: "" }],
  ["cambió", { status: 200, html: "<h1>Un rediseño</h1>" }],
  ["no trae ningún Episodio", { status: 200, html: fixture("no-encontrada.html") }],
])("si el inicio de AnimeAV1 %s, los Últimos agregados son los de jkanime", async (_case, page) => {
  const { api, visited } = await open({}, ({ site }) => {
    site.respond = () => page;
  });
  await advance(minute);

  // Ningún Anime tiene Ficha de jkanime.
  expect(visited).toEqual([`AnimeAV1: ${home}`, `jkanime: ${home}`]);
  expect(api.ultimos).toHaveLength(1);
  expect(api.ultimos[0]?.every(({ sitio }) => sitio === "jkanime")).toBe(true);
  expect(api.uploads).toEqual([]);
  expect(api.ends).toEqual(["completed"]);
});

test("si todavía no toca no visita ningún Sitio, ni vuelve a preguntar hasta que toque", async () => {
  const { api, site, revision } = await open({}, ({ api }) => {
    api.last = start - hour;
  });

  expect(revision.getState()).toEqual({
    lastCompletedAt: at(-hour),
    nextAt: at(3 * hour),
    manualAt: at(-45 * minute),
    running: null,
  });
  // Nadie puede completar otra antes: preguntar no serviría de nada.
  await advance(3 * hour - minute);
  expect(api.names()).toEqual(["POST /revision/lock"]);
  expect(site.visits).toEqual([]);

  await advance(minute);
  expect(site.visits[0]?.[0]).toBe((3 * hour) / second);
});

test("las horas se cuentan con la API: un reloj mal puesto no cambia cuánto falta", async () => {
  const { revision } = await open({}, ({ api }) => {
    api.skew = -7 * hour;
    api.last = start - 7 * hour - hour;
  });

  expect(revision.getState()).toMatchObject({ lastCompletedAt: at(-hour), nextAt: at(3 * hour) });
});

test("la hora de la última no se mueve mientras avanza una Revisión larga", async () => {
  const { states } = await open({}, ({ api, site }) => {
    api.last = start - 5 * hour;
    site.delay = 5 * minute;
  });
  await advance(24 * minute);

  const running = states.filter((state) => state?.running);
  expect(running).toHaveLength(3);
  expect(new Set(running.map((state) => state?.lastCompletedAt))).toEqual(new Set([at(-5 * hour)]));
});

test("sin ningún Seguimiento, la Revisión igual lee los Últimos agregados y se completa", async () => {
  const { api, site } = await open({ slugs: [] });

  expect(api.ends).toEqual(["completed"]);
  expect(site.slugs()).toEqual([home]);
  expect(api.ultimos).toHaveLength(1);
});

test("un Anime sin Episodios nuevos renueva el candado, pero no avisa de cambios", async () => {
  const { api, saved } = await open({ slugs: ["karin"] });
  await advance(minute);

  expect(api.uploads).toMatchObject([["karin", { episodios: [], listed: { count: 12 } }]]);
  expect(api.ends).toEqual(["completed"]);
  expect(saved).toEqual([]);
});

test("un Anime que el Sitio ya no tiene no cancela la Revisión", async () => {
  const { api } = await open({}, ({ site }) => {
    const { respond } = site;
    site.respond = (slug) =>
      slug === "karin" ? { status: 404, html: fixture("no-encontrada.html") } : respond(slug);
  });
  await advance(minute);

  expect(api.uploads.map(([slug]) => slug)).toEqual(["bleach", "toriko"]);
  expect(api.ends).toEqual(["completed"]);
});

test("un Anime con menos Episodios en jkanime que en el Catálogo no se relee entero cada vez", async () => {
  const { api, jkanime } = await open(
    { slugs: [], respaldo: ["one-piece"] },
    ({ api, jkanime }) => {
      jkanime.episodios = upTo(1180).filter((number) => number !== 700);
      for (const ficha of api.fichas) ficha.listed = { count: 1180, last: 1180 };
    },
  );
  await advance(minute);
  expect(jkanime.episodioPages).toBe(75);

  await advance(4 * hour + 15 * minute);

  expect(api.ends).toEqual(["completed", "completed"]);
  expect(jkanime.episodioPages).toBe(76);
});

test.each([
  ["no responde", { status: 503, html: "" }],
  ["cambió su página", { status: 200, html: "<h1>Un rediseño</h1>" }],
])(
  "si ningún Sitio sirve (%s) cancela sin mover la fecha, y lo intenta a los 15 minutos",
  async (_case, page) => {
    const { api, visited, onUltimosSaved, revision } = await open({}, ({ api, bothRespond }) => {
      api.last = start - 5 * hour;
      bothRespond(page);
    });
    await advance(minute);
    expect(api.ends).toEqual(["cancelled"]);
    expect(api.last).toBe(start - 5 * hour);
    expect(visited).toEqual([`AnimeAV1: ${home}`, `jkanime: ${home}`]);
    expect(api.names()).not.toContain("PUT /revision/ultimos-agregados");
    expect(onUltimosSaved).not.toHaveBeenCalled();
    expect(revision.getState()).toMatchObject({ running: null });

    await advance(13 * minute);
    expect(visited).toHaveLength(2);
    await advance(3 * minute);
    expect(visited.length).toBeGreaterThan(2);
    expect(api.ends.length).toBeGreaterThan(1);
    expect(api.ends).not.toContain("completed");
  },
);

test.each([
  ["no responde", { status: 503, html: "" }],
  ["cambió", { status: 200, html: "<h1>Un rediseño</h1>" }],
])("si falla una sola Ficha de AnimeAV1 (%s) la salta, y no usa jkanime", async (_case, page) => {
  const { api, site, jkanime } = await open({ enLosDos: ["karin"] }, ({ site }) => {
    site.respond = (slug) => (slug === "karin" ? page : site.normal(slug));
  });
  await advance(minute);

  expect(site.slugs()).toEqual([home, horario, "bleach", "karin", home, "toriko"]);
  expect(api.uploads.map(([slug]) => slug)).toEqual(["bleach", "toriko"]);
  expect(api.ends).toEqual(["completed"]);
  expect(jkanime.visits).toEqual([]);
});

test("si la piden los dos notifica y espera la de AnimeAV1, y al resolverla sigue sola", async () => {
  const { api, site, jkanime, revision } = await open({}, ({ bothRespond }) => {
    bothRespond(verificationPage);
  });
  await advance(9 * minute);
  expect(site.notifications).toBe(1);
  // El Usuario tiene que pasar una sola.
  expect(jkanime.notifications).toBe(0);
  const { length } = site.visits;
  expect(revision.getState()?.running).toEqual({
    by: "here",
    sitio: "animeav1",
    read: 0,
    total: 3,
  });

  site.solve();
  await advance(minute);

  expect(site.slugs().slice(length)).toEqual([home, horario, "bleach", "karin", "toriko"]);
  expect(api.ends).toEqual(["completed"]);
});

test("una Revisión cancelada no avisa de que se completó", async () => {
  const { api, revision, onCompleted } = await open();
  await revision.stop();

  expect(api.ends).toEqual(["cancelled"]);
  expect(onCompleted).not.toHaveBeenCalled();
});

test("si nadie la resuelve, cancela antes de que expire el candado y sin mover la fecha", async () => {
  const { api, revision } = await open({}, ({ api, bothRespond }) => {
    api.last = start - 5 * hour;
    bothRespond(verificationPage);
  });

  await advance(11 * minute);

  expect(api.ends).toEqual(["cancelled"]);
  expect(api.last).toBe(start - 5 * hour);
  expect(revision.getState()).toMatchObject({ running: null });
});

test("notifica aunque la verificación ya estuviera pendiente de una búsqueda, y una sola vez", async () => {
  const { site, browser, revision, bothRespond } = setUp();
  bothRespond(verificationPage);
  site.focused = true;
  // El Usuario busca, cierra la ventana de la verificación sin pasarla, y minimiza.
  browser.read("https://animeav1.com/catalogo?search=karin", ({ html }) => html, {
    signal: new AbortController().signal,
  });
  await advance(0);
  site.windows[0]?.onClosed();
  site.focused = false;
  expect(site.notifications).toBe(0);

  revision.sessionChecked({ offline: false });
  await advance(9 * minute);
  expect(site.notifications).toBe(1);

  // Después de cancelar solo prueba, sin insistir.
  await advance(40 * minute);
  expect(site.notifications).toBe(1);
});

test("con la app a la vista no notifica una verificación que ya estaba pendiente", async () => {
  const { site, browser, revision, bothRespond } = setUp();
  bothRespond(verificationPage);
  site.focused = true;
  browser.read("https://animeav1.com/catalogo?search=karin", ({ html }) => html, {
    signal: new AbortController().signal,
  });
  await advance(0);

  revision.sessionChecked({ offline: false });
  await advance(minute);

  expect(site.notifications).toBe(0);
  expect(site.windows).toHaveLength(1);
});

test("una lectura larga no cuenta como espera de la verificación", async () => {
  const { api } = await open({ slugs: ["karin"] }, ({ site }) => {
    site.delay = 12 * minute;
  });
  await advance(37 * minute);

  expect(api.ends).toEqual(["completed"]);
});

test("si se resuelve con la Revisión ya cancelada, la reintenta en ese momento", async () => {
  const { api, site } = await open({}, ({ bothRespond }) => {
    bothRespond(verificationPage);
  });
  await advance(12 * minute);
  expect(api.ends).toEqual(["cancelled"]);

  site.solve();
  await advance(30 * second);

  expect(api.ends).toEqual(["cancelled", "completed"]);
});

test("también si se resuelve justo mientras se está cancelando", async () => {
  const { api, site } = await open({}, ({ bothRespond }) => {
    bothRespond(verificationPage);
  });
  const { promise, resolve } = Promise.withResolvers<void>();
  api.hold = (name) => (name === "POST /revision/end" ? promise : Promise.resolve());
  await advance(10 * minute + 10 * second);
  site.solve();
  await advance(0);
  resolve();
  await advance(30 * second);

  expect(api.ends).toEqual(["cancelled", "completed"]);
});

test.each([
  [503, "la API falla"],
  [409, "el candado ya expiró"],
])("también si al cancelar la API respondió %i porque %s", async (status) => {
  const { api, site, revision } = await open({}, ({ bothRespond }) => {
    bothRespond(verificationPage);
  });
  api.hold = async (name) => {
    api.fail = name === "POST /revision/end" ? status : null;
  };
  await advance(11 * minute);
  expect(api.ends).toEqual([]);
  expect(revision.getState()).toMatchObject({ running: null });

  api.hold = async () => {
    api.fail = null;
  };
  site.solve();
  await advance(30 * second);

  expect(api.ends.at(-1)).toBe("completed");
});

test("también si mientras tanto otro Dispositivo lo intentó y no la completó", async () => {
  const { api, site, revision } = await open({}, ({ bothRespond }) => {
    bothRespond(verificationPage);
  });
  await advance(11 * minute);
  api.lock = { by: "elsewhere", expiresAt: Date.now() + 30 * minute };
  await advance(15 * minute);
  expect(revision.getState()?.running).toEqual({ by: "elsewhere" });
  api.lock = null;
  await advance(minute + 10 * second);
  expect(revision.getState()?.running).toBeNull();

  site.solve();
  await advance(30 * second);

  expect(api.ends.at(-1)).toBe("completed");
});

test("si mientras tanto la completó otro Dispositivo, al volver el Sitio no la repite", async () => {
  const { api, site, visited } = await open({}, ({ bothRespond }) => {
    bothRespond({ status: 503, html: "" });
  });
  await advance(minute);
  api.last = Date.now();
  await advance(16 * minute);
  expect(api.ends).toEqual(["cancelled"]);

  site.respond = site.normal;
  const { length } = visited;
  await advance(20 * minute);

  // Solo se probó si había vuelto.
  expect(visited.slice(length)).toEqual([`AnimeAV1: ${home}`]);
  expect(api.ends).toEqual(["cancelled"]);
});

test("si sigue sin resolverse, cada 15 minutos prueba sin retener el candado ni insistir", async () => {
  const { api, site, jkanime } = await open({}, ({ bothRespond }) => {
    bothRespond(verificationPage);
  });
  await advance(11 * minute);
  expect(api.ends).toEqual(["cancelled"]);

  await advance(16 * minute);
  expect(api.ends).toEqual(["cancelled", "cancelled"]);
  expect(site.notifications).toBe(1);
  expect(jkanime.notifications).toBe(0);

  // Si ya no la pide, sigue.
  site.respond = site.normal;
  await advance(16 * minute);
  expect(api.ends.at(-1)).toBe("completed");
});

test("mientras otro revisa lo dice, lo sigue de cerca y avisa cuando termina", async () => {
  const { api, site, revision, onRevisedElsewhere } = await open({}, ({ api }) => {
    api.lock = { by: "elsewhere", expiresAt: start + 30 * minute };
  });
  expect(revision.getState()?.running).toEqual({ by: "elsewhere" });
  await advance(2 * minute);
  expect(onRevisedElsewhere).not.toHaveBeenCalled();

  api.lock = null;
  api.last = Date.now();
  await advance(minute + 10 * second);

  expect(revision.getState()).toMatchObject({ running: null, lastCompletedAt: at(2 * minute) });
  expect(onRevisedElsewhere.mock.calls).toEqual([[{ isCompleted: true }]]);
  expect(site.visits).toEqual([]);
  // Ya no hay nada que seguir: vuelve al ritmo de siempre.
  const asked = api.requests.length;
  await advance(5 * minute);
  expect(api.requests).toHaveLength(asked);
});

test("avisa de los Últimos agregados que subió otro, aunque al final cancelara", async () => {
  const { api, onRevisedElsewhere } = await open({}, ({ api }) => {
    api.lock = { by: "elsewhere", expiresAt: start + 30 * minute };
  });
  api.ultimosAt = Date.now();
  await advance(minute + 10 * second);
  expect(onRevisedElsewhere.mock.calls).toEqual([[{ isCompleted: false }]]);

  api.lock = null;
  await advance(5 * minute);
  expect(onRevisedElsewhere).toHaveBeenCalledTimes(1);
});

test("también si se entera al tomar el candado, y ningún Sitio le deja leer la lista", async () => {
  const { api, bothRespond, onUltimosSaved, onRevisedElsewhere } = await open({}, ({ api }) => {
    api.last = start - hour;
  });
  // Con la computadora suspendida, otro completó una Revisión y ya toca la siguiente.
  api.last = start + 3 * hour;
  api.ultimosAt = start + 3 * hour;
  vi.setSystemTime(start + 8 * hour);
  bothRespond({ status: 503, html: "" });
  await advance(minute);

  expect(api.ends).toEqual(["cancelled"]);
  expect(onUltimosSaved).not.toHaveBeenCalled();
  expect(onRevisedElsewhere).toHaveBeenCalledTimes(1);
});

test("de su propia Revisión avisa al completarla, y no como si fuera de otro", async () => {
  const { api, onCompleted, onRevisedElsewhere } = await open();
  expect(onCompleted).not.toHaveBeenCalled();
  await advance(5 * hour);

  expect(api.ends).toEqual(["completed", "completed"]);
  expect(onRevisedElsewhere).not.toHaveBeenCalled();
});

test("si pierde el candado se detiene, y no termina una Revisión que ya no es suya", async () => {
  const { api, site, revision } = await open();
  // Lo justo para el inicio, el horario y el primer Anime.
  await advance(9 * second);
  api.lock = { by: "elsewhere", expiresAt: start + hour };
  await advance(minute);

  expect(site.slugs()).toEqual([home, horario, "bleach", "karin"]);
  expect(api.ends).toEqual([]);
  expect(revision.getState()?.running).toEqual({ by: "elsewhere" });
});

test("si la API deja de responder se detiene, y al volver retoma donde iba", async () => {
  const { api, site, revision } = await open();
  // Lo justo para el inicio, el horario y el primer Anime.
  await advance(9 * second);
  api.fail = "offline";
  await advance(minute);
  expect(site.slugs()).toEqual([home, horario, "bleach", "karin"]);
  expect(revision.getState()?.running).toBeNull();

  // El candado quedó tomado: es suyo, así que lo suelta y lo toma otra vez.
  revision.sessionChecked({ offline: true });
  api.fail = null;
  revision.sessionChecked({ offline: false });
  await advance(minute);

  const before = [home, horario, "bleach", "karin"];
  expect(site.slugs()).toEqual([...before, home, horario, "karin", "toriko"]);
  expect(api.ends).toEqual(["cancelled", "completed"]);
});

test("un error de la API no hace revisar más seguido, aunque la sesión se compruebe", async () => {
  const { api, site, revision } = await open({}, ({ api }) => {
    api.hold = async (name) => {
      api.fail = name.startsWith("PUT") ? 500 : null;
    };
  });
  for (let i = 0; i < 5; i++) {
    revision.sessionChecked({ offline: false });
    await advance(minute);
  }

  expect(site.visits).toHaveLength(1);
  expect(api.ends).toEqual(["cancelled"]);
});

test("no solapa dos ejecuciones, aunque una dure más de 15 minutos", async () => {
  const { api, site } = await open({}, ({ site }) => {
    site.delay = 14 * minute;
  });
  await advance(69 * minute);

  expect(site.maxOpenPages).toBe(1);
  expect(api.names().filter((name) => name === "POST /revision/lock")).toHaveLength(1);
  await advance(2 * minute);
  expect(api.ends).toEqual(["completed"]);
});

test("al detenerla deja de leer y suelta el candado, sin empezar otra", async () => {
  const { api, site, revision } = await open({}, ({ site }) => {
    site.delay = 5 * second;
  });

  const stopped = revision.stop();
  await advance(0);
  await stopped;

  expect(api.ends).toEqual(["cancelled"]);
  expect(api.uploads).toEqual([]);
  // La sesión todavía no se ha cerrado, y puede comprobarse justo ahora.
  revision.sessionChecked({ offline: false });
  await advance(hour);
  expect(site.visits).toHaveLength(1);
});

test("si se detiene mientras pide el candado, lo suelta en cuanto llega", async () => {
  const { promise, resolve } = Promise.withResolvers<void>();
  const { api, site, revision } = await open({}, ({ api }) => {
    api.hold = () => promise;
  });

  const stopped = revision.stop();
  resolve();
  await stopped;

  expect(api.ends).toEqual(["cancelled"]);
  expect(site.visits).toEqual([]);
});

test("detenerla no espera para siempre a una API que no responde", async () => {
  const { api, revision } = await open();
  api.hold = () => new Promise(() => {});

  const stopped = vi.fn();
  revision.stop().then(stopped);
  await advance(2 * second);

  expect(stopped).toHaveBeenCalled();
});

test("al desecharla a mitad no sigue leyendo, ni muestra nada, ni vuelve a empezar", async () => {
  const { api, site, revision, states } = await open();

  revision.dispose();
  const [shown, asked] = [states.length, api.requests.length];
  await advance(5 * hour);

  expect(site.slugs()).toEqual([home]);
  expect(revision.getState()).toBeNull();
  expect(states.at(-1)).toBeNull();
  expect(states).toHaveLength(shown);
  // Solo intenta soltar el candado. Aquí la API la deja; la sesión de un Usuario que salió, no.
  expect(api.names().slice(asked)).toEqual(["POST /revision/end"]);
});

test("una búsqueda no espera a la Revisión, ni abre otra ventana de verificación", async () => {
  const { site, browser } = await open({}, ({ site }) => {
    site.respond = (slug) =>
      slug === "catalogo" ? { status: 200, html: "Resultados" } : verificationPage;
  });
  const search = () =>
    browser.read("https://animeav1.com/catalogo?search=karin", ({ html }) => html, {
      signal: new AbortController().signal,
    });

  site.respond = () => verificationPage;
  const pending = search();
  await advance(0);
  expect(site.windows).toHaveLength(1);
  expect(site.notifications).toBe(1);

  site.respond = (slug) =>
    slug === "catalogo" ? { status: 200, html: "Resultados" } : site.normal(slug);
  site.windows[0]?.onPage({ status: 200, html: "" });
  await advance(0);
  expect(await pending).toEqual({ status: "read", value: "Resultados" });

  // Con la Revisión en plena pausa, otra búsqueda sale enseguida.
  const before = Date.now();
  expect(await search()).toEqual({ status: "read", value: "Resultados" });
  expect(Date.now()).toBe(before);
});

test("lee primero AnimeAV1, y de jkanime solo los que nadie sigue en AnimeAV1", async () => {
  const { api, visited, states, saved } = await open(
    { slugs: ["bleach", "karin"], respaldo: ["toriko", "naruto"] },
    ({ site, jkanime }) => {
      site.episodios = upTo(13);
      jkanime.episodios = upTo(14);
    },
  );
  await advance(minute);

  expect(visited).toEqual([
    ...[`AnimeAV1: ${home}`, `AnimeAV1: ${horario}`, "AnimeAV1: bleach", "AnimeAV1: karin"],
    ...["jkanime: toriko", "jkanime: naruto"],
  ]);
  expect(api.names()).toContain("PUT /revision/fichas/animeav1/bleach");
  expect(api.names()).toContain("PUT /revision/fichas/jkanime/toriko");
  expect(saved).toEqual(["bleach", "karin", "toriko", "naruto"]);
  expect(api.ends).toEqual(["completed"]);
  // La cuenta es una sola, y dice qué Sitio está leyendo.
  expect(progressOf(states)).toEqual([
    ...["animeav1: 0 de 4", "animeav1: 1 de 4", "animeav1: 2 de 4"],
    ...["jkanime: 2 de 4", "jkanime: 3 de 4", "jkanime: 4 de 4"],
  ]);
});

test("si ningún Anime está solo en jkanime, no lo visita", async () => {
  const { api, jkanime } = await open();
  await advance(5 * hour);

  expect(api.ends).toEqual(["completed", "completed"]);
  expect(jkanime.visits).toEqual([]);
});

test("sube la fecha prevista del siguiente Episodio de cada Anime de AnimeAV1", async () => {
  const slugs = ["hotaru-no-yomeiri", "sousou-no-frieren"];
  const { api } = await open({ slugs, respaldo: ["karin"] }, ({ site }) => {
    const { respond } = site;
    site.respond = (slug) =>
      slug === slugs[0] ? { status: 200, html: fixture("anime-en-emision.html") } : respond(slug);
  });
  await advance(minute);

  expect(api.uploads.map(([slug, { expected }]) => [slug, expected])).toEqual([
    ["hotaru-no-yomeiri", { number: 12, at: "2026-12-25T16:13:55.571Z" }],
    // Ya terminó.
    ["sousou-no-frieren", null],
    // jkanime no lo dice.
    ["karin", undefined],
  ]);
});

test.each([
  ["no responde", { status: 503, html: "" }],
  ["cambió", { status: 200, html: "<h1>Un rediseño</h1>" }],
])("si el horario %s la Revisión se completa, sin tocar la fecha guardada", async (_case, page) => {
  const { api } = await open({ slugs: ["hotaru-no-yomeiri"] }, ({ site }) => {
    site.respond = (slug) => {
      if (slug === horario) return page;
      return slug === home
        ? site.normal(slug)
        : { status: 200, html: fixture("anime-en-emision.html") };
    };
  });
  await advance(minute);

  expect(api.uploads).toHaveLength(1);
  expect(api.uploads[0]?.[1]).not.toHaveProperty("expected");
  expect(api.ends).toEqual(["completed"]);
});

test.each([
  ["no responde", { status: 503, html: "" }],
  ["cambió su página", { status: 200, html: "<h1>Un rediseño</h1>" }],
])(
  "si jkanime %s la Revisión se completa, y lo que faltó se lee en la siguiente",
  async (_case, page) => {
    const { api, jkanime, revision, onCompleted } = await open(
      { slugs: ["bleach"], respaldo: ["karin", "toriko"] },
      ({ jkanime }) => {
        jkanime.respond = () => page;
      },
    );
    await advance(minute);

    expect(api.uploads.map(([slug]) => slug)).toEqual(["bleach"]);
    expect(api.ends).toEqual(["completed"]);
    expect(onCompleted).toHaveBeenCalledTimes(1);
    expect(revision.getState()).toMatchObject({ running: null });
    // Con el Sitio caído no se insiste con los demás.
    expect(jkanime.slugs()).toEqual(["karin", home]);

    jkanime.respond = jkanime.normal;
    await advance(3 * hour);
    expect(jkanime.visits).toHaveLength(2);
    await advance(hour + minute);
    expect(api.uploads.map(([slug]) => slug)).toEqual(["bleach", "bleach", "karin", "toriko"]);
    expect(api.ends).toEqual(["completed", "completed"]);
  },
);

/** Una Revisión ya completada, en la que jkanime pidió la verificación al segundo de sus Animes. */
async function openWithMissed() {
  const world = await open(
    { slugs: ["bleach"], respaldo: ["karin", "toriko", "naruto"] },
    ({ jkanime }) => {
      const { respond } = jkanime;
      jkanime.episodios = upTo(13);
      jkanime.respond = (slug) => (slug === "karin" ? respond(slug) : verificationPage);
    },
  );
  await advance(minute);
  return world;
}

test("si jkanime pide la verificación no la espera: la Revisión se completa, y al pasarla lee lo que faltó", async () => {
  const { api, jkanime, revision, states, saved } = await openWithMissed();
  expect(api.uploads.map(([slug]) => slug)).toEqual(["bleach", "karin"]);
  expect(api.ends).toEqual(["completed"]);
  expect(jkanime.slugs()).toEqual(["karin", "toriko"]);
  expect(jkanime.notifications).toBe(1);
  const completed = revision.getState();
  expect(completed).toMatchObject({ running: null });
  const [shown, asked] = [states.length, api.requests.length];

  await advance(hour);
  jkanime.solve();
  await advance(minute);

  // Sin el candado, y sin repetir el que ya se leyó.
  expect(jkanime.slugs()).toEqual(["karin", "toriko", "toriko", "naruto"]);
  expect(api.lateUploads.map(([slug]) => slug)).toEqual(["toriko", "naruto"]);
  expect(api.names().slice(asked)).toEqual([
    "PUT /fichas/jkanime/toriko",
    "PUT /fichas/jkanime/naruto",
  ]);
  expect(saved).toEqual(["karin", "toriko", "naruto"]);
  expect(progressOf(states.slice(shown))).toEqual([
    ...["jkanime: 0 de 2", "jkanime: 1 de 2", "jkanime: 2 de 2"],
  ]);
  // La siguiente toca cuando tocaba.
  expect(revision.getState()).toEqual(completed);
});

test("lo que faltó se lee también si la verificación se pasa mientras la Revisión termina", async () => {
  const { promise, resolve } = Promise.withResolvers<void>();
  const { api, jkanime } = await open({ slugs: [], respaldo: ["karin"] }, ({ api, jkanime }) => {
    jkanime.respond = () => verificationPage;
    api.hold = (name) => (name === "POST /revision/end" ? promise : Promise.resolve());
  });
  await advance(minute);
  jkanime.solve();
  await advance(minute);
  expect(api.lateUploads).toEqual([]);

  resolve();
  await advance(minute);

  expect(api.ends).toEqual(["completed"]);
  expect(api.lateUploads.map(([slug]) => slug)).toEqual(["karin"]);
});

test("si la API falla al subir lo que faltó, lo vuelve a leer cuando vuelve la conexión", async () => {
  const { api, jkanime, revision } = await openWithMissed();
  api.fail = "offline";
  jkanime.solve();
  await advance(minute);
  expect(api.lateUploads).toEqual([]);
  expect(revision.getState()?.running).toBeNull();
  expect(jkanime.visits).toHaveLength(3);

  revision.sessionChecked({ offline: true });
  api.fail = null;
  revision.sessionChecked({ offline: false });
  await advance(minute);

  expect(api.lateUploads.map(([slug]) => slug)).toEqual(["toriko", "naruto"]);
});

test("mientras nadie la pase, las siguientes Revisiones no visitan jkanime ni insisten", async () => {
  const { api, jkanime } = await openWithMissed();
  await advance(9 * hour);

  expect(api.ends).toEqual(["completed", "completed", "completed"]);
  expect(jkanime.visits).toHaveLength(2);
  expect(jkanime.notifications).toBe(1);

  // Al pasarla se leen todos los de la última, también el que sí se leyó en la primera.
  jkanime.solve();
  await advance(minute);
  expect(api.lateUploads.map(([slug]) => slug)).toEqual(["karin", "toriko", "naruto"]);
});

test("al detenerla deja de leer lo que faltaba, y no vuelve a empezar", async () => {
  const { api, jkanime, revision } = await openWithMissed();
  jkanime.solve();
  await advance(0);
  expect(revision.isRunning()).toBe(true);

  await revision.stop();
  await advance(hour);

  expect(api.lateUploads.map(([slug]) => slug)).toEqual(["toriko"]);
  expect(revision.isRunning()).toBe(false);
});

test("lo que AnimeAV1 lleva atrasado se lee también en jkanime, después de lo demás", async () => {
  const { api, visited, saved, states } = await open(
    { slugs: ["bleach", "karin"], enLosDos: ["bleach", "karin"], respaldo: ["toriko"] },
    ({ api, jkanime }) => {
      jkanime.episodios = upTo(13);
      api.atrasados = [{ slug: "karin", needsSearch: false }];
    },
  );
  await advance(minute);

  expect(visited.slice(-2)).toEqual(["jkanime: toriko", "jkanime: karin"]);
  // La de Bleach en jkanime no hace falta: AnimeAV1 va al día.
  expect(visited).not.toContain("jkanime: bleach");
  expect(saved.slice(-2)).toEqual(["toriko", "karin"]);
  expect(progressOf(states).at(-1)).toBe("jkanime: 4 de 4");
  expect(api.ends).toEqual(["completed"]);
  // Cuáles son se pregunta con lo de AnimeAV1 ya subido.
  const names = api.names();
  expect(names.indexOf("GET /revision/atrasados")).toBeGreaterThan(
    names.indexOf("PUT /revision/fichas/animeav1/karin"),
  );
});

test("el que va atrasado y no tiene Ficha en jkanime se busca ahí", async () => {
  const { api, jkanime, saved, onSearched } = await open({ slugs: ["karin"] }, ({ api }) => {
    api.atrasados = [{ slug: "karin", needsSearch: true }];
  });
  await advance(minute);

  expect(jkanime.slugs()).toEqual(["karin"]);
  expect(api.lateUploads.map(([slug]) => slug)).toEqual(["karin"]);
  expect(api.busquedas).toEqual([["karin", { found: "one", slug: "karin" }]]);
  expect(onSearched.mock.calls).toEqual([["paired"]]);
  expect(saved).toEqual([]);
  expect(api.ends).toEqual(["completed"]);
});

test("si para lo atrasado jkanime pide la verificación no se notifica, y al pasarla se lee", async () => {
  const { api, jkanime, onSearched } = await open(
    { slugs: ["bleach", "karin"], enLosDos: ["karin"] },
    ({ api, jkanime }) => {
      jkanime.respond = () => verificationPage;
      jkanime.episodios = upTo(13);
      api.atrasados = [
        { slug: "bleach", needsSearch: true },
        { slug: "karin", needsSearch: false },
      ];
    },
  );
  await advance(minute);

  expect(api.ends).toEqual(["completed"]);
  expect(jkanime.visits).toHaveLength(1);
  expect(jkanime.notifications).toBe(0);
  expect(jkanime.windows).toHaveLength(0);

  // Otra lectura cualquiera dice que ya responde.
  await advance(hour);
  jkanime.pass();
  await advance(minute);
  expect(api.lateUploads.map(([slug]) => slug)).toEqual(["karin", "bleach"]);
  expect(api.busquedas).toEqual([["bleach", { found: "one", slug: "bleach" }]]);
  expect(onSearched).toHaveBeenCalledTimes(1);

  // Lo leído ya no falta.
  const visits = jkanime.visits.length;
  await advance(hour);
  expect(jkanime.visits).toHaveLength(visits);
});

test("si jkanime falla con lo atrasado la Revisión se completa, y lo prueba la siguiente", async () => {
  const { api, jkanime } = await open(
    { slugs: ["bleach", "karin"], enLosDos: ["karin"] },
    ({ api, jkanime }) => {
      jkanime.respond = () => ({ status: 503, html: "" });
      api.atrasados = [
        { slug: "bleach", needsSearch: true },
        { slug: "karin", needsSearch: false },
      ];
    },
  );
  await advance(minute);
  expect(api.ends).toEqual(["completed"]);
  expect(api.busquedas).toEqual([]);

  jkanime.respond = jkanime.normal;
  await advance(4 * hour + minute);
  expect(api.ends).toEqual(["completed", "completed"]);
  expect(api.busquedas).toHaveLength(1);
});

test("si uno de los atrasados falla en jkanime, los demás se buscan igual", async () => {
  const { api, jkanime } = await open({}, ({ api, jkanime }) => {
    api.atrasados = [
      { slug: "bleach", needsSearch: true },
      { slug: "karin", needsSearch: true },
    ];
    jkanime.respond = (name) =>
      name === "bleach" ? { status: 500, html: "" } : jkanime.normal(name);
  });
  await advance(2 * minute);

  expect(jkanime.slugs()).toEqual(["bleach", home, "karin"]);
  expect(api.busquedas.map(([slug]) => slug)).toEqual(["karin"]);
  expect(api.ends).toEqual(["completed"]);
});

test("la verificación que solo pide un reproductor de jkanime no lo deja como no disponible", async () => {
  const world = setUp({ slugs: ["bleach"], enLosDos: ["bleach"], respaldo: ["karin"] });
  const { api, site, jkanime, revision } = world;
  const waiting = new AbortController();
  world.jkanimeBrowser
    .waitVerification("https://jkanime.net/jkplayer/um?x", waiting.signal)
    .catch(() => {});
  // Con AnimeAV1 caído solo queda jkanime.
  site.respond = () => ({ status: 503, html: "" });
  jkanime.focused = true;
  revision.sessionChecked({ offline: false });
  await advance(5 * minute);
  expect(api.ends).toEqual(["completed"]);

  // Vuelve AnimeAV1 y falla; lo de jkanime se sigue pudiendo leer, y "Revisar ahora" también.
  const state = world.sitios.getState().jkanime;
  expect(state).toMatchObject({ needsVerification: true, isBlocked: false });
  expect(noDisponible(state)).toBeNull();
  waiting.abort();
});

test("si la lista se leyó en jkanime, al volver AnimeAV1 se cambia por la suya", async () => {
  const { api, site, onUltimosSaved } = await open(
    { slugs: ["bleach"], enLosDos: ["bleach"] },
    ({ site }) => {
      site.respond = () => ({ status: 503, html: "" });
    },
  );
  await advance(2 * minute);
  expect(api.ends).toEqual(["completed"]);
  expect(api.ultimos.map(([one]) => one?.sitio)).toEqual(["jkanime"]);
  onUltimosSaved.mockClear();

  site.respond = site.normal;
  await advance(17 * minute);

  expect(api.lateUltimos.map(([one]) => one?.sitio)).toEqual(["animeav1"]);
  expect(onUltimosSaved).toHaveBeenCalledTimes(1);
  // Una vez basta.
  await advance(hour);
  expect(api.lateUltimos).toHaveLength(1);
  expect(api.ends).toEqual(["completed"]);
});

test("si otro ya cambió la lista por la de AnimeAV1, no insiste", async () => {
  const { api, site } = await open({ slugs: ["bleach"] }, ({ api, site }) => {
    api.keepsUltimos = true;
    site.respond = () => ({ status: 503, html: "" });
  });
  await advance(2 * minute);
  site.respond = site.normal;
  await advance(hour);

  expect(api.names().filter((name) => name === "PUT /ultimos-agregados")).toHaveLength(1);
  expect(api.lateUploads.map(([slug]) => slug)).toEqual(["bleach"]);
});

/** Con una Revisión completada hace una hora: la siguiente toca dentro de 3. */
const openRevised = (prepare: (world: World) => void = () => {}) =>
  open({}, (world) => {
    world.api.last = start - hour;
    prepare(world);
  });

test("“Revisar ahora” revisa sin esperar las 4 horas, también lo que se leyó hace poco, y las reinicia", async () => {
  const { api, site, revision, onCompleted } = await open();
  await advance(16 * minute);
  expect(api.ends).toEqual(["completed"]);
  site.visits.length = 0;

  expect(await revision.reviseNow()).toBe(true);
  expect(revision.getState()?.running).toMatchObject({ by: "here", read: 0, total: 3 });
  await advance(minute);

  expect(site.slugs()).toEqual([home, horario, "bleach", "karin", "toriko"]);
  expect(api.ends).toEqual(["completed", "completed"]);
  // Con eso se hace la Sincronización.
  expect(onCompleted).toHaveBeenCalledTimes(2);
  const last = Date.parse(revision.getState()?.lastCompletedAt ?? "");
  expect(last).toBeGreaterThan(start + 16 * minute);
  expect(revision.getState()).toMatchObject({
    nextAt: at(last - start + 4 * hour),
    manualAt: at(last - start + 15 * minute),
  });

  // La siguiente automática cuenta desde esta, y es como siempre.
  await advance(4 * hour - 2 * minute);
  expect(api.ends).toHaveLength(2);
  await advance(3 * minute);
  expect(api.ends).toHaveLength(3);
  expect(api.names().filter((name) => name === "POST /revision/lock/manual")).toHaveLength(1);
});

test("si otro Dispositivo revisó hace poco, no revisa y ya sabe desde cuándo se puede", async () => {
  const { api, site, revision, onRevisedElsewhere } = await openRevised();
  // Aquí todavía no se sabía.
  api.last = start - minute;

  expect(await revision.reviseNow()).toBe(true);
  await advance(minute);

  expect(revision.getState()).toMatchObject({ running: null, manualAt: at(14 * minute) });
  expect(onRevisedElsewhere).toHaveBeenCalledTimes(1);
  expect(site.visits).toEqual([]);
});

test("si otro Dispositivo está revisando, no empieza otra y lo dice", async () => {
  const { api, site, revision } = await openRevised();
  api.lock = { by: "elsewhere", expiresAt: start + 30 * minute };

  expect(await revision.reviseNow()).toBe(true);

  expect(revision.getState()?.running).toEqual({ by: "elsewhere" });
  expect(site.visits).toEqual([]);
});

test.each(["offline", 500] as const)(
  "si la API no deja empezarla (%s) lo dice, y no empieza sola después",
  async (fail) => {
    const { api, site, revision } = await openRevised();
    const before = revision.getState();
    api.fail = fail;

    expect(await revision.reviseNow()).toBe(false);
    expect(revision.getState()).toEqual(before);

    revision.sessionChecked({ offline: true });
    api.fail = null;
    revision.sessionChecked({ offline: false });
    await advance(hour);
    expect(site.visits).toEqual([]);
    // Pulsarlo otra vez sí.
    expect(await revision.reviseNow()).toBe(true);
    await advance(minute);
    expect(api.ends).toEqual(["completed"]);
  },
);

test("una pedida a mano que se cancela por la verificación se retoma al pasarla, aunque no toque", async () => {
  const { api, site, revision } = await openRevised(({ bothRespond }) => {
    bothRespond(verificationPage);
  });
  await revision.reviseNow();
  await advance(12 * minute);
  expect(api.ends).toEqual(["cancelled"]);
  expect(api.last).toBe(start - hour);

  // Sin pasarla no insiste: la automática no toca hasta dentro de casi 3 horas.
  await advance(hour);
  expect(api.ends).toEqual(["cancelled"]);
  site.solve();
  await advance(minute);

  expect(api.ends).toEqual(["cancelled", "completed"]);
  expect(revision.getState()).toMatchObject({ running: null });
});

test("también si la verificación se pasa justo mientras se cancela", async () => {
  const { promise, resolve } = Promise.withResolvers<void>();
  const { api, site, revision } = await openRevised(({ bothRespond }) => {
    bothRespond(verificationPage);
  });
  api.hold = (name) => (name === "POST /revision/end" ? promise : Promise.resolve());
  await revision.reviseNow();
  await advance(10 * minute + 10 * second);
  site.solve();
  await advance(0);
  resolve();
  await advance(minute);

  expect(api.ends).toEqual(["cancelled", "completed"]);
});

test("si la API se cae a mitad de una pedida a mano, al volver sigue donde iba", async () => {
  const { api, site, revision } = await openRevised();
  await revision.reviseNow();
  await advance(9 * second);
  api.fail = "offline";
  await advance(minute);
  expect(site.slugs()).toEqual([home, horario, "bleach", "karin"]);

  revision.sessionChecked({ offline: true });
  api.fail = null;
  revision.sessionChecked({ offline: false });
  await advance(minute);

  expect(site.slugs().slice(4)).toEqual([home, horario, "karin", "toriko"]);
  expect(api.ends).toEqual(["cancelled", "completed"]);
});

test("tras completar una a mano, volver la conexión no empieza otra", async () => {
  const { api, site, jkanime, revision } = await open(
    { slugs: ["bleach"], respaldo: ["karin"] },
    ({ api, jkanime }) => {
      api.last = start - hour;
      jkanime.respond = () => verificationPage;
    },
  );
  await revision.reviseNow();
  await advance(minute);
  expect(api.ends).toEqual(["completed"]);
  // La API falla al subir lo que faltaba de jkanime.
  api.fail = "offline";
  jkanime.solve();
  await advance(16 * minute);
  const { length } = site.visits;

  revision.sessionChecked({ offline: true });
  api.fail = null;
  revision.sessionChecked({ offline: false });
  await advance(minute);

  expect(api.lateUploads.map(([slug]) => slug)).toEqual(["karin"]);
  expect(site.visits).toHaveLength(length);
});

test("pulsarlo con una Revisión en curso no empieza otra", async () => {
  const { api, site, revision } = await open();

  expect(await revision.reviseNow()).toBe(true);
  await advance(minute);

  expect(api.ends).toEqual(["completed"]);
  expect(site.visits).toHaveLength(5);
});

test("pulsarlo mientras la app pregunta si ya toca espera a saberlo, y revisa si no tocaba", async () => {
  const { promise, resolve } = Promise.withResolvers<void>();
  const { api, revision } = await openRevised(({ api }) => {
    api.hold = () => promise;
  });

  const asked = revision.reviseNow();
  await advance(second);
  expect(api.names()).toEqual(["POST /revision/lock"]);
  resolve();

  expect(await asked).toBe(true);
  expect(api.names().slice(0, 2)).toEqual(["POST /revision/lock", "POST /revision/lock/manual"]);
  await advance(minute);
  expect(api.ends).toEqual(["completed"]);
});

test("al salir ya no se puede pedir otra", async () => {
  const { api, revision } = await openRevised();
  await revision.stop();

  expect(await revision.reviseNow()).toBe(false);
  expect(api.names()).not.toContain("POST /revision/lock/manual");
});

/** Con dos Animes que están en los dos Sitios, uno solo en AnimeAV1 y otro solo en jkanime. */
const mezclados = {
  slugs: ["bleach", "karin", "toriko"],
  enLosDos: ["bleach", "karin"],
  respaldo: ["naruto"],
};

test.each([
  ["no responde", { status: 503, html: "" }],
  ["cambió su página", { status: 200, html: "<h1>Un rediseño</h1>" }],
  ["pide la verificación", verificationPage],
])(
  "si AnimeAV1 %s revisa en jkanime los que tienen Ficha ahí, y se completa",
  async (_case, page) => {
    const { api, site, visited, states, saved, onCompleted } = await open(
      mezclados,
      ({ site, jkanime }) => {
        site.respond = () => page;
        jkanime.episodios = upTo(13);
      },
    );
    await advance(minute);

    expect(visited).toEqual([
      `AnimeAV1: ${home}`,
      ...[`jkanime: ${home}`, "jkanime: bleach", "jkanime: karin", "jkanime: naruto"],
    ]);
    expect(api.names()).toContain("PUT /revision/fichas/jkanime/bleach");
    expect(saved).toEqual(["bleach", "karin", "naruto"]);
    expect(api.ends).toEqual(["completed"]);
    expect(onCompleted).toHaveBeenCalledTimes(1);
    expect(progressOf(states).slice(-4)).toEqual(
      [0, 1, 2, 3].map((read) => `jkanime: ${read} de 3`),
    );

    // Al volver se leen sus Fichas, sin esperar a la siguiente Revisión y sin el candado.
    const [shown, asked] = [visited.length, api.requests.length];
    if (page === verificationPage) site.solve();
    else site.respond = site.normal;
    await advance(16 * minute);
    const probe = page === verificationPage ? [] : [`AnimeAV1: ${home}`];
    expect(visited.slice(shown)).toEqual([
      ...probe,
      `AnimeAV1: ${home}`,
      ...[horario, "bleach", "karin", "toriko"].map((name) => `AnimeAV1: ${name}`),
    ]);
    expect(api.names().slice(asked)).toEqual([
      "PUT /ultimos-agregados",
      ...["bleach", "karin", "toriko"].map((slug) => `PUT /fichas/animeav1/${slug}`),
    ]);
    expect(api.ends).toEqual(["completed"]);
  },
);

test("si AnimeAV1 se cae a mitad, los que faltan se leen en jkanime sin repetir los leídos", async () => {
  const { api, site, visited, states } = await open(mezclados, ({ site }) => {
    site.respond = (slug) => {
      if (slug !== "karin") return site.normal(slug);
      site.respond = () => ({ status: 503, html: "" });
      return { status: 503, html: "" };
    };
  });
  await advance(minute);

  expect(site.slugs()).toEqual([home, horario, "bleach", "karin", home]);
  expect(visited.filter((name) => name.startsWith("jkanime"))).toEqual([
    ...["jkanime: karin", "jkanime: naruto"],
  ]);
  // La lista ya se había leído.
  expect(api.ultimos).toHaveLength(1);
  expect(api.ends).toEqual(["completed"]);
  expect(progressOf(states)).toEqual([
    ...["animeav1: 0 de 4", "animeav1: 1 de 4"],
    ...["jkanime: 1 de 3", "jkanime: 2 de 3", "jkanime: 3 de 3"],
  ]);
});

test("sin internet cancela sin probar jkanime: AnimeAV1 no está caído", async () => {
  const { api, visited, internet, site, bothRespond } = await open(mezclados, (world) => {
    world.internet.isUp = false;
    world.bothRespond({ status: 503, html: "" });
  });
  await advance(minute);
  expect(visited).toEqual([`AnimeAV1: ${home}`]);
  expect(api.ends).toEqual(["cancelled"]);

  internet.isUp = true;
  bothRespond({ status: 503, html: "" });
  site.respond = site.normal;
  await advance(16 * minute);
  expect(api.ends).toEqual(["cancelled", "completed"]);
});

/** Con AnimeAV1 caído, jkanime pide la verificación. */
const openWithoutAny = () =>
  open(mezclados, ({ site, jkanime }) => {
    site.respond = () => ({ status: 503, html: "" });
    jkanime.respond = () => verificationPage;
  });

test("con AnimeAV1 caído espera la verificación de jkanime, y al pasarla sigue", async () => {
  const { api, jkanime } = await openWithoutAny();
  await advance(9 * minute);
  expect(jkanime.notifications).toBe(1);
  expect(api.ends).toEqual([]);

  jkanime.solve();
  await advance(minute);
  expect(api.uploads.map(([slug]) => slug)).toEqual(["bleach", "karin", "naruto"]);
  expect(api.ends).toEqual(["completed"]);
});

test("si nadie la pasa se cancela, y sigue en cuanto se puede leer cualquiera de los dos", async () => {
  const { api, site, jkanime } = await openWithoutAny();
  await advance(11 * minute);
  expect(api.ends).toEqual(["cancelled"]);

  site.respond = site.normal;
  await advance(6 * minute);

  // Volvió AnimeAV1, y nadie ha pasado la de jkanime.
  expect(jkanime.notifications).toBe(1);
  expect(api.uploads.map(([slug]) => slug)).toEqual(["bleach", "karin", "toriko"]);
  expect(api.ends).toEqual(["cancelled", "completed"]);
  jkanime.solve();
  await advance(minute);
  expect(api.lateUploads.map(([slug]) => slug)).toEqual(["naruto"]);
});
