import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  type AnimeEnCola,
  type DescargaReport,
  type FichasDeAnime,
  type Seguimiento,
  sitiosConocidos,
} from "@rice-anime/shared";
import { expect, test, vi } from "vitest";
import type { SitioReading, SitiosState } from "../shared/sitios.ts";
import type { ValidarTodosState } from "../shared/validar.ts";
import { createBuscarVideos } from "./descargas/buscar-videos.ts";
import { createComprobar } from "./descargas/comprobacion.ts";
import type { OpenRoot } from "./descargas/descargar.ts";
import { dir, enCola, folder, openDisk, prepareDescargas } from "./descargas/testing-descargas.ts";
import { enJkanime, getActivosDeLaApp, signedIn, sitiosCon } from "./testing.ts";
import { createUsuarioServices } from "./usuario-services.ts";

/* "Validar todos", y cuándo valida la app sola: al elegir la Carpeta raíz y al empezar a seguir un Anime. */

prepareDescargas();

const now = "2026-12-24T20:00:00.000Z";
const seguido = (slug: string, title: string, startEpisodio = 1): Seguimiento => ({
  ...{ ...enJkanime(slug), fichas: [enJkanime(slug)], isSoloEnRespaldo: false },
  ...{ title, imageUrl: null, startEpisodio, createdAt: now, tipo: undefined, estado: undefined },
  ...{ lastEpisodio: null, recentEpisodios: [] },
});

/** Pone los videos de un Anime en una Carpeta raíz. */
async function putVideos(root: string, title: string, ...numbers: number[]) {
  await mkdir(join(root, title), { recursive: true });
  for (const number of numbers) {
    await writeFile(join(root, title, `${String(number).padStart(2, "0")}.mp4`), "un video");
  }
}

interface World {
  seguimientos: Seguimiento[];
  /** Los Episodios que hay de cada Anime, por su slug. Cuatro, si no se dice. */
  episodios?: Record<string, number[]>;
  cola?: AnimeEnCola[];
}

/** Los servicios de un Usuario, con una API falsa y su Carpeta raíz de verdad. */
function open({ seguimientos, episodios = {}, cola = [] }: World) {
  const world = {
    seguimientos,
    cola,
    /** Las peticiones que llegaron, como "GET /seguimientos". */
    requests: [] as string[],
    reports: [] as DescargaReport[],
    /** Lo que empieza así responde un error. */
    failing: null as string | null,
    /** Espera antes de responder qué Fichas tiene un Anime, por su slug. */
    beforeFichas: async (_slug: string) => {},
    root: folder as string | null,
    /** Las veces que se comprobó. */
    rootChecks: 0,
    /** Lo que pasa mientras busca en la carpeta, una sola vez. */
    onSearched: null as (() => void) | null,
    states: [] as ValidarTodosState[],
    /** Lo que se intentó bajar. */
    downloads: [] as string[],
  };
  const fichasOf = (slug: string): FichasDeAnime => ({
    sitios: sitiosConocidos.map(({ id }) => {
      if (id !== "jkanime") return { sitio: id, estado: "missing", ficha: null };
      const title = world.seguimientos.find((one) => one.slug === slug)?.title ?? slug;
      return {
        ...{ sitio: id, estado: "paired" },
        ficha: { slug, title, imageUrl: null, isListed: true, episodios: null },
      };
    }),
    episodios: (episodios[slug] ?? [1, 2, 3, 4]).map((number) => ({ number, detectedAt: now })),
    estado: undefined,
  });
  async function answer(method: string, path: string, body: unknown): Promise<unknown> {
    const slug = path.split("/").at(-1) ?? "";
    if (path === "/seguimientos") return world.seguimientos;
    if (path === "/descargas") return world.cola;
    if (path === "/descargas/terminadas") {
      const reports = body as DescargaReport[];
      world.reports.push(...reports);
      const isLeft = (anime: AnimeEnCola, number: number) =>
        !reports.some((one) => one.slug === anime.slug && one.number === number);
      world.cola = world.cola.map((anime) => ({
        ...anime,
        episodios: anime.episodios.filter(({ number }) => isLeft(anime, number)),
      }));
      return { unknown: [] };
    }
    if (method === "PUT" && path.startsWith("/seguimientos/")) {
      const { startEpisodio } = body as { startEpisodio: number };
      const saved = seguido(slug, slug === "karin" ? "Karin" : slug, startEpisodio);
      world.seguimientos = [saved, ...world.seguimientos.filter((one) => one.slug !== slug)];
      return saved;
    }
    if (method === "PUT" && path.startsWith("/vistos/")) {
      world.seguimientos = world.seguimientos.filter((one) => one.slug !== slug);
      return { version: 1, visto: { fichas: [enJkanime(slug)], calificacion: 4, markedAt: now } };
    }
    const anime = /^\/fichas\/jkanime\/(.+)\/anime$/.exec(path)?.[1];
    if (anime) {
      await world.beforeFichas(anime);
      return fichasOf(anime);
    }
    if (path === "/vistos") return { version: 0, vistos: [] };
    return [];
  }
  const request = async (path: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    world.requests.push(`${method} ${path}`);
    if (world.failing !== null && `${method} ${path}`.startsWith(world.failing)) {
      return new Response(null, { status: 500 });
    }
    if (method === "DELETE") return new Response(null, { status: 204 });
    return Response.json(await answer(method, path, init?.body && JSON.parse(String(init.body))));
  };

  const disk = openDisk();
  const openRoot: OpenRoot = async () => {
    if (world.root === null) return { ok: false, path: null, problem: "missing" };
    world.rootChecks++;
    return disk.openRoot(world.root);
  };
  const buscarVideos = createBuscarVideos({ openRoot, carpetas: disk.carpetas });
  const ignore = () => {};
  const fine = { needsVerification: false, isBlocked: false, caida: null };
  const nothing = async (): Promise<SitioReading<never[]>> => ({ status: "read", value: [] });
  const reader = {
    getState: (): SitiosState => ({ animeav1: fine, jkanime: fine }),
    restUntil: () => {},
    readInicio: async () => ({ status: "read" as const, value: { ultimos: [], nuevos: [] } }),
    hasHorario: () => false,
    readHorario: async () => ({ status: "read" as const, value: null }),
    readAnime: async () => ({ status: "read" as const, value: null }),
    readBusqueda: nothing,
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
        ...{ ajuste: { isEnabled: () => false, enabledAt: () => null }, isInFront: () => false },
        notify: ignore,
      },
      ...{ onFailure: ignore, onChange: ignore },
    },
    dispositivos: { checkSession: async () => {}, onChange: ignore },
    revision: {
      hasInternet: async () => true,
      sitios: reader,
      getActivos: getActivosDeLaApp,
      onEpisodiosSaved: ignore,
      onChange: ignore,
    },
    emparejador: {
      ...{
        reader,
        getActivos: getActivosDeLaApp,
        getSitios: () => sitiosCon(() => "unresponsive"),
      },
      ...{ file: join(dir, "paso.json"), onChange: ignore },
    },
    descargas: {
      descargar:
        ({ slug, number }) =>
        async () => {
          world.downloads.push(`${slug}/${number}`);
          return new Promise(ignore);
        },
      ...{ shareCarpeta: disk.carpetas.share, releaseCarpeta: disk.carpetas.release },
      adoptCarpeta: disk.carpetas.adopt,
      comprobar: createComprobar({ openRoot, carpetas: disk.carpetas }),
      buscarVideos: async (...args) => {
        const found = await buscarVideos(...args);
        const { onSearched } = world;
        world.onSearched = null;
        onSearched?.();
        return found;
      },
      ...{
        registroFile: join(dir, "registro.json"),
        colaFile: join(dir, "cola.json"),
        pausaFile: join(dir, "pausa.json"),
      },
      ...{ notifyDownloaded: ignore, notifyFailed: ignore, notifyChoose: ignore },
      ...{ notifyWaiting: ignore, onChange: ignore, onProgress: ignore },
    },
    validador: { openRoot, onChange: (state) => world.states.push(state) },
  });
  const { validador } = services;
  const session = signedIn({ downloadsSince: now });
  return {
    ...{ world, services, validador },
    /** Entra el Usuario, y carga lo suyo. */
    async signIn({ offline = false } = {}) {
      services.sessionChecked({ ...session, offline });
      if (!offline) {
        await vi.waitFor(() =>
          expect(services.seguimientos.getState().seguimientos).not.toBeNull(),
        );
        await services.synced();
      }
    },
    /** Lo que dice al terminar: qué pasó con cada Anime, por su título. */
    async finished() {
      await vi.waitFor(() => expect(validador.getState().status).not.toBe("searching"));
      const state = validador.getState();
      if (state.status !== "done") return state.status;
      return Object.fromEntries(
        state.animes.map(({ title, validacion: one }) => [
          title,
          one.status === "done" ? { nuevos: one.nuevos, faltan: one.faltan } : one.status,
        ]),
      );
    },
    /** Las carpetas de lo que está descargado en esta PC, por su Episodio. */
    paths: () =>
      Object.fromEntries(
        services.descargas
          .getState()
          .terminadas.map(({ slug, number, exitosa }) => [`${slug}/${number}`, exitosa?.path]),
      ),
  };
}

const tres = [seguido("karin", "Karin"), seguido("bleach", "Bleach"), seguido("trigun", "Trigun")];

test("valida todos los que sigue, de uno en uno, y dice cuántos lleva y qué encontró en cada uno", async () => {
  await putVideos(folder, "Karin", 1, 2);
  await putVideos(folder, "Trigun", 1, 2, 3, 4);
  const { world, validador, services, signIn, finished } = open({ seguimientos: tres });
  await signIn();
  expect(validador.getState()).toEqual({ status: "idle" });

  validador.validarTodos();

  expect(await finished()).toEqual({
    Karin: { nuevos: [1, 2], faltan: [3, 4] },
    Bleach: { nuevos: [], faltan: [1, 2, 3, 4] },
    Trigun: { nuevos: [1, 2, 3, 4], faltan: [] },
  });
  expect(world.states.slice(0, -1)).toEqual([
    { status: "searching", done: 0, total: null },
    { status: "searching", done: 0, total: 3 },
    { status: "searching", done: 1, total: 3 },
    { status: "searching", done: 2, total: 3 },
  ]);
  await vi.waitFor(() => expect(world.reports).toHaveLength(6));
  services.dispose();
});

test("pedirlo otra vez mientras valida no empieza otra", async () => {
  const { world, validador, services, signIn, finished } = open({ seguimientos: tres });
  await signIn();

  validador.validarTodos();
  validador.validarTodos();
  await finished();

  const asked = world.requests.filter((one) => one.endsWith("/anime"));
  expect(asked).toHaveLength(3);
  expect(world.states.filter(({ status }) => status === "done")).toHaveLength(1);
  // Cuando termina, sí.
  validador.validarTodos();
  expect(validador.getState().status).toBe("searching");
  await finished();
  services.dispose();
});

test("si uno falla sigue con los demás, y lo dice", async () => {
  await putVideos(folder, "Karin", 1);
  await putVideos(folder, "Trigun", 1);
  const { world, validador, services, signIn, finished } = open({ seguimientos: tres });
  await signIn();
  world.failing = "GET /fichas/jkanime/bleach";

  validador.validarTodos();

  expect(await finished()).toMatchObject({
    ...{ Karin: { nuevos: [1] }, Bleach: "failed", Trigun: { nuevos: [1] } },
  });
  services.dispose();
});

test("si el disco se desconecta a la mitad no sigue con los demás, y conserva lo que encontró", async () => {
  await putVideos(folder, "Karin", 1);
  const { world, validador, services, signIn, finished } = open({ seguimientos: tres });
  await signIn();
  world.beforeFichas = async (slug) => {
    if (slug === "bleach") await rename(folder, `${folder} fuera`);
  };

  validador.validarTodos();

  expect(await finished()).toMatchObject({ Karin: { nuevos: [1] } });
  expect(validador.getState()).toMatchObject({
    ...{ status: "done", total: 3, animes: [{ slug: "karin" }] },
    problem: { status: "no-folder", path: folder, problem: "missing" },
  });
  expect(world.requests.filter((one) => one.includes("trigun"))).toEqual([]);
  services.dispose();
});

test("al elegir la Carpeta raíz valida todos sin pedirlo; no al abrir la app ni en una Sincronización", async () => {
  await putVideos(folder, "Karin", 1);
  const { world, validador, services, signIn, finished } = open({ seguimientos: tres });
  await signIn();
  services.sessionChecked(signedIn());
  await services.synced();
  expect(world.requests.filter((one) => one.endsWith("/anime"))).toEqual([]);
  expect(world.states).toEqual([]);

  validador.folderChosen();
  expect(await finished()).toMatchObject({ Karin: { nuevos: [1] } });
  services.dispose();
});

test("si se elige antes de que carguen los Seguimientos, los espera", async () => {
  await putVideos(folder, "Karin", 1);
  const { world, validador, services, finished } = open({ seguimientos: tres });
  world.failing = "GET /seguimientos";
  services.sessionChecked(signedIn());
  await vi.waitFor(() => expect(services.seguimientos.getState().failed).toBe(true));

  validador.folderChosen();
  expect(await finished()).toBe("failed");

  world.failing = null;
  validador.folderChosen();
  expect(await finished()).toMatchObject({ Karin: { nuevos: [1] } });
  services.dispose();
});

test("sin ningún Seguimiento no hay nada que decir, y sin conexión no valida y lo dice", async () => {
  const { world, validador, services, signIn, finished } = open({ seguimientos: [] });
  await signIn();
  validador.folderChosen();
  expect(await finished()).toBe("idle");

  world.seguimientos = tres;
  await services.seguimientos.reload();
  const before = world.requests.length;
  await signIn({ offline: true });
  validador.folderChosen();
  expect(await finished()).toBe("offline");
  // Al volver la conexión no valida sola: lo pide el Usuario.
  await signIn();
  expect(await finished()).toBe("offline");
  expect(world.requests.slice(before).filter((one) => one.endsWith("/anime"))).toEqual([]);
  services.dispose();
});

test.each(["mientras pregunta sus Fichas", "mientras busca en la carpeta"])(
  "cambiar de carpeta mientras valida (%s) empieza otra vez en la nueva, y no registra nada más de la anterior",
  async (when) => {
    const nueva = join(dir, "Nueva");
    await putVideos(folder, "Karin", 1);
    await putVideos(folder, "Bleach", 1);
    await putVideos(nueva, "Karin", 1, 2);
    await putVideos(nueva, "Bleach", 2);
    const opened = open({ seguimientos: tres });
    const { world, validador, services, signIn, finished } = opened;
    await signIn();
    world.beforeFichas = async (slug) => {
      if (slug !== "bleach") return;
      world.beforeFichas = async () => {};
      const change = () => {
        world.root = nueva;
        validador.folderChosen();
      };
      if (when === "mientras busca en la carpeta") world.onSearched = change;
      else change();
    };

    validador.validarTodos();

    await vi.waitFor(() => expect(world.root).toBe(nueva));
    expect(await finished()).toEqual({
      // El 1 ya lo había registrado: solo cambia dónde está.
      Karin: { nuevos: [2], faltan: [3, 4] },
      Bleach: { nuevos: [2], faltan: [1, 3, 4] },
      Trigun: { nuevos: [], faltan: [1, 2, 3, 4] },
    });
    expect(opened.paths()).toEqual({
      "karin/1": join(nueva, "Karin", "01.mp4"),
      "karin/2": join(nueva, "Karin", "02.mp4"),
      "bleach/2": join(nueva, "Bleach", "02.mp4"),
    });
    expect(world.states.filter(({ status }) => status === "done")).toHaveLength(1);
    services.dispose();
  },
);

test("al empezar a seguir uno lo valida antes de ver qué le toca, y no baja lo que ya estaba", async () => {
  await putVideos(folder, "Karin", 1, 2);
  const { world, services, signIn } = open({ seguimientos: [] });
  await signIn();
  // La API lo pone en la cola en cuanto se sigue.
  world.cola = [enCola("karin", "Karin", 1, 2, 3)];

  await services.seguimientos.follow(enJkanime("karin"), 1);

  await vi.waitFor(() => expect(world.downloads).toEqual(["karin/3"]));
  expect(world.reports.map(({ number }) => number)).toEqual([1, 2]);
  expect(world.requests.indexOf("POST /descargas/terminadas")).toBeLessThan(
    world.requests.lastIndexOf("GET /descargas"),
  );
  // Es solo de ese: no se dice en Ajustes.
  expect(world.states).toEqual([]);
  services.dispose();
});

test("al cambiar el Episodio de inicio o dejar de verlo no valida, pero sí ve qué le toca", async () => {
  const { world, services, signIn } = open({ seguimientos: tres });
  await signIn();
  const colas = () => world.requests.filter((one) => one === "GET /descargas").length;
  const before = colas();

  await services.seguimientos.follow(enJkanime("karin"), 3);
  await vi.waitFor(() => expect(colas()).toBe(before + 1));
  await services.seguimientos.unfollow(enJkanime("karin"));
  await vi.waitFor(() => expect(colas()).toBe(before + 2));

  expect(world.requests.filter((one) => one.endsWith("/anime"))).toEqual([]);
  services.dispose();
});

test("al marcar uno como Visto deja de seguirlo en el momento, ve qué le toca y no borra sus videos", async () => {
  await putVideos(folder, "Karin", 1, 2);
  const videos = async () => (await readdir(join(folder, "Karin"))).length;
  const { world, services, signIn } = open({ seguimientos: tres });
  await signIn();
  const colas = () => world.requests.filter((one) => one === "GET /descargas").length;
  const before = colas();

  expect(await services.vistos.mark(enJkanime("karin"), 4)).toBe(true);

  const { seguimientos } = services.seguimientos.getState();
  expect(seguimientos?.map(({ slug }) => slug)).toEqual(["bleach", "trigun"]);
  expect(services.vistos.getState().vistos).toMatchObject([
    { fichas: [enJkanime("karin")], calificacion: 4 },
  ]);
  await vi.waitFor(() => expect(colas()).toBe(before + 1));
  expect(await videos()).toBe(2);
  services.dispose();
});

test.each([
  ["no hay Carpeta raíz", { root: null }],
  ["la API falla", { failing: "GET /fichas" }],
])("si al seguir uno %s, igual ve qué le toca", async (_case, broken) => {
  const { world, services, signIn } = open({ seguimientos: [] });
  await signIn();
  world.cola = [enCola("karin", "Karin", 1)];
  Object.assign(world, broken);

  await services.seguimientos.follow(enJkanime("karin"), 1);

  await vi.waitFor(() => expect(world.downloads).toEqual(["karin/1"]));
  services.dispose();
});

test("seguir uno mientras valida todos espera a que termine el que va, no a los demás", async () => {
  const { world, validador, services, signIn, finished } = open({
    seguimientos: [seguido("bleach", "Bleach"), seguido("trigun", "Trigun")],
  });
  await signIn();
  const order: string[] = [];
  const bleach = Promise.withResolvers<void>();
  world.beforeFichas = async (slug) => {
    order.push(slug);
    if (slug === "bleach") await bleach.promise;
  };
  validador.validarTodos();
  await vi.waitFor(() => expect(order).toEqual(["bleach"]));

  await services.seguimientos.follow(enJkanime("karin"), 1);
  expect(order).toEqual(["bleach"]);
  bleach.resolve();
  await finished();

  expect(order).toEqual(["bleach", "karin", "trigun"]);
  services.dispose();
});

test("al elegir la carpeta desde un Detalle, dice qué encontró de ese aunque ya lo validara con todos", async () => {
  await putVideos(folder, "Karin", 1, 2);
  const { validador, services, signIn, finished } = open({ seguimientos: tres });
  await signIn();

  validador.folderChosen();
  const karin = { status: "done", nuevos: [1, 2] };
  expect(await validador.validar(enJkanime("karin"), true)).toMatchObject(karin);
  await finished();
  expect(await validador.validar(enJkanime("karin"), true)).toMatchObject(karin);
  // Pedirlo otra vez sí busca de nuevo.
  await putVideos(folder, "Karin", 3);
  expect(await validador.validar(enJkanime("karin"))).toMatchObject({ nuevos: [3] });
  services.dispose();
});

test("si sale el Usuario mientras valida, no registra nada más ni dice nada", async () => {
  await putVideos(folder, "Karin", 1);
  await putVideos(folder, "Bleach", 1);
  const { world, validador, services, signIn } = open({ seguimientos: tres });
  await signIn();
  const reached = Promise.withResolvers<void>();
  const left = Promise.withResolvers<void>();
  world.beforeFichas = async (slug) => {
    if (slug !== "bleach") return;
    reached.resolve();
    await left.promise;
  };
  validador.validarTodos();
  await reached.promise;

  services.dispose();
  left.resolve();
  await new Promise((resolve) => setTimeout(resolve, 50));

  expect(world.states.at(-1)).toEqual({ status: "idle" });
  // Lo que ya había registrado queda.
  const registro = JSON.parse(await readFile(join(dir, "registro.json"), "utf8"));
  expect(registro).toMatchObject([{ slug: "karin", number: 1, status: "completed" }]);
  expect(world.requests.filter((one) => one.includes("trigun"))).toEqual([]);
});

test("con muchos Animes hace unas pocas peticiones por cada uno, no una por Episodio", async () => {
  const muchos = Array.from({ length: 12 }, (_, index) =>
    seguido(`anime-${index}`, `Serie ${index}`),
  );
  const numbers = Array.from({ length: 50 }, (_, index) => index + 1);
  for (const { title } of muchos) await putVideos(folder, title, ...numbers);
  const { world, validador, services, signIn, finished } = open({
    seguimientos: muchos,
    episodios: Object.fromEntries(muchos.map(({ slug }) => [slug, numbers])),
  });
  await signIn();
  const before = world.requests.length;

  validador.validarTodos();
  await finished();
  await vi.waitFor(() => expect(world.reports).toHaveLength(600));

  expect(world.requests.length - before).toBeLessThanOrEqual(3 * muchos.length);
  services.dispose();
});

test("Validar un Anime comprueba la Carpeta raíz una sola vez", async () => {
  await putVideos(folder, "Karin", 1, 2);
  const { world, validador, services, signIn, finished } = open({ seguimientos: tres });
  await signIn();
  world.rootChecks = 0;

  await validador.validar(enJkanime("karin"));
  expect(world.rootChecks).toBe(1);
  validador.validarTodos();
  await finished();

  expect(world.rootChecks).toBe(1 + tres.length);
  services.dispose();
});

test("si la Carpeta raíz se desconecta mientras pregunta sus Fichas, dice que no está", async () => {
  await putVideos(folder, "Karin", 1);
  const { world, validador, services, signIn } = open({ seguimientos: tres });
  await signIn();
  world.beforeFichas = () => rename(folder, join(dir, "desconectada"));

  const validacion = await validador.validar(enJkanime("karin"));

  expect(validacion).toEqual({ status: "no-folder", path: folder, problem: "missing" });
  services.dispose();
});
