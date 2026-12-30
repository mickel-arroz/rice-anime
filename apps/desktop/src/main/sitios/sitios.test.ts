import {
  animeav1,
  jkanime,
  minuteMs,
  type Sitio,
  type SitioId,
  secondMs,
} from "@rice-anime/shared";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { noDisponible, type SitioReading } from "../../shared/sitios.ts";
import { getActivosDeLaApp } from "../testing.ts";
import type { Page, SitioAdapter } from "./adapter.ts";
import { createAnimeav1Adapter } from "./animeav1/adapter.ts";
import { createSitioBrowser } from "./browser.ts";
import { createJkanimeAdapter } from "./jkanime/adapter.ts";
import { fixture } from "./jkanime/testing.ts";
import { createSitioReader } from "./sitio-reader.ts";
import { createSitios } from "./sitios.ts";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());
const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);

type Failure = Exclude<SitioReading<unknown>["status"], "read">;

/** Dos Sitios abiertos, que solo anotan lo que se les pide. Responden bien, salvo lo que diga `failing`. */
function setUp({ activos = [animeav1, jkanime] as Sitio[] } = {}) {
  const calls: string[] = [];
  const pending = new Set<SitioId>();
  /** Lo que falla de cada uno: "inicio", "búsqueda" o el slug de una Ficha. */
  const failing: Record<SitioId, Record<string, Failure>> = { animeav1: {}, jkanime: {} };
  const internet = { isUp: true };
  /** El inicio de los Sitios no contesta hasta que se le diga. */
  const slow = { isInicioHung: false, answer: () => {} };
  const onChange = vi.fn();
  const answer = <T>(id: SitioId, page: string, value: T): SitioReading<T> => {
    const status = failing[id][page];
    return status ? { status } : { status: "read", value };
  };
  const open = (id: SitioId) => ({
    reader: {
      readPaginaDeBusqueda: async (text: string, page: number) => {
        calls.push(`${id}: busca ${text}${page > 1 ? `, página ${page}` : ""}`);
        return answer(id, "búsqueda", { animes: [] });
      },
      readBusqueda: async (text: string) => {
        calls.push(`${id}: busca ${text}`);
        return answer(id, "búsqueda", []);
      },
      readInicio: async ({ signal }: { signal: AbortSignal }) => {
        calls.push(`${id}: lee los Últimos agregados`);
        if (slow.isInicioHung) {
          await new Promise<void>((resolve) => {
            slow.answer = resolve;
            signal.addEventListener("abort", () => resolve());
          });
          if (signal.aborted) return { status: "cancelled" as const };
        }
        return answer(id, "inicio", { ultimos: [], nuevos: [] });
      },
      hasHorario: () => true,
      readHorario: async () => {
        calls.push(`${id}: lee el horario`);
        return answer(id, "horario", null);
      },
      readAnime: async ({ slug }: { slug: string }) => {
        calls.push(`${id}: lee ${slug}`);
        return answer(id, slug, null);
      },
      readServidores: async ({ slug, number }: { slug: string; number: number }) => {
        calls.push(`${id}: lee ${slug}/${number}`);
        return answer(id, `${slug}/${number}`, []);
      },
    },
    browser: {
      getState: () => ({ needsVerification: pending.has(id), isBlocked: pending.has(id) }),
      openVerification: () => void calls.push(`${id}: abre la verificación`),
      cancelVerification: () => void pending.delete(id),
    },
  });
  const sitios = createSitios(
    { animeav1: open("animeav1"), jkanime: open("jkanime") },
    { hasInternet: async () => internet.isUp, onChange, getActivos: () => activos },
  );
  const options = { signal: new AbortController().signal };
  return {
    calls,
    /** Los que se usan. Se pueden cambiar. */
    activos,
    pending,
    failing,
    internet,
    slow,
    onChange,
    sitios,
    readInicio: (id: SitioId) => sitios.readInicio(id, options),
    readFicha: (id: SitioId, slug: string) =>
      sitios.readAnime({ sitio: id, slug }, { known: null, ...options }),
    /** Por qué no se puede usar AnimeAV1. */
    why: () => noDisponible(sitios.getState().animeav1),
    /** Las visitas a AnimeAV1. */
    visits: () => calls.filter((call) => /^animeav1: (busca|lee)/.test(call)).length,
  };
}

test("busca solo en el Sitio que se le pide", async () => {
  const { calls, sitios } = setUp();

  await sitios.search("jkanime", "karin");
  expect(calls).toEqual(["jkanime: busca karin"]);
});

test.each(["animeav1", "jkanime"] as const)(
  "con %s apagado no se visita para nada, ni cuenta como caído, y al reactivarlo se usa",
  async (apagado) => {
    const { calls, activos, pending, sitios, readInicio, readFicha } = setUp();
    activos.splice(0, activos.length, ...[animeav1, jkanime].filter(({ id }) => id !== apagado));
    pending.add(apagado);
    const { signal } = new AbortController();

    const readings = await Promise.all([
      sitios.search(apagado, "karin"),
      sitios.readBusqueda(apagado, "karin", { signal }),
      sitios.readComplemento(apagado, "karin", signal),
      readInicio(apagado),
      sitios.readHorario(apagado, { signal }),
      readFicha(apagado, "karin"),
      sitios.readServidores({ sitio: apagado, slug: "karin", number: 1 }, signal),
    ]);
    sitios.openVerification(apagado);
    await advance(60 * minuteMs);
    expect(readings.map(({ status }) => status)).toEqual(readings.map(() => "unresponsive"));
    expect(calls).toEqual([]);
    expect(sitios.getToVerify()).toBeNull();
    expect(sitios.isDown(apagado)).toBe(false);
    // La verificación que tenía a medias se cierra.
    sitios.activosChanged();
    expect(sitios.getState()[apagado].needsVerification).toBe(false);

    activos.splice(0, activos.length, animeav1, jkanime);
    expect(await readFicha(apagado, "karin")).toMatchObject({ status: "read" });
  },
);

test("lee la página de la búsqueda que se le pide", async () => {
  const { calls, sitios } = setUp();

  await sitios.search("animeav1", "karin", { page: 3 });
  expect(calls).toEqual(["animeav1: busca karin, página 3"]);
});

/** Los dos Sitios con su lector y su Navegador de verdad. Todas las páginas responden lo mismo. */
function setUpBusqueda(respond: (visits: number) => Promise<Page>) {
  let visits = 0;
  const open = (adapter: SitioAdapter) => {
    const browser = createSitioBrowser({
      isLibre: () => adapter.sitio.isLibre,
      isVerificationPage: adapter.isVerificationPage,
      withPage: async (_url, _signal, use) => {
        const page = await respond(++visits);
        return use({ ...page, post: () => Promise.reject(new Error("Sin uso")) });
      },
      openVerificationWindow: () => ({ focus: () => {}, close: () => {} }),
      isAppFocused: () => true,
      notifyVerification: () => {},
      onStateChange: () => {},
    });
    return { browser, reader: createSitioReader({ adapter, browser, siteUrl: adapter.sitio.url }) };
  };
  return createSitios(
    { animeav1: open(createAnimeav1Adapter()), jkanime: open(createJkanimeAdapter()) },
    { hasInternet: async () => true, onChange: () => {}, getActivos: getActivosDeLaApp },
  );
}
const resultados: Page = { status: 200, html: fixture("busqueda-aproximada.html") };

test.each<[SitioId, number]>([
  ["jkanime", 1],
  ["animeav1", 1],
  ["animeav1", 2],
])(
  "una búsqueda nueva cancela la anterior, que era en %s y leía la página %i",
  async (previous, page) => {
    const first = Promise.withResolvers<Page>();
    const sitios = setUpBusqueda(async (visits) => (visits === 1 ? first.promise : resultados));

    const old = sitios.search(previous, "one", { page });
    const latest = sitios.search("jkanime", "karin");
    first.resolve(resultados);

    expect(await old).toEqual({ status: "cancelled" });
    expect(await latest).toMatchObject({ status: "read" });
  },
);

test("cancelar sin buscar nada no falla, y cancela la búsqueda en curso", async () => {
  const sitios = setUpBusqueda(() => new Promise(() => {}));
  sitios.cancelSearch();

  const pending = sitios.search("jkanime", "karin");
  sitios.cancelSearch();

  expect(await pending).toEqual({ status: "cancelled" });
});

test("buscar aparte no cancela la búsqueda que hay en marcha, ni ella a esa", async () => {
  const pages = Promise.withResolvers<Page>();
  const sitios = setUpBusqueda(() => pages.promise);
  const { signal } = new AbortController();

  const early = sitios.readBusqueda("jkanime", "karin", { signal });
  const searched = sitios.search("jkanime", "karin");
  const late = sitios.readBusqueda("jkanime", "karin", { signal });
  pages.resolve(resultados);

  for (const one of [early, searched, late]) expect(await one).toMatchObject({ status: "read" });
});

test("los Últimos agregados y el horario son del Sitio que se le pide", async () => {
  const { calls, sitios } = setUp();
  const options = { signal: new AbortController().signal };

  await sitios.readInicio("animeav1", options);
  await sitios.readHorario("animeav1", options);
  await sitios.readInicio("jkanime", options);
  expect(calls).toEqual([
    "animeav1: lee los Últimos agregados",
    "animeav1: lee el horario",
    "jkanime: lee los Últimos agregados",
  ]);
});

test("cada Ficha se lee en su Sitio", async () => {
  const { calls, sitios } = setUp();
  const options = { known: null, signal: new AbortController().signal };

  await sitios.readAnime({ sitio: "animeav1", slug: "karin" }, options);
  await sitios.readAnime({ sitio: "jkanime", slug: "karin" }, options);
  expect(calls).toEqual(["animeav1: lee karin", "jkanime: lee karin"]);
});

test("la verificación de cada uno va aparte, y si la piden los dos va antes la del principal", () => {
  const { calls, pending, sitios } = setUp();
  expect(sitios.getToVerify()).toBeNull();

  pending.add("jkanime");
  expect(sitios.getState()).toEqual({
    animeav1: { needsVerification: false, isBlocked: false, caida: null },
    jkanime: { needsVerification: true, isBlocked: true, caida: null },
  });
  expect(sitios.getToVerify()?.name).toBe("jkanime");
  pending.add("animeav1");
  expect(sitios.getToVerify()?.name).toBe("AnimeAV1");

  sitios.openVerification("jkanime");
  expect(calls).toEqual(["jkanime: abre la verificación"]);
});

test("un Sitio que no existe se rechaza: llega por IPC", () => {
  const { calls, sitios } = setUp();

  expect(() => sitios.search("otro" as SitioId, "karin")).toThrow();
  expect(() => sitios.openVerification("__proto__" as SitioId)).toThrow();
  expect(calls).toEqual([]);
});

test("una búsqueda que no es un texto, o una página que no existe, se rechaza: llega por IPC", () => {
  const { calls, sitios } = setUp();

  expect(() => sitios.search("jkanime", null as unknown as string)).toThrow();
  for (const page of [0, 1.5, "2" as unknown as number]) {
    expect(() => sitios.search("animeav1", "karin", { page })).toThrow();
  }
  expect(calls).toEqual([]);
});

test.each(["unresponsive", "changed"] as const)(
  "si falla el inicio de AnimeAV1 (%s) no lo visita nadie en 15 minutos, y después lo prueba solo",
  async (status) => {
    const { failing, sitios, readInicio, readFicha, why, visits, onChange } = setUp();
    failing.animeav1 = { inicio: status };

    expect(await readInicio("animeav1")).toEqual({ status });
    expect(why()).toBe(status);
    expect(sitios.getState().animeav1.caida?.retryAt).toBe(
      new Date(Date.now() + 15 * minuteMs).toISOString(),
    );
    expect(onChange).toHaveBeenCalledTimes(1);

    // Lo que se le pida mientras tanto termina enseguida, por lo mismo.
    await advance(14 * minuteMs);
    expect(await sitios.search("animeav1", "karin")).toEqual({ status });
    expect(await readFicha("animeav1", "karin")).toEqual({ status });
    expect(visits()).toBe(1);

    // Sigue igual: otros 15 minutos.
    await advance(minuteMs + 10 * secondMs);
    expect(visits()).toBe(2);
    expect(why()).toBe(status);
    await advance(14 * minuteMs);
    expect(visits()).toBe(2);

    failing.animeav1 = {};
    await advance(minuteMs + 10 * secondMs);
    expect(visits()).toBe(3);
    expect(why()).toBeNull();
    expect(await sitios.search("animeav1", "karin")).toEqual({
      status: "read",
      value: { animes: [] },
    });
    // Ya no hay nada que probar.
    await advance(60 * minuteMs);
    expect(visits()).toBe(4);
  },
);

describe("con AnimeAV1 caído, “Reintentar”", () => {
  const { signal } = new AbortController();
  type World = ReturnType<typeof setUp>;
  const ficha = { sitio: "animeav1", slug: "karin" } as const;
  test.each<[string, (world: World, isRetry: boolean) => Promise<SitioReading<unknown>>]>([
    [
      "la búsqueda, o su página siguiente",
      ({ sitios }, isRetry) => sitios.search("animeav1", "karin", { page: 2, isRetry }),
    ],
    [
      "la búsqueda de una Ficha",
      ({ sitios }, isRetry) => sitios.readBusqueda("animeav1", "karin", { signal, isRetry }),
    ],
    [
      "una Ficha",
      ({ sitios }, isRetry) => sitios.readAnime(ficha, { known: null, signal, isRetry }),
    ],
  ])("lee de verdad %s, y si responde ya no está caído", async (_what, read) => {
    const world = setUp();
    const all = {
      inicio: "unresponsive",
      búsqueda: "unresponsive",
      karin: "unresponsive",
    } as const;
    world.failing.animeav1 = all;
    await world.readInicio("animeav1");

    // Sigue igual: una sola visita, y descansa hasta la misma hora.
    const { caida } = world.sitios.getState().animeav1;
    await advance(minuteMs);
    expect(await read(world, true)).toEqual({ status: "unresponsive" });
    expect(world.visits()).toBe(2);
    expect(world.sitios.getState().animeav1.caida).toEqual(caida);

    world.failing.animeav1 = {};
    expect(await read(world, false)).toEqual({ status: "unresponsive" });
    expect(world.visits()).toBe(2);
    expect(await read(world, true)).toMatchObject({ status: "read" });
    expect(world.why()).toBeNull();
  });
});

describe("si su inicio ya se está leyendo cuando toca probarlo", () => {
  /** AnimeAV1 está caído, ya pasó el rato, y alguien lee su inicio, que tarda. */
  async function setUpReading() {
    const world = setUp();
    world.failing.animeav1 = { inicio: "unresponsive" };
    await world.readInicio("animeav1");
    vi.setSystemTime(Date.now() + 16 * minuteMs);
    world.slow.isInicioHung = true;
    const controller = new AbortController();
    const reading = world.sitios.readInicio("animeav1", controller);
    await advance(30 * secondMs);
    return { ...world, controller, reading };
  }

  test("no lo visita otra vez: esa lectura dirá si volvió", async () => {
    const { slow, reading, visits, why } = await setUpReading();
    expect(visits()).toBe(2);

    slow.answer();
    expect(await reading).toEqual({ status: "unresponsive" });
    expect(why()).toBe("unresponsive");
    slow.isInicioHung = false;
    await advance(14 * minuteMs);
    expect(visits()).toBe(2);
    await advance(minuteMs + 10 * secondMs);
    expect(visits()).toBe(3);
  });

  test("y si esa lectura se cancela, lo prueba enseguida", async () => {
    const { controller, reading, visits } = await setUpReading();
    controller.abort();
    expect(await reading).toEqual({ status: "cancelled" });
    await advance(10 * secondMs);
    expect(visits()).toBe(3);
  });
});

describe.each(["la del Usuario", "la que nadie pidió"])("una búsqueda que falla, %s", (quien) => {
  const search = ({ sitios }: ReturnType<typeof setUp>) =>
    quien === "la del Usuario"
      ? sitios.search("animeav1", "karin")
      : sitios.readBusqueda("animeav1", "karin", { signal: new AbortController().signal });

  test.each(["unresponsive", "changed"] as const)(
    "no es una caída si el inicio responde (%s)",
    async (status) => {
      const world = setUp();
      world.failing.animeav1 = { búsqueda: status };

      expect(await search(world)).toEqual({ status });

      expect(world.why()).toBeNull();
      expect(await world.readFicha("animeav1", "karin")).toEqual({ status: "read", value: null });
    },
  );

  test("es una caída si el inicio también falla, y se sabe al terminar la búsqueda", async () => {
    const world = setUp();
    world.failing.animeav1 = { búsqueda: "unresponsive", inicio: "unresponsive" };

    await search(world);

    expect(world.why()).toBe("unresponsive");
    expect(world.visits()).toBe(2);
  });
});

test("si falla la búsqueda del Usuario y el inicio no contesta pronto, no espera más", async () => {
  const { failing, slow, sitios, why } = setUp();
  failing.animeav1 = { búsqueda: "unresponsive" };
  slow.isInicioHung = true;

  const searched = sitios.search("animeav1", "karin");
  await advance(10 * secondMs);

  expect(await searched).toEqual({ status: "unresponsive" });
  expect(why()).toBe("unresponsive");
});

test("una búsqueda en jkanime que falla no visita además su inicio", async () => {
  const { calls, failing, sitios } = setUp();
  failing.jkanime = { búsqueda: "unresponsive" };
  await sitios.readBusqueda("jkanime", "karin", { signal: new AbortController().signal });
  expect(calls).toEqual(["jkanime: busca karin"]);
});

test.each(["unresponsive", "changed"] as const)(
  "si falla la búsqueda de un dato que solo completa lo que ya se ve (%s), no visita nada más ni es una caída",
  async (status) => {
    const { calls, failing, sitios, why } = setUp();
    failing.animeav1 = { búsqueda: status, inicio: "unresponsive" };
    const { signal } = new AbortController();

    expect(await sitios.readComplemento("animeav1", "karin", signal)).toEqual({ status });

    expect(calls).toEqual(["animeav1: busca karin"]);
    expect(why()).toBeNull();
  },
);

test.each(["unresponsive", "changed"] as const)(
  "que falle una sola Ficha, o el horario (%s), no es una caída",
  async (status) => {
    const { failing, sitios, readFicha, why } = setUp();
    failing.animeav1 = { karin: status, horario: status };

    expect(await readFicha("animeav1", "karin")).toEqual({ status });
    await sitios.readHorario("animeav1", { signal: new AbortController().signal });

    expect(why()).toBeNull();
    expect(await readFicha("animeav1", "bleach")).toEqual({ status: "read", value: null });
  },
);

test("no tener internet no es una caída, y perderlo después no quiere decir que haya vuelto", async () => {
  const { failing, internet, readInicio, why } = setUp();
  failing.animeav1 = { inicio: "unresponsive" };
  internet.isUp = false;
  expect(await readInicio("animeav1")).toEqual({ status: "unresponsive" });
  expect(why()).toBeNull();

  internet.isUp = true;
  await readInicio("animeav1");
  internet.isUp = false;
  await advance(20 * minuteMs);
  expect(why()).toBe("unresponsive");
});

test("con su verificación pendiente el primero, que es jkanime, no está disponible, y a los 15 minutos prueba si aún la pide", async () => {
  const { calls, failing, pending, sitios } = setUp({ activos: [jkanime, animeav1] });
  const why = () => noDisponible(sitios.getState().jkanime);
  const visits = () => calls.filter((call) => call.startsWith("jkanime: lee")).length;
  failing.jkanime = { inicio: "verification" };
  pending.add("jkanime");
  sitios.verificationChanged("jkanime");
  expect(why()).toBe("verification");

  await advance(15 * minuteMs + 10 * secondMs);
  expect(visits()).toBe(1);
  await advance(14 * minuteMs);
  expect(visits()).toBe(1);

  pending.delete("jkanime");
  sitios.verificationChanged("jkanime");
  expect(why()).toBeNull();
  await advance(60 * minuteMs);
  expect(visits()).toBe(1);
});

test("jkanime no se prueba solo: se usa siempre que haga falta, y su fallo se olvida", async () => {
  const { calls, failing, sitios, readInicio, readFicha } = setUp();
  const isDown = () => sitios.getState().jkanime.caida !== null;
  failing.jkanime = { inicio: "unresponsive" };
  await readInicio("jkanime");
  expect(isDown()).toBe(true);
  await readFicha("jkanime", "karin");
  expect(calls).toEqual(["jkanime: lee los Últimos agregados", "jkanime: lee karin"]);
  // Si respondió, ya no está caído.
  expect(isDown()).toBe(false);

  await readInicio("jkanime");
  await advance(15 * minuteMs + 10 * secondMs);
  expect(isDown()).toBe(false);
  expect(calls).toHaveLength(3);
});

test("al olvidar su fallo queda por comprobar, sin que se vea disponible entre medias, hasta que se vuelve a leer", async () => {
  const { failing, sitios, onChange, readInicio, readFicha } = setUp();
  const jkanime = () => sitios.getState().jkanime;
  failing.jkanime = { inicio: "unresponsive", karin: "unresponsive" };
  await readInicio("jkanime");
  onChange.mockClear();
  await advance(15 * minuteMs + 10 * secondMs);
  expect(jkanime()).toMatchObject({ caida: null, porComprobar: "unresponsive" });
  expect(onChange).toHaveBeenCalledOnce();

  // Lo primero que se lee falla: sigue caído, aunque sea solo la página de una Ficha.
  await readFicha("jkanime", "karin");
  expect(jkanime().caida).toMatchObject({ cause: "unresponsive" });
  await advance(15 * minuteMs + 10 * secondMs);
  failing.jkanime = {};
  await readFicha("jkanime", "karin");
  expect(jkanime()).toEqual({ needsVerification: false, isBlocked: false, caida: null });
});

describe("los Servidores de un Episodio", () => {
  const { signal } = new AbortController();
  const read = (sitios: ReturnType<typeof setUp>["sitios"], sitio: SitioId = "animeav1") =>
    sitios.readServidores({ sitio, slug: "karin", number: 1 }, signal);

  test("si no queda otro, se comprueba jkanime entero, y caído no se vuelve a visitar por cada Episodio", async () => {
    const { calls, failing, sitios } = setUp();
    failing.jkanime = { "karin/1": "unresponsive" };
    await read(sitios, "jkanime");
    expect(await sitios.confirmDown("jkanime")).toBe(false);

    failing.jkanime = { "karin/1": "unresponsive", inicio: "unresponsive" };
    await read(sitios, "jkanime");
    expect(await sitios.confirmDown("jkanime")).toBe(true);
    const before = calls.length;
    expect(await sitios.confirmDown("jkanime")).toBe(true);
    expect(await read(sitios, "jkanime")).toEqual({ status: "unresponsive" });
    expect(calls).toHaveLength(before);
    // Al olvidarlo, el primero que lo necesite dice si volvió.
    await advance(15 * minuteMs + 10 * secondMs);
    await read(sitios, "jkanime");
    expect(calls.slice(before)).toEqual(["jkanime: lee karin/1"]);
    expect(sitios.isDown("jkanime")).toBe(true);
  });

  test.each([
    ["el primero", animeav1.id, [animeav1, jkanime]],
    ["otro", animeav1.id, [jkanime, animeav1]],
  ] as [string, SitioId, Sitio[]][])(
    "si es %s, su inicio se mira una vez por cada página que falla, lo pregunten las veces que lo pregunten",
    async (_name, id, activos) => {
      const { calls, failing, sitios } = setUp({ activos });
      failing[id]["karin/1"] = "unresponsive";
      const inicio = `${id}: lee los Últimos agregados`;
      for (const times of [1, 2, 3, 4]) {
        await read(sitios, id);
        expect(await sitios.confirmDown(id)).toBe(false);
        expect(await sitios.confirmDown(id)).toBe(false);
        expect(calls.filter((call) => call === inicio)).toHaveLength(times);
      }
    },
  );

  test("si solo falla la página de un Episodio, AnimeAV1 sigue disponible", async () => {
    const { calls, failing, sitios, why } = setUp();
    failing.animeav1["karin/1"] = "unresponsive";
    expect(await read(sitios)).toEqual({ status: "unresponsive" });
    // Lo dice su inicio.
    expect(calls).toEqual(["animeav1: lee karin/1", "animeav1: lee los Últimos agregados"]);
    expect(sitios.isDown("animeav1")).toBe(false);
    expect(why()).toBeNull();

    failing.animeav1["karin/1"] = "changed";
    await read(sitios);
    expect(sitios.isDown("animeav1")).toBe(false);
    expect(why()).toBeNull();
  });

  test("si falla todo AnimeAV1 no se vuelve a visitar durante 15 minutos", async () => {
    const { failing, sitios, visits } = setUp();
    Object.assign(failing.animeav1, { "karin/1": "unresponsive", inicio: "unresponsive" });
    await read(sitios);
    expect(sitios.isDown("animeav1")).toBe(true);
    const before = visits();
    await advance(14 * minuteMs);
    expect(await read(sitios)).toEqual({ status: "unresponsive" });
    expect(visits()).toBe(before);
  });

  test("sin internet no se da por caído", async () => {
    const { failing, internet, sitios } = setUp();
    Object.assign(failing.animeav1, { "karin/1": "unresponsive", inicio: "unresponsive" });
    internet.isUp = false;
    await read(sitios);
    expect(sitios.isDown("animeav1")).toBe(false);
  });

  test("jkanime no se visita más de lo necesario", async () => {
    const { calls, failing, sitios } = setUp();
    failing.jkanime["karin/1"] = "unresponsive";
    await read(sitios, "jkanime");
    expect(calls).toEqual(["jkanime: lee karin/1"]);
  });
});
