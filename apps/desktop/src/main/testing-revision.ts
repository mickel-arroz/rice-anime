import {
  type Alta,
  type AnimeAtrasado,
  type EmparejamientoRequest,
  type FichaPorRevisar,
  type FichaRef,
  type FichaUpload,
  fichaKey,
  fichaUpload,
  inicioUpload,
  type ListedEpisodios,
  porSitio,
  type RevisionStatus,
  revisionEnd,
  type Sitio,
  type SitioId,
  sitiosActivos,
  type UltimoAgregado,
  ultimosAgregadosUpload,
} from "@rice-anime/shared";
import { tercerSitio } from "@rice-anime/shared/testing";
import { afterEach, beforeEach, vi } from "vitest";
import type { RevisionState } from "../shared/revision.ts";
import { createRevision, type Revision } from "./revision.ts";
import { isLibreEn } from "./sitios/activos.ts";
import type { Lectura, Page, SitioAdapter } from "./sitios/adapter.ts";
import { createAnimeav1Adapter } from "./sitios/animeav1/adapter.ts";
import { animePage, fixture, upTo } from "./sitios/animeav1/testing.ts";
import { createSitioBrowser, type VerificationWindowEvents } from "./sitios/browser.ts";
import { createJkanimeAdapter } from "./sitios/jkanime/adapter.ts";
import { episodioPageJson, fixture as jkanimeFixture } from "./sitios/jkanime/testing.ts";
import { createSitioReader } from "./sitios/sitio-reader.ts";
import { createSitios } from "./sitios/sitios.ts";
import { enJkanime } from "./testing.ts";

export const second = 1000;
export const minute = 60 * second;
export const hour = 60 * minute;
export const start = Date.parse("2026-12-23T10:00:00.000Z");
export const at = (ms: number) => new Date(start + ms).toISOString();
/** Cómo se anotan las visitas al inicio y al horario. */
export const home = "(inicio)";
export const horario = "(horario)";
export const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** Prepara cada test del archivo que la llama. Sin ella, el reloj es el de verdad. */
export function prepareRevision() {
  beforeEach(() => {
    vi.useFakeTimers({ now: start });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
}

/**
 * La Revisión de la API, con su candado y su propio reloj. Se la usa por HTTP, como la real. Las de
 * `enRespaldo` son las otras Fichas del Anime que tiene el mismo slug, por orden.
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
    /** Las que llegaron sin el candado. No las acepta si la suya ya es de un Sitio que va antes. */
    lateUltimos: [] as UltimoAgregado[][],
    keepsUltimos: false,
    /** Los Animes recién añadidos que llegaron con cada lista. */
    nuevos: [] as Alta[][],
    /** Los que la API pide leer de ellos. */
    porLeer: [] as (FichaRef & Partial<FichaPorRevisar>)[],
    ends: [] as string[],
    /** La lista que se ve no está al día: para la siguiente Revisión basta con 15 minutos. */
    isSinLista: false,
    /** Los Animes que van atrasados. Sin decir su Sitio, en AnimeAV1. */
    atrasados: [] as (Pick<AnimeAtrasado, "slug" | "needsSearch"> & Partial<AnimeAtrasado>)[],
    /** Lo que se dijo al buscar cada uno en otro Sitio, y lo que decide la API. */
    busquedas: [] as [string, EmparejamientoRequest][],
    /** En qué Sitio se buscó cada uno: "jkanime: karin". */
    buscados: [] as string[],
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
  const interval = () => (api.isSinLista ? 15 * minute : 4 * hour);
  const status = (): RevisionStatus => ({
    now: new Date(now()).toISOString(),
    lastCompletedAt: api.last === null ? null : new Date(api.last).toISOString(),
    nextAt: api.last === null ? null : new Date(api.last + interval()).toISOString(),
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
    const [, buscado, donde] = /^PUT \/emparejamientos\/\w+\/(.+)\/(\w+)$/.exec(name) ?? [];
    if (buscado) {
      api.buscados.push(`${donde}: ${buscado}`);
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
          api.atrasados.map(({ slug, ...one }) => ({
            ...{ sitio: "animeav1", slug, title: slug, respaldos: respaldosOf(slug), ...one },
          })),
        );
      case "PUT /revision/inicio":
        if (lockNow() !== "here") return conflict();
        renew();
        api.ultimosAt = now();
        api.hasUltimos = true;
        api.isSinLista = false;
        {
          const { ultimos, nuevos } = inicioUpload.parse(JSON.parse(String(init?.body)));
          api.ultimos.push(ultimos);
          api.nuevos.push(nuevos);
        }
        return new Response(null, { status: 204 });
      case "GET /revision/animes-nuevos":
        if (lockNow() !== "here") return conflict();
        return Response.json(
          api.porLeer.map((one) => ({
            ...{ listed: null, expected: null, alreadyRevised: false },
            ...one,
          })),
        );
      case "GET /revision":
        return Response.json(status());
      case "POST /revision/lock":
      case "POST /revision/lock/manual": {
        const wait = name.endsWith("/manual") ? 15 * minute : interval();
        const isDue = api.last === null || now() - api.last >= wait;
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

/** Lo mismo, sin las imágenes de AnimeAV1, que en otro Sitio no valen. */
const deTercero = <T extends FichaRef>(one: T) => ({
  ...one,
  ...{ sitio: tercerSitio.id, imageUrl: null },
});
const leida = <T, U>({ path, read }: Lectura<T>, change: (value: T) => U): Lectura<U> => ({
  path,
  read: async (page) => change(await read(page)),
});

/** El tercer Sitio, con las mismas páginas que AnimeAV1. */
const tercero: FakeSitio = {
  ...animeav1,
  adapter: {
    ...animeav1.adapter,
    sitio: tercerSitio,
    search: (text, page) => {
      const search = animeav1.adapter.search(text, page);
      return (
        search &&
        leida(search, ({ animes, ...more }) => ({ ...more, animes: animes.map(deTercero) }))
      );
    },
    inicio: () =>
      leida(animeav1.adapter.inicio(), ({ ultimos, nuevos }) => ({
        ultimos: ultimos.map(deTercero),
        nuevos: nuevos.map(deTercero),
      })),
    anime: (slug, options) =>
      leida(
        animeav1.adapter.anime(slug, options),
        (leido) => leido && { ...leido, ficha: { ...leido.ficha, imageUrl: null } },
      ),
  },
};

/** El falso de cada uno. */
const fakeOf = (id: SitioId) => (id === tercerSitio.id ? tercero : { animeav1, jkanime }[id]);

/** Los inicios abiertos ahora, y los que llegó a haber a la vez, de cualquier Sitio. */
interface Inicios {
  open: number;
  max: number;
}

/** Un Sitio falso, detrás del Navegador de verdad. `visited` es de todos, con su nombre delante. */
function fakeSite({ adapter, nameOf, pageOf }: FakeSitio, visited: string[], inicios: Inicios) {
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
  const open = (isLibre: () => boolean, onStateChange: () => void) => {
    const browser = createSitioBrowser({
      isLibre,
      isVerificationPage: adapter.isVerificationPage,
      withPage: async (url, _signal, use) => {
        const slug = nameOf(new URL(url).pathname);
        site.visits.push([(Date.now() - start) / second, slug]);
        visited.push(`${sitio.name}: ${slug}`);
        site.maxOpenPages = Math.max(site.maxOpenPages, ++site.openPages);
        if (slug === home) inicios.max = Math.max(inicios.max, ++inicios.open);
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
          if (slug === home) inicios.open--;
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
 * y `respaldo`, los que solo están en jkanime. `activos` es otra lista de Sitios activos, y se puede cambiar
 * después con `setActivos`. El tercer Sitio solo está si el archivo lo pide con `conTercerSitio`. `fichas` dice, en
 * vez de todo eso, en qué Sitios está cada Anime.
 */
export function setUp({
  slugs = ["bleach", "karin", "toriko"],
  enLosDos = [] as string[],
  respaldo = [] as string[],
  activos = undefined as Sitio[] | undefined,
  fichas = undefined as Record<string, SitioId[]> | undefined,
} = {}) {
  /** Las de cada Anime, en el orden de los Sitios. */
  const porAnime = Object.entries(fichas ?? {}).map(([slug, ids]) =>
    (activos ?? sitiosActivos)
      .filter(({ id }) => ids.includes(id))
      .map(({ id }) => ({ sitio: id, slug })),
  );
  const api = fichas
    ? fakeApi(
        porAnime.flatMap((suyas) => suyas.slice(0, 1)),
        porAnime.flatMap((suyas) => suyas.slice(1)),
      )
    : fakeApi(
        [
          // Mezclados: el orden no lo pone la API.
          ...respaldo.map(enJkanime),
          ...slugs.map((slug) => ({ sitio: "animeav1" as const, slug })),
        ],
        enLosDos.map(enJkanime),
      );
  let actuales = activos;
  const getActivos = activos && (() => actuales ?? []);
  const internet = { isUp: true };
  /** Las páginas de todos los Sitios, en el orden en que se visitaron. */
  const visited: string[] = [];
  const inicios: Inicios = { open: 0, max: 0 };
  const fakes = porSitio((id) => fakeSite(fakeOf(id), visited, inicios));
  const { animeav1: principal, jkanime: deRespaldo } = fakes;
  const states: (RevisionState | null)[] = [];
  /** Los Animes que se avisó que cambiaron en el Catálogo. */
  const saved: string[] = [];
  const onUltimosSaved = vi.fn();
  const onRevisedElsewhere = vi.fn();
  const onPendienteRead = vi.fn();
  const onCompleted = vi.fn<() => void>();
  const onSearched = vi.fn<(result: string) => void>();
  let revision: Revision | undefined;
  const abiertos = porSitio((id) =>
    fakes[id].open(
      () => isLibreEn(getActivos?.() ?? sitiosActivos, id),
      () => sitios.verificationChanged(id),
    ),
  );
  const sitios = createSitios(abiertos, {
    hasInternet: async () => internet.isUp,
    onChange: () => revision?.sitiosChanged(),
    getActivos,
  });
  revision = createRevision({
    request: api.request,
    sitios,
    getActivos,
    hasInternet: async () => internet.isUp,
    onEpisodiosSaved: ({ slug }) => saved.push(slug),
    onUltimosSaved,
    onCompleted,
    onSearched,
    onRevisedElsewhere,
    onPendienteRead,
    onChange: (state) => states.push(state),
  });
  return {
    api,
    /** El falso de cada Sitio. */
    sites: porSitio((id) => fakes[id].site),
    /** AnimeAV1. */
    site: principal.site,
    browser: abiertos.animeav1.browser,
    jkanime: deRespaldo.site,
    jkanimeBrowser: abiertos.jkanime.browser,
    sitios,
    /** La API manda otra lista con la app abierta. */
    setActivos(next: Sitio[]) {
      actuales = next;
      sitios.activosChanged();
      revision.activosChanged();
    },
    internet,
    /** Los dos Sitios piden la verificación, o responden lo que se diga. */
    bothRespond(page: Page) {
      principal.site.respond = () => page;
      deRespaldo.site.respond = () => page;
    },
    visited,
    inicios,
    revision,
    states,
    saved,
    onUltimosSaved,
    onCompleted,
    onSearched,
    onRevisedElsewhere,
    onPendienteRead,
  };
}

/** Por dónde dijo que iba, sin repetir: "AnimeAV1: 0 de 3". */
export const progressOf = (states: (RevisionState | null)[]) =>
  states.flatMap((state) => {
    const { running } = state ?? {};
    return running?.by === "here" ? [`${running.sitio}: ${running.read} de ${running.total}`] : [];
  });

/** Lo mismo, con la sesión ya iniciada. */
export async function open(
  options?: Parameters<typeof setUp>[0],
  prepare?: (world: World) => void,
) {
  const world = setUp(options);
  prepare?.(world);
  world.revision.sessionChecked({ offline: false });
  await advance(0);
  return world;
}
export type World = ReturnType<typeof setUp>;
