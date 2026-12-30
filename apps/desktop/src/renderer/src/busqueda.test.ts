import { animeav1, jkanime, type Sitio, type SitioId } from "@rice-anime/shared";
import { porSitio } from "@rice-anime/shared/sitios";
import { tercerSitio } from "@rice-anime/shared/testing";
import { describe, expect, test, vi } from "vitest";
import type {
  AnimeEncontrado,
  PaginaDeBusqueda,
  SearchOptions,
  SitioReading,
  SitioState,
} from "../../shared/sitios.ts";
import { type AnimeSearch, busquedaFor, createBuscador, type Donde } from "./busqueda.ts";

vi.mock(import("@rice-anime/shared/sitios"), async (original) =>
  (await import("@rice-anime/shared/testing")).conTercerSitio(original),
);

const flv = tercerSitio;
const bien: SitioState = { needsVerification: false, isBlocked: false, caida: null };
const bloqueado: SitioState = { ...bien, needsVerification: true, isBlocked: true };
const caido: SitioState = {
  ...bien,
  caida: { cause: "unresponsive", retryAt: "2026-12-24T20:15:00.000Z" },
};

type Reading = SitioReading<PaginaDeBusqueda>;
const animesDe = (sitio: SitioId, count: number, from = 1): AnimeEncontrado[] =>
  Array.from({ length: count }, (_, index) => ({
    ...{ sitio, slug: `uno-${from + index}`, title: `Uno ${from + index}`, imageUrl: null },
  }));
const conAnimes = (sitio: Sitio, count: number, nextPage?: number | null): Reading => ({
  status: "read",
  value: { animes: animesDe(sitio.id, count), ...(nextPage !== undefined && { nextPage }) },
});
const ninguno: Reading = { status: "read", value: { animes: [], nextPage: null } };
const unresponsive: Reading = { status: "unresponsive" };
const verification: Reading = { status: "verification" };
/** Todavía no responde. */
const tarda = "tarda";

/** La app con esos Sitios activos, y lo que da cada uno. */
function setUp(activos: readonly Sitio[], answers: Partial<Record<string, Reading | "tarda">>) {
  const sitios = { ...porSitio(() => bien) };
  const donde: Donde = { activos, sitios };
  let search: AnimeSearch | null = null;
  const asked: [id: SitioId, options: SearchOptions | undefined][] = [];
  let pending: ((reading: Reading) => void) | null = null;
  const cancelSearch = async () => {
    pending?.({ status: "cancelled" });
    pending = null;
  };
  const buscador = createBuscador(
    {
      async searchAnimes(id, _text, options) {
        await cancelSearch();
        asked.push([id, options]);
        const answer = answers[id];
        if (answer && answer !== tarda) return answer;
        return new Promise((resolve) => {
          pending = resolve;
        });
      },
      cancelSearch,
      getSitiosState: async () => sitios,
    },
    (next) => {
      search = next;
    },
  );
  const shown = () => {
    if (!search) throw new Error("No hay ninguna búsqueda");
    return search;
  };
  const busqueda = () => busquedaFor(shown(), donde);
  return {
    ...{ answers, donde, sitios, shown, busqueda },
    asked: () => asked.map(([id]) => id),
    lastOptions: () => asked.at(-1)?.[1],
    /** Responde el que tardaba. */
    async answer(reading: Reading) {
      await vi.waitFor(() => expect(pending).not.toBeNull());
      pending?.(reading);
      pending = null;
      await vi.waitFor(() => expect(shown().buscando === null || pending !== null).toBe(true));
    },
    start: () => buscador.start("uno", donde),
    searchOtros: () => buscador.searchOtros(shown(), donde),
    view: (sitio: Sitio) => buscador.view(shown(), sitio, donde),
    loadMore: () => buscador.loadMore(shown(), donde),
    retry: () => buscador.retry(shown(), donde),
    sitiosChanged: () => buscador.sitiosChanged(shown(), donde),
    close: () => buscador.close(),
    isClosed: () => search === null,
    /** El recorrido, como se lee. El que se ve, entre corchetes. */
    recorrido: () =>
      busqueda()
        .pasos.map(({ sitio, va, isCurrent }) => {
          const text = va.name === "read" ? `${va.count}${va.hasMore ? "+" : ""}` : va.name;
          return isCurrent ? `[${sitio.name} ${text}]` : `${sitio.name} ${text}`;
        })
        .join(" - "),
  };
}

const tres = [animeav1, flv, jkanime];

test("busca solo en el primero, y que no dé nada no hace que siga solo", async () => {
  const app = setUp(tres, { animeav1: ninguno });
  const started = app.start();
  expect(app.recorrido()).toBe("AnimeAV1 buscando - AnimeFLV sin-mirar - jkanime sin-mirar");
  expect(app.busqueda()).toMatchObject({ contenido: { name: "loading", sitio: animeav1 } });
  await started;

  expect(app.recorrido()).toBe("[AnimeAV1 0] - AnimeFLV sin-mirar - jkanime sin-mirar");
  expect(app.busqueda()).toMatchObject({ quedanOtros: true, isEnNinguno: false });
  expect(app.asked()).toEqual(["animeav1"]);
});

test("si están caídos pasa solo al siguiente, hasta uno que responda", async () => {
  const app = setUp(tres, {
    ...{ animeav1: unresponsive, animeflv: unresponsive, jkanime: conAnimes(jkanime, 2) },
  });
  Object.assign(app.sitios, { animeav1: caido, animeflv: caido });
  await app.start();

  expect(app.recorrido()).toBe("AnimeAV1 no-responde - AnimeFLV no-responde - [jkanime 2]");
  expect(app.busqueda().quedanOtros).toBe(false);
});

test("si solo falló esa búsqueda, lo dice y no sigue solo", async () => {
  const app = setUp(tres, { animeav1: unresponsive });
  await app.start();

  expect(app.recorrido()).toBe("[AnimeAV1 no-responde] - AnimeFLV sin-mirar - jkanime sin-mirar");
  expect(app.busqueda()).toMatchObject({
    contenido: { name: "problem", problem: "unresponsive" },
    quedanOtros: true,
  });

  app.answers.animeav1 = conAnimes(animeav1, 1);
  await app.retry();
  expect(app.recorrido()).toBe("[AnimeAV1 1] - AnimeFLV sin-mirar - jkanime sin-mirar");
});

test("solo “Reintentar” lee un Sitio que está descansando", async () => {
  const app = setUp([animeav1], { animeav1: conAnimes(animeav1, 1, 2) });
  await app.start();
  app.answers.animeav1 = unresponsive;
  await app.loadMore();
  expect(app.lastOptions()).not.toHaveProperty("isRetry");
  await app.loadMore();
  expect(app.lastOptions()).toMatchObject({ page: 2, isRetry: true });

  await app.start();
  expect(app.lastOptions()).not.toHaveProperty("isRetry");
  await app.retry();
  expect(app.lastOptions()).toMatchObject({ isRetry: true });

  // También si ya no es la búsqueda que se hizo sola.
  await app.searchOtros();
  await app.retry();
  expect(app.lastOptions()).toMatchObject({ isRetry: true });
});

test("en los otros sitios para en el primero con resultados, y desaparece al mirarlos todos", async () => {
  const app = setUp(tres, {
    ...{ animeav1: conAnimes(animeav1, 6), animeflv: conAnimes(flv, 3) },
    jkanime: conAnimes(jkanime, 5),
  });
  await app.start();
  await app.searchOtros();
  expect(app.recorrido()).toBe("AnimeAV1 6 - [AnimeFLV 3] - jkanime sin-mirar");
  expect(app.busqueda().quedanOtros).toBe(true);

  await app.searchOtros();
  expect(app.recorrido()).toBe("AnimeAV1 6 - AnimeFLV 3 - [jkanime 5]");
  expect(app.busqueda().quedanOtros).toBe(false);
  expect(app.asked()).toEqual(["animeav1", "animeflv", "jkanime"]);
});

test.each([
  ["falla", unresponsive, "no-responde"],
  ["no tiene nada", ninguno, "0"],
])("si uno %s, lo dice y continúa", async (_what, reading, text) => {
  const app = setUp(tres, {
    ...{ animeav1: ninguno, animeflv: reading, jkanime: conAnimes(jkanime, 5) },
  });
  await app.start();
  await app.searchOtros();

  expect(app.recorrido()).toBe(`AnimeAV1 0 - AnimeFLV ${text} - [jkanime 5]`);
});

test("si los otros no tienen nada, siguen los resultados que se veían", async () => {
  const app = setUp(tres, {
    ...{ animeav1: conAnimes(animeav1, 6), animeflv: ninguno, jkanime: unresponsive },
  });
  await app.start();
  await app.searchOtros();

  expect(app.recorrido()).toBe("[AnimeAV1 6] - AnimeFLV 0 - jkanime no-responde");
});

test("dice que no está en ninguno solo si se leyeron todos", async () => {
  const app = setUp(tres, { animeav1: ninguno, animeflv: ninguno, jkanime: ninguno });
  await app.start();
  await app.searchOtros();
  expect(app.recorrido()).toBe("AnimeAV1 0 - AnimeFLV 0 - [jkanime 0]");
  expect(app.busqueda()).toMatchObject({ isEnNinguno: true, quedanOtros: false });

  app.answers.animeflv = unresponsive;
  await app.start();
  await app.searchOtros();
  expect(app.busqueda().isEnNinguno).toBe(false);
});

test("con un solo Sitio no se ofrecen otros, tampoco mientras busca", async () => {
  const app = setUp([animeav1], { animeav1: tarda });
  const started = app.start();
  expect(app.busqueda().quedanOtros).toBe(false);
  await app.answer(ninguno);
  await started;

  expect(app.recorrido()).toBe("[AnimeAV1 0]");
  expect(app.busqueda().quedanOtros).toBe(false);
});

test("vuelve a uno ya visto sin buscar otra vez, y ahí carga más", async () => {
  const app = setUp(tres, {
    ...{ animeav1: conAnimes(animeav1, 2, 2), animeflv: conAnimes(flv, 3, 2) },
  });
  await app.start();
  await app.searchOtros();
  expect(app.busqueda().pasos.map(({ canView }) => canView)).toEqual([true, true, false]);
  await app.view(animeav1);
  expect(app.recorrido()).toBe("[AnimeAV1 2+] - AnimeFLV 3+ - jkanime sin-mirar");
  expect(app.asked()).toHaveLength(2);

  app.answers.animeav1 = {
    status: "read",
    value: { animes: animesDe("animeav1", 2, 2), nextPage: null },
  };
  await app.loadMore();
  // Uno estaba repetido.
  expect(app.recorrido()).toBe("[AnimeAV1 3] - AnimeFLV 3+ - jkanime sin-mirar");
  expect(app.asked()).toEqual(["animeav1", "animeflv", "animeav1"]);
  expect(app.lastOptions()).toMatchObject({ page: 2 });
});

test("volver a uno ya visto deja la búsqueda que estaba en marcha", async () => {
  const app = setUp(tres, { animeav1: conAnimes(animeav1, 2), animeflv: tarda });
  await app.start();
  const searching = app.searchOtros();
  await vi.waitFor(() => expect(app.asked()).toHaveLength(2));
  await app.view(animeav1);
  await searching;

  expect(app.recorrido()).toBe("[AnimeAV1 2] - AnimeFLV sin-mirar - jkanime sin-mirar");
  expect(app.busqueda().quedanOtros).toBe(true);
});

test("cerrarla, o buscar otra vez, descarta lo que llegue tarde", async () => {
  const app = setUp(tres, { animeav1: tarda });
  const started = app.start();
  await vi.waitFor(() => expect(app.asked()).toHaveLength(1));
  await app.close();
  await started;
  expect(app.isClosed()).toBe(true);
});

test("uno con verificación la pide de verdad, y al pasarla la búsqueda sigue sola", async () => {
  const app = setUp(tres, { animeav1: ninguno, animeflv: ninguno, jkanime: tarda });
  await app.start();
  const searching = app.searchOtros();
  await vi.waitFor(() => expect(app.asked()).toHaveLength(3));
  // Todavía no se sabe si la pide.
  expect(app.recorrido()).toBe("AnimeAV1 0 - AnimeFLV 0 - jkanime buscando");
  expect(app.lastOptions()).toEqual({ whenAsked: "wait" });

  app.sitios.jkanime = bloqueado;
  expect(app.recorrido()).toBe("AnimeAV1 0 - AnimeFLV 0 - [jkanime verification]");
  expect(app.busqueda()).toMatchObject({
    contenido: { name: "problem", sitio: jkanime, problem: "verification" },
    quedanOtros: false,
  });

  app.sitios.jkanime = bien;
  await app.answer(conAnimes(jkanime, 5));
  await searching;
  expect(app.recorrido()).toBe("AnimeAV1 0 - AnimeFLV 0 - [jkanime 5]");
});

test("se puede dejar atrás el que pide la verificación, y volver a él", async () => {
  const app = setUp([animeav1, jkanime, flv], {
    ...{ animeav1: conAnimes(animeav1, 2), jkanime: tarda, animeflv: conAnimes(flv, 3) },
  });
  await app.start();
  app.searchOtros();
  await vi.waitFor(() => expect(app.asked()).toHaveLength(2));
  app.sitios.jkanime = bloqueado;
  expect(app.busqueda().quedanOtros).toBe(true);

  await app.searchOtros();
  expect(app.recorrido()).toBe("AnimeAV1 2 - jkanime verification - [AnimeFLV 3]");
  expect(app.busqueda().quedanOtros).toBe(false);

  const waiting = app.view(jkanime);
  await vi.waitFor(() => expect(app.asked()).toHaveLength(4));
  expect(app.recorrido()).toBe("AnimeAV1 2 - [jkanime verification] - AnimeFLV 3");
  app.sitios.jkanime = bien;
  await app.answer(conAnimes(jkanime, 5));
  await waiting;
  expect(app.recorrido()).toBe("AnimeAV1 2 - [jkanime 5] - AnimeFLV 3");
});

test("si se pasa la verificación de uno que se dejó atrás, se puede mirar otra vez", async () => {
  const app = setUp([animeav1, jkanime], { animeav1: conAnimes(animeav1, 2), jkanime: tarda });
  await app.start();
  app.searchOtros();
  await vi.waitFor(() => expect(app.asked()).toHaveLength(2));
  app.sitios.jkanime = bloqueado;
  await app.view(animeav1);
  expect(app.recorrido()).toBe("[AnimeAV1 2] - jkanime verification");

  app.sitios.jkanime = bien;
  expect(app.recorrido()).toBe("[AnimeAV1 2] - jkanime sin-mirar");
  expect(app.busqueda().quedanOtros).toBe(true);
});

test("uno libre que pide la verificación está como caído: no se le pide al Usuario, y se sigue", async () => {
  const app = setUp(tres, { animeav1: verification, animeflv: conAnimes(flv, 3) });
  app.sitios.animeav1 = bloqueado;
  await app.start();
  expect(app.recorrido()).toBe("AnimeAV1 no-responde - [AnimeFLV 3] - jkanime sin-mirar");

  const solo = setUp([animeav1], { animeav1: verification });
  solo.sitios.animeav1 = bloqueado;
  await solo.start();
  expect(solo.lastOptions()).toEqual({ whenAsked: "probe" });
  expect(solo.recorrido()).toBe("[AnimeAV1 no-responde]");
  expect(solo.busqueda().contenido).toMatchObject({ name: "problem", problem: "unresponsive" });
});

test("si vuelve uno de más prioridad se puede mirar, y si aún no había nada se busca solo", async () => {
  const app = setUp(tres, { animeav1: unresponsive, animeflv: conAnimes(flv, 3) });
  app.sitios.animeav1 = caido;
  await app.start();
  app.sitios.animeav1 = bien;
  await app.sitiosChanged();
  expect(app.recorrido()).toBe("AnimeAV1 sin-mirar - [AnimeFLV 3] - jkanime sin-mirar");
  app.answers.animeav1 = conAnimes(animeav1, 6);
  await app.searchOtros();
  expect(app.recorrido()).toBe("[AnimeAV1 6] - AnimeFLV 3 - jkanime sin-mirar");

  const vacia = setUp([animeav1, jkanime], { animeav1: unresponsive, jkanime: unresponsive });
  Object.assign(vacia.sitios, { animeav1: caido, jkanime: caido });
  await vacia.start();
  expect(vacia.recorrido()).toBe("AnimeAV1 no-responde - [jkanime no-responde]");
  vacia.sitios.animeav1 = bien;
  vacia.answers.animeav1 = conAnimes(animeav1, 6);
  await vacia.sitiosChanged();
  expect(vacia.recorrido()).toBe("[AnimeAV1 6] - jkanime sin-mirar");
});

const siguienteOf = (app: ReturnType<typeof setUp>) => {
  const { contenido } = app.busqueda();
  return contenido.name === "results" ? contenido.siguiente : null;
};

test("dice si se puede cargar otra página, si ya se está cargando o si no hay más", async () => {
  const app = setUp([animeav1], { animeav1: conAnimes(animeav1, 1) });
  await app.start();
  expect(siguienteOf(app)).toBe("unknown");
  app.answers.animeav1 = conAnimes(animeav1, 1, null);
  await app.start();
  expect(siguienteOf(app)).toBe("none");
  app.answers.animeav1 = conAnimes(animeav1, 1, 2);
  await app.start();
  expect(siguienteOf(app)).toBe("ready");

  app.answers.animeav1 = tarda;
  const loading = app.loadMore();
  expect(siguienteOf(app)).toBe("loading");
  // Solo trae uno repetido, y no es la última.
  await app.answer(conAnimes(animeav1, 1, 3));
  await loading;
  expect(siguienteOf(app)).toBe("ready");
  expect(app.recorrido()).toBe("[AnimeAV1 1+]");
});

test.each([
  [animeav1, "unresponsive", "unresponsive"],
  [animeav1, "changed", "changed"],
  // Uno libre no ofrece pasarla.
  [animeav1, "verification", "unresponsive"],
  [jkanime, "verification", "verification"],
] as const)(
  "si en $name falla otra página ($1), lo cargado sigue y se puede volver a pedir",
  async (sitio, status, said) => {
    const app = setUp([sitio], { [sitio.id]: conAnimes(sitio, 1, 2) });
    await app.start();
    app.answers[sitio.id] = { status };
    await app.loadMore();
    expect(siguienteOf(app)).toBe(said);
    expect(app.recorrido()).toBe(`[${sitio.name} 1+]`);

    app.answers[sitio.id] = { status: "cancelled" };
    await app.loadMore();
    expect(siguienteOf(app)).toBe("ready");
  },
);

describe("si cambia la lista de Sitios con una búsqueda a la vista", () => {
  const conTodos = () =>
    setUp(tres, {
      animeav1: conAnimes(animeav1, 1),
      animeflv: conAnimes(flv, 2),
      jkanime: conAnimes(jkanime, 3),
    });

  test("y se apaga el que se ve, empieza otra vez por el primero que queda", async () => {
    const app = conTodos();
    await app.start();
    const { id } = app.shown();
    app.donde.activos = [flv, jkanime];
    await app.sitiosChanged();

    expect(app.recorrido()).toBe("[AnimeFLV 2] - jkanime sin-mirar");
    // Sigue siendo la misma: conserva sus filtros.
    expect(app.shown()).toMatchObject({ id, text: "uno" });
  });

  test("y se apaga aquel en el que se busca, lo deja y empieza otra vez", async () => {
    const app = setUp(tres, { animeav1: tarda, animeflv: conAnimes(flv, 2) });
    const started = app.start();
    // Ya está buscando en él.
    await new Promise((resolve) => setTimeout(resolve));
    app.donde.activos = [flv, jkanime];
    await app.sitiosChanged();
    await started;

    expect(app.recorrido()).toBe("[AnimeFLV 2] - jkanime sin-mirar");
  });

  test("y se apaga otro, se sigue viendo lo mismo sin buscar nada", async () => {
    const app = conTodos();
    await app.start();
    await app.searchOtros();
    app.donde.activos = [flv, jkanime];
    await app.sitiosChanged();

    expect(app.recorrido()).toBe("[AnimeFLV 2] - jkanime sin-mirar");
    expect(app.asked()).toEqual(["animeav1", "animeflv"]);
  });

  test("y solo cambia el orden, el recorrido lo sigue y no se busca nada", async () => {
    const app = conTodos();
    await app.start();
    app.donde.activos = [jkanime, animeav1, flv];
    await app.sitiosChanged();

    expect(app.recorrido()).toBe("jkanime sin-mirar - [AnimeAV1 1] - AnimeFLV sin-mirar");
    expect(app.asked()).toEqual(["animeav1"]);
  });
});

test("si un Sitio es libre lo dice la lista: al que no lo es se le espera la verificación, y al revés", async () => {
  const app = setUp([{ ...animeav1, isLibre: false }], { animeav1: conAnimes(animeav1, 1, 2) });
  await app.start();
  expect(app.lastOptions()).toEqual({ whenAsked: "wait" });

  app.answers.animeav1 = verification;
  app.sitios.animeav1 = bloqueado;
  await app.loadMore();
  expect(app.lastOptions()).toEqual({ whenAsked: "ask", page: 2 });
  expect(app.busqueda().contenido).toMatchObject({ siguiente: "verification" });

  await app.retry();
  expect(app.busqueda().contenido).toMatchObject({ name: "problem", problem: "verification" });

  const libre = setUp([{ ...jkanime, isLibre: true }], { jkanime: conAnimes(jkanime, 1, 2) });
  await libre.start();
  libre.answers.jkanime = verification;
  await libre.loadMore();
  expect(libre.lastOptions()).toEqual({ whenAsked: "probe", page: 2 });
  expect(libre.busqueda().contenido).toMatchObject({ siguiente: "unresponsive" });
});
