import { expect, test, vi } from "vitest";
import { readServidores } from "../sitios/jkanime/reader.ts";
import { fixture } from "../sitios/jkanime/testing.ts";
import type { Measure } from "./calidad.ts";
import { type EnlaceDirecto, searchEnlaces, VerificationNeededError } from "./enlaces.ts";
import type { Medidas } from "./ffmpeg.ts";
import { TransientEnlaceError } from "./servidor-http.ts";

const enlaceOf = (name: string, kind: EnlaceDirecto["kind"] = "file"): EnlaceDirecto => ({
  url: `https://${name}.example/v`,
  kind,
  headers: {},
});

/** La altura del video de cada Servidor que da enlace. `null`, si no se puede medir. */
type Heights = Record<string, number | null>;

/** Busca en los Servidores de un Episodio real. Solo dan enlace los que se diga. */
function setUp(page: string, heights: Heights = {}, resumeWith?: string) {
  /** Los nombres que se resolvieron a la vez, cada vez. */
  const groups: string[] = [];
  const positions: string[] = [];
  const signals: AbortSignal[] = [];
  const servidores = readServidores({ status: 200, html: fixture(page) });
  const left = servidores.find(({ name }) => name === resumeWith);
  const search = searchEnlaces(servidores, {
    resolve: (group, signal) => {
      groups.push(group.map(({ name }) => name).join(", "));
      signals.push(signal);
      return group.map(async ({ name }) => {
        return name in heights ? enlaceOf(name, name === "Tengu" ? "hls" : "file") : null;
      });
    },
    measure: async ({ url }) => {
      const height = Object.entries(heights).find(([name]) => enlaceOf(name).url === url)?.[1];
      const resolution = height ? { width: (height * 16) / 9, height } : null;
      return { resolution, durationSeconds: null };
    },
    resume: left ? { servidor: left, hasLeft: true } : null,
    isLast: true,
    hasInternet: async () => true,
    canUse: ({ kind }) => kind === "file",
    signal: new AbortController().signal,
    onTry: (position, total) => positions.push(`${position} de ${total}`),
  });
  /** Los Servidores que va dando, hasta que no queda ninguno. */
  const all = async () => {
    const names: string[] = [];
    for (let one = await search.best(); one; one = await search.best()) {
      names.push(`${one.servidor.name} ${one.resolution?.height ?? "?"}`);
    }
    return names;
  };
  return { search, all, groups, positions, signals };
}

test("compara los Servidores que suelen dar enlace, y los demás uno a uno si ninguno sirve", async () => {
  const reciente = setUp("episodio-reciente.html");
  expect(await reciente.search.best()).toBeNull();
  expect(reciente.groups).toEqual([
    "Mp4upload, VOE, Streamwish, Desu, Magi",
    "Mega",
    "Filemoon",
    "Mixdrop",
    "Streamtape",
    "Doodstream",
    "SaveFiles",
  ]);
  expect(reciente.positions.at(0)).toBe("1 de 11");
  expect(reciente.positions.at(-1)).toBe("11 de 11");

  // Con otros dominios y con nombres repetidos, que conservan su orden.
  const antiguo = setUp("episodio-antiguo.html");
  await antiguo.search.best();
  expect(antiguo.groups[0]).toBe(
    "Mp4upload, VOE, Streamwish, Tengu, Desu, Magi, Desu, Magi, Desuka",
  );
});

test("gana el de más resolución, sin probar los demás", async () => {
  const { search, groups, signals } = setUp("episodio-reciente.html", {
    Mp4upload: 720,
    VOE: 480,
    Magi: 1080,
    Mega: 2160,
  });
  expect(await search.best()).toEqual({
    servidor: expect.objectContaining({ name: "Magi" }),
    enlace: enlaceOf("Magi"),
    resolution: { width: 1920, height: 1080 },
  });
  expect(groups).toHaveLength(1);
  expect(signals[0]?.aborted).toBe(true);
});

test("a igual resolución gana el orden global, y si uno no sirve sigue el siguiente mejor", async () => {
  const { all } = setUp("episodio-reciente.html", {
    Mega: 1080,
    Desu: 1080,
    Streamwish: 720,
    VOE: 1080,
    Mp4upload: 720,
  });
  expect(await all()).toEqual([
    "VOE 1080",
    "Desu 1080",
    "Mp4upload 720",
    "Streamwish 720",
    "Mega 1080",
  ]);
});

test("el que no se puede medir va detrás de los medidos, y se usa si es el único", async () => {
  const some = setUp("episodio-reciente.html", { Mp4upload: null, Magi: 360 });
  expect(await some.all()).toEqual(["Magi 360", "Mp4upload ?"]);
  const only = setUp("episodio-reciente.html", { Streamwish: null });
  expect(await only.all()).toEqual(["Streamwish ?"]);
});

test("no cuenta con los que no se saben descargar", async () => {
  const { all } = setUp("episodio-antiguo.html", { Tengu: 1080, VOE: 480 });
  expect(await all()).toEqual(["VOE 480"]);
});

test("una Descarga a medias vuelve a su Servidor sin comparar, y si ya no sirve compara los demás", async () => {
  const heights = { Mp4upload: 1080, Streamwish: 720, VOE: 480 };
  const { search, groups } = setUp("episodio-reciente.html", heights, "Streamwish");
  expect(await search.best()).toMatchObject({ servidor: { name: "Streamwish" } });
  expect(groups).toEqual(["Streamwish"]);
  expect(await search.best()).toMatchObject({ servidor: { name: "Mp4upload" } });
  expect(groups[1]).toBe("Mp4upload, VOE, Desu, Magi");
});

test("si se pierde la ventana de uno, detiene a los demás", async () => {
  const signals: AbortSignal[] = [];
  const servidores = readServidores({ status: 200, html: fixture("episodio-reciente.html") });
  const search = searchEnlaces(servidores, {
    resolve: (group, signal) => {
      signals.push(signal);
      return group.map((_, index) =>
        index === 1 ? Promise.reject(new Error("Se cerró")) : new Promise(() => {}),
      );
    },
    measure: async () => null,
    ...{ resume: null, isLast: true, hasInternet: async () => true },
    canUse: () => true,
    signal: new AbortController().signal,
    onTry: () => {},
  });
  await expect(search.best()).rejects.toThrow("Se cerró");
  expect(signals[0]?.aborted).toBe(true);
});

test("cuando uno detiene la comparación, los que terminan después ya no cuentan", async () => {
  const measured = Promise.withResolvers<Medidas | null>();
  const positions: number[] = [];
  const [servidor] = readServidores({ status: 200, html: fixture("episodio-reciente.html") });
  if (!servidor) throw new Error("La página no trae ningún Servidor");
  const search = searchEnlaces([servidor, { ...servidor }, { ...servidor }], {
    resolve: () => [
      Promise.resolve(enlaceOf("medido")),
      Promise.reject(new VerificationNeededError("https://jkanime.net/jkplayer/um")),
      new Promise(() => {}),
    ],
    // ffprobe pudo terminar justo antes de que se le detenga.
    measure: () => measured.promise,
    ...{ resume: null, isLast: true, hasInternet: async () => true },
    canUse: () => true,
    signal: new AbortController().signal,
    onTry: (position) => positions.push(position),
  });
  await expect(search.best()).rejects.toBeInstanceOf(VerificationNeededError);
  measured.resolve(null);
  await new Promise(setImmediate);
  expect(positions).toEqual([1]);
});

/** Busca entre unos Servidores del test, que dan enlace y miden lo que se diga. */
function searchIn(
  names: string[],
  {
    failing = {},
    measured = {},
    sizeBytes = null,
    isLast = false,
    hasInternet = true,
    left,
    measure,
  }: {
    failing?: Record<string, Error>;
    measured?: Record<string, Partial<Medidas> | Error>;
    sizeBytes?: number | null;
    isLast?: boolean;
    hasInternet?: boolean;
    /** De qué Servidor hay una a medias. */
    left?: string;
    /** En lugar de `measured`. */
    measure?: Measure;
  },
) {
  const servidores = names.map((name) => {
    return { name, playerUrl: `https://${name}.example/`, sizeBytes, tab: null };
  });
  const servidor = servidores.find(({ name }) => name === left);
  return searchEnlaces(servidores, {
    resolve: (group) =>
      group.map(async ({ name }) => {
        if (failing[name]) throw failing[name];
        return enlaceOf(name);
      }),
    measure: async (enlace, options) => {
      if (measure) return measure(enlace, options);
      const { url } = enlace;
      const found = Object.entries(measured).find(([name]) => enlaceOf(name).url === url)?.[1];
      if (found instanceof Error) throw found;
      return { resolution: null, durationSeconds: null, ...found };
    },
    canUse: () => true,
    signal: new AbortController().signal,
    onTry: () => {},
    resume: servidor ? { servidor, hasLeft: true } : null,
    isLast,
    hasInternet: async () => hasInternet,
  });
}
const full = { resolution: { width: 1920, height: 1080 } };
const lower = { resolution: { width: 1280, height: 720 } };
const later = new TransientEnlaceError("Ahora no");

test("los nombres se comparan sin distinguir mayúsculas, y salen como los escribe el Sitio", async () => {
  const names = ["Mega", "voe", "MP4Upload", "STREAMWISH"];
  const search = searchIn(names, {
    measured: Object.fromEntries(names.map((name) => [name, lower])),
  });

  const found: string[] = [];
  for (let one = await search.best(); one; one = await search.best()) found.push(one.servidor.name);

  expect(found).toEqual(["MP4Upload", "voe", "STREAMWISH", "Mega"]);
});

test("no se conforma sin saber qué daba uno que falló quizá solo por ahora", async () => {
  const names = ["Mp4upload", "VOE", "Streamwish"];
  const unresolved = { failing: { VOE: later }, measured: { Mp4upload: lower } };
  await expect(searchIn(names, unresolved).best()).rejects.toBe(later);
  const unmeasured = { measured: { VOE: lower, Mp4upload: later } };
  await expect(searchIn(names, unmeasured).best()).rejects.toBe(later);

  // Salvo que ya no quede otro intento, y la culpa no sea de esta PC.
  const last = { ...unmeasured, isLast: true };
  vi.useFakeTimers();
  try {
    const found = searchIn(names, last).best();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(await found).toMatchObject({ servidor: { name: "VOE" } });
  } finally {
    vi.useRealTimers();
  }
  await expect(searchIn(names, { ...last, hasInternet: false }).best()).rejects.toBe(later);
});

test("el que da un enlace que falla también se espera, salvo en el último intento", async () => {
  const names = ["Mp4upload", "VOE"];
  const waited = searchIn(names, {});
  await waited.best();
  await expect(waited.failed(later, false)).rejects.toBe(later);

  const last = searchIn(names, { isLast: true });
  await last.best();
  await last.failed(later, false);
  expect(await last.best()).toMatchObject({ servidor: { name: "VOE" } });
  await last.failed(later, false);
  await expect(last.best()).rejects.toBe(later);
});

test("lo que ya bajó no se tira por un fallo pasajero, ni en el último intento", async () => {
  const names = ["Mp4upload", "VOE"];
  const options = { left: "VOE", isLast: true };
  const unresolved = searchIn(names, { ...options, failing: { VOE: later } });
  await expect(unresolved.best()).rejects.toBe(later);

  const cut = searchIn(names, options);
  expect(await cut.best()).toMatchObject({ servidor: { name: "VOE" } });
  await expect(cut.failed(later, true)).rejects.toBe(later);
});

/** Una medida que solo termina si la detienen, como la de un Servidor colgado. */
const hang = (signal: AbortSignal) =>
  new Promise<never>((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
const medidasOf = (height: number) => ({
  resolution: { width: Math.round((height * 16) / 9), height },
  durationSeconds: null,
});

test("con uno a 1080p, el colgado no lo retrasa más que un margen corto, y se detiene", async () => {
  vi.useFakeTimers();
  try {
    let isStopped = false;
    const search = searchIn(["Mp4upload", "VOE"], {
      measure: async ({ url }, { signal }) => {
        if (url.includes("VOE")) return medidasOf(1080);
        return hang(signal).finally(() => {
          isStopped = true;
        });
      },
    });
    let found: unknown;
    search.best().then((best) => {
      found = best;
    });
    await vi.advanceTimersByTimeAsync(9000);
    expect(found).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1000);
    expect(found).toMatchObject({ servidor: { name: "VOE" } });
    expect(isStopped).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

test("dentro del margen, a igual resolución gana el orden global aunque llegue después", async () => {
  vi.useFakeTimers();
  try {
    const after = (ms: number) =>
      searchIn(["Mp4upload", "VOE"], {
        measure: async ({ url }) => {
          if (url.includes("Mp4upload")) await new Promise((done) => setTimeout(done, ms));
          return medidasOf(1080);
        },
      }).best();
    const inTime = after(8000);
    await vi.advanceTimersByTimeAsync(8000);
    expect(await inTime).toMatchObject({ servidor: { name: "Mp4upload" } });
    const tooLate = after(12_000);
    await vi.advanceTimersByTimeAsync(12_000);
    expect(await tooLate).toMatchObject({ servidor: { name: "VOE" } });
  } finally {
    vi.useRealTimers();
  }
});

test("con uno a 1080p, los que fallan no gastan un intento", async () => {
  const names = ["Mp4upload", "VOE"];
  const unmeasured = { measured: { Mp4upload: later, VOE: full } };
  expect(await searchIn(names, unmeasured).best()).toMatchObject({ servidor: { name: "VOE" } });
  const unresolved = { failing: { Mp4upload: later }, measured: { VOE: full } };
  expect(await searchIn(names, unresolved).best()).toMatchObject({ servidor: { name: "VOE" } });
});

test("si el de 1080p no sirve, se vuelve a los que se dejaron antes de bajar uno de menos", async () => {
  let isReady = false;
  const search = searchIn(["Mp4upload", "VOE", "Streamwish"], {
    measure: async ({ url }) => {
      if (url.includes("Mp4upload")) return medidasOf(1080);
      if (url.includes("VOE")) return medidasOf(720);
      if (!isReady) throw later;
      return medidasOf(1080);
    },
  });
  expect(await search.best()).toMatchObject({ servidor: { name: "Mp4upload" } });
  isReady = true;
  expect(await search.best()).toMatchObject({ servidor: { name: "Streamwish" } });
  expect(await search.best()).toMatchObject({ servidor: { name: "VOE" } });
});

test("con uno a 720p se espera al lento, que puede dar 1080p", async () => {
  vi.useFakeTimers();
  try {
    const found = searchIn(["Mp4upload", "VOE"], {
      measure: async ({ url }) => {
        if (url.includes("Mp4upload")) return medidasOf(720);
        await new Promise((done) => setTimeout(done, 50_000));
        return medidasOf(1080);
      },
    }).best();
    await vi.advanceTimersByTimeAsync(50_000);
    expect(await found).toMatchObject({ servidor: { name: "VOE" } });
  } finally {
    vi.useRealTimers();
  }
});

test("en el último intento espera mucho más por el que dio enlace y sigue sin medir", async () => {
  const limits: number[] = [];
  const measuredAt = { "https://Mp4upload.example/v": 720, "https://VOE.example/v": 1080 };
  const slow = (isLast: boolean, names = ["Mp4upload", "VOE"]) =>
    searchIn(names, {
      isLast,
      measure: async ({ url }, { timeoutMs }) => {
        const height = measuredAt[url as keyof typeof measuredAt];
        // La lentitud, sin gastar el tiempo.
        if (height === 1080) limits.push(timeoutMs);
        if (height === 1080 && timeoutMs <= 60_000) throw later;
        return { resolution: { width: 1, height }, durationSeconds: null };
      },
    }).best();
  await expect(slow(false)).rejects.toBe(later);
  expect(limits).toEqual([60_000]);
  expect(await slow(true)).toMatchObject({ servidor: { name: "VOE" } });
  expect(limits.at(-1)).toBeGreaterThan(290_000);

  // Con uno solo no hay con qué compararlo.
  limits.length = 0;
  expect(await slow(true, ["VOE"])).toMatchObject({ resolution: null });
  expect(limits).toEqual([60_000]);
});

test("en esa espera insiste si la medida falla por ahora, y se rinde si no hay internet o su sitio no existe", async () => {
  vi.useFakeTimers();
  try {
    let calls = 0;
    const search = (failure: Error, failures: number, hasInternet = true) => {
      calls = 0;
      return searchIn(["Mp4upload", "VOE"], {
        isLast: true,
        hasInternet,
        measure: async ({ url }) => {
          if (url.includes("VOE") && ++calls <= failures) throw failure;
          const height = url.includes("VOE") ? 1080 : 720;
          return { resolution: { width: 1, height }, durationSeconds: null };
        },
      }).best();
    };
    const recovered = search(later, 4);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await recovered).toMatchObject({ servidor: { name: "VOE" } });

    // Colgado, no detiene la cola para siempre.
    const hung = search(later, Number.POSITIVE_INFINITY);
    await vi.advanceTimersByTimeAsync(5 * 60_000 + 10_000);
    expect(await hung).toMatchObject({ servidor: { name: "Mp4upload" } });

    await expect(search(later, Number.POSITIVE_INFINITY, false)).rejects.toBe(later);
    const missing = new TransientEnlaceError("No existe", { isHostMissing: true });
    expect(await search(missing, Number.POSITIVE_INFINITY)).toMatchObject({
      servidor: { name: "Mp4upload" },
    });
    expect(calls).toBe(2);
  } finally {
    vi.useRealTimers();
  }
});

test("el que carga bien y no da nada a tiempo se espera, pero no es la explicación de que no haya enlace", async () => {
  const silent = new TransientEnlaceError("No dio ningún video", { isSilent: true });
  const options = { failing: { VOE: silent }, measured: { Mp4upload: lower } };
  await expect(searchIn(["Mp4upload", "VOE"], options).best()).rejects.toBe(silent);
  const last = { ...options, isLast: true };
  expect(await searchIn(["Mp4upload", "VOE"], last).best()).toMatchObject({
    servidor: { name: "Mp4upload" },
  });
  expect(await searchIn(["VOE"], last).best()).toBeNull();
  expect(await searchIn(["Mega"], { failing: { Mega: silent } }).best()).toBeNull();
});

test("si solo queda uno, no hace falta medirlo", async () => {
  const search = searchIn(["Mp4upload"], { measured: { Mp4upload: later } });
  expect(await search.best()).toMatchObject({ resolution: null });
});

test("los que casi nunca dan un enlace no se esperan, pero explican por qué no hubo ninguno", async () => {
  const failing = { Mega: later };
  const some = searchIn(["Mega", "Mixdrop"], { failing });
  expect(await some.best()).toMatchObject({ servidor: { name: "Mixdrop" } });
  await expect(searchIn(["Mega"], { failing }).best()).rejects.toBe(later);
});

test("lo que dura como un anuncio no es el Episodio, si jkanime no dice cuánto pesa", async () => {
  const measured = { Mp4upload: { ...full, durationSeconds: 30 }, VOE: { durationSeconds: 1400 } };
  const names = ["Mp4upload", "VOE"];
  expect(await searchIn(names, { measured }).best()).toMatchObject({
    servidor: { name: "VOE" },
  });
  // Si lo dice, se compara con lo que pesa.
  expect(await searchIn(names, { measured, sizeBytes: 1000 }).best()).toMatchObject({
    servidor: { name: "Mp4upload" },
  });
});
