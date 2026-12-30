import { type SitioId, sitiosActivos } from "@rice-anime/shared";
import { describe, expect, test, vi } from "vitest";
import type { Servidor } from "../sitios/adapter.ts";
import { readServidores as readAnimeav1 } from "../sitios/animeav1/reader.ts";
import { fixture as animeav1Fixture } from "../sitios/animeav1/testing.ts";
import { readServidores as readAnimeflv } from "../sitios/animeflv/reader.ts";
import { fixture as animeflvFixture, suelto } from "../sitios/animeflv/testing.ts";
import { readServidores } from "../sitios/jkanime/reader.ts";
import { fixture } from "../sitios/jkanime/testing.ts";
import type { Measure } from "./calidad.ts";
import {
  type Apertura,
  type EnlaceDirecto,
  searchEnlaces,
  VerificationNeededError,
} from "./enlaces.ts";
import type { Medidas } from "./ffmpeg.ts";
import { TransientEnlaceError } from "./servidor-http.ts";

const enlaceOf = (name: string, kind: EnlaceDirecto["kind"] = "file"): EnlaceDirecto => ({
  url: `https://${name}.example/v`,
  kind,
  headers: {},
});

/** La altura del video de cada Servidor que da enlace. `null`, si no se puede medir. */
type Heights = Record<string, number | null>;

const servidoresOf: Record<SitioId, (page: string) => ReturnType<typeof readAnimeav1>> = {
  animeav1: (page) => readAnimeav1({ status: 200, html: animeav1Fixture(page) }),
  animeflv: (page) => readAnimeflv({ status: 200, html: animeflvFixture(page) }, suelto),
  jkanime: (page) => readServidores({ status: 200, html: fixture(page) }),
};

/** Solo ese Sitio tiene el Episodio, con esos Servidores. */
const openOnly =
  (sitio: SitioId, servidores: Servidor[]) =>
  async (id: SitioId): Promise<Apertura> =>
    id === sitio
      ? {
          status: "open",
          servidores: servidores.map((servidor) => ({ ...servidor, sitio, slug: "karin" })),
        }
      : { status: "closed" };

/** Sin nada a medias, ni reintentos, ni otros Episodios en esta PC. */
const alone = {
  resume: null,
  hasRetries: () => false,
  onRetry: () => {},
  hasInternet: async () => true,
  longestOnPc: async () => null,
};

/** Busca en los Servidores de un Episodio real. Solo dan enlace los que se diga. */
function setUp(
  page: string,
  heights: Heights = {},
  { resumeWith, sitio = "jkanime" }: { resumeWith?: string; sitio?: SitioId } = {},
) {
  /** Los nombres que se resolvieron a la vez, cada vez. */
  const groups: string[] = [];
  const signals: AbortSignal[] = [];
  const servidores = servidoresOf[sitio](page);
  if (servidores === "dubbed-only") throw new Error("Solo está doblado");
  const search = searchEnlaces({
    activos: sitiosActivos,
    open: openOnly(sitio, servidores),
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
    ...alone,
    resume: resumeWith ? { sitio, isIt: ({ name }) => name === resumeWith } : null,
    canUse: ({ kind }) => kind === "file",
    signal: new AbortController().signal,
    onTry: () => {},
  });
  /** Los Servidores que va dando, hasta que no queda ninguno. */
  const all = async () => {
    const names: string[] = [];
    for (let one = await search.best(); one; one = await search.best()) {
      names.push(`${one.servidor.name} ${one.resolution?.height ?? "?"}`);
    }
    return names;
  };
  return { search, all, groups, signals };
}

test("en jkanime prueba Mp4upload, compara los que suelen dar enlace, y los demás uno a uno", async () => {
  const reciente = setUp("episodio-reciente.html");
  expect(await reciente.search.best()).toBeNull();
  expect(reciente.groups).toEqual([
    "Mp4upload",
    "VOE, Streamwish, Desu, Magi",
    "Mega",
    "Filemoon",
    "Mixdrop",
    "Streamtape",
    "Doodstream",
    "SaveFiles",
  ]);

  // Con otros dominios y con nombres repetidos, que conservan su orden.
  const antiguo = setUp("episodio-antiguo.html");
  await antiguo.search.best();
  expect(antiguo.groups[1]).toBe("VOE, Streamwish, Tengu, Desu, Magi, Desu, Magi, Desuka");
});

test("en AnimeAV1 prueba MP4Upload, después Voe y después los demás, en el orden de la página", async () => {
  const { all, groups } = setUp(
    "episodio-dos-idiomas.html",
    { Voe: 720, StreamTape: 1080 },
    { sitio: "animeav1" },
  );
  // Que Voe dé menos de 1080p no es motivo para probar los que casi nunca dan un enlace.
  expect(await all()).toEqual(["Voe 720", "StreamTape 1080"]);
  expect(groups).toEqual(["MP4Upload", "Voe", "UPNShare", "YourUpload", "VidHide", "StreamTape"]);
});

test.each([
  ["animeav1", "episodio-dos-idiomas.html", "MP4Upload"],
  ["jkanime", "episodio-reciente.html", "Mp4upload"],
] as const)("con 1080p en el primero de %s no se prueba ningún otro", async (sitio, page, name) => {
  const heights = { Voe: 2160, VOE: 2160, [name]: 1080 };
  const { search, groups } = setUp(page, heights, { sitio });
  expect(await search.best()).toMatchObject({ servidor: { name }, resolution: { height: 1080 } });
  expect(groups).toEqual([name]);
});

test("con menos de 1080p en MP4Upload, AnimeAV1 no tiene otro con el que valga la pena compararlo", async () => {
  const { search, groups } = setUp(
    "episodio-dos-idiomas.html",
    { MP4Upload: 720, Voe: 1080 },
    { sitio: "animeav1" },
  );
  expect(await search.best()).toMatchObject({ servidor: { name: "MP4Upload" } });
  expect(groups).toEqual(["MP4Upload"]);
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
  expect(groups).toHaveLength(2);
  expect(signals.map(({ aborted }) => aborted)).toEqual([true, true]);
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
  const { search, groups } = setUp("episodio-reciente.html", heights, {
    resumeWith: "Streamwish",
  });
  expect(await search.best()).toMatchObject({ servidor: { name: "Streamwish" } });
  expect(groups).toEqual(["Streamwish"]);
  expect(await search.best()).toMatchObject({ servidor: { name: "Mp4upload" } });
  expect(await search.best()).toMatchObject({ servidor: { name: "VOE" } });
  // Antes de quedarse con 480p se prueban también los que casi nunca dan un enlace.
  expect(groups).toEqual([
    ...["Streamwish", "Mp4upload", "VOE, Desu, Magi"],
    ...["Mega", "Filemoon", "Mixdrop", "Streamtape", "Doodstream", "SaveFiles"],
  ]);
});

test("si se pierde la ventana de uno, detiene a los demás", async () => {
  const signals: AbortSignal[] = [];
  const servidores = readServidores({ status: 200, html: fixture("episodio-reciente.html") });
  const search = searchEnlaces({
    activos: sitiosActivos,
    open: openOnly("jkanime", servidores as Servidor[]),
    resolve: (group, signal) => {
      signals.push(signal);
      return group.map(({ name }) => {
        if (name === "Mp4upload") return Promise.resolve(null);
        return name === "VOE" ? Promise.reject(new Error("Se cerró")) : new Promise(() => {});
      });
    },
    measure: async () => null,
    ...alone,
    canUse: () => true,
    signal: new AbortController().signal,
    onTry: () => {},
  });
  await expect(search.best()).rejects.toThrow("Se cerró");
  expect(signals.at(-1)?.aborted).toBe(true);
});

test("cuando uno detiene la comparación, los que terminan después ya no cuentan", async () => {
  const measured = Promise.withResolvers<Medidas | null>();
  let tries = 0;
  const [servidor] = readServidores({ status: 200, html: fixture("episodio-reciente.html") });
  if (!servidor) throw new Error("La página no trae ningún Servidor");
  const search = searchEnlaces({
    activos: sitiosActivos,
    open: openOnly("jkanime", [servidor, { ...servidor }, { ...servidor }]),
    resolve: () => [
      Promise.resolve(enlaceOf("medido")),
      Promise.reject(new Error("Se cerró")),
      new Promise(() => {}),
    ],
    // ffprobe pudo terminar justo antes de que se le detenga.
    measure: () => measured.promise,
    ...alone,
    canUse: () => true,
    signal: new AbortController().signal,
    onTry: () => tries++,
  });
  await expect(search.best()).rejects.toThrow("Se cerró");
  measured.resolve(null);
  await new Promise(setImmediate);
  expect(tries).toBe(1);
});

test("si un reproductor pide la verificación, solo se espera al Usuario si ningún otro da el video", async () => {
  const asks = new VerificationNeededError("https://jkanime.net/jkplayer/um");
  const failing = { Desu: asks };
  const other = searchIn(["Mp4upload", "Desu"], { failing, measured: { Mp4upload: lower } });
  expect(await other.best()).toMatchObject({ servidor: { name: "Mp4upload" } });

  // Va antes que los que casi nunca dan un enlace.
  await expect(searchIn(["Desu", "Mega"], { failing }).best()).rejects.toMatchObject({
    esperas: [{ cause: { name: "verification", sitio: "jkanime" }, url: asks.url }],
  });
});

test("de los que casi nunca dan un enlace, el que pide la verificación no se vuelve a probar", async () => {
  const servidores = ["pide", "da"].map((id) => ({
    ...{ name: "Voe", playerUrl: `https://${id}.example/`, sizeBytes: null, tab: null },
  }));
  let tries = 0;
  const search = searchEnlaces({
    activos: sitiosActivos,
    open: openOnly("animeav1", servidores),
    resolve: (group) =>
      group.map(async ({ playerUrl }) => {
        if (playerUrl.includes("pide")) throw new VerificationNeededError(playerUrl);
        return enlaceOf("da");
      }),
    measure: async () => ({ ...full, durationSeconds: null }),
    ...alone,
    canUse: () => true,
    signal: new AbortController().signal,
    onTry: () => tries++,
  });
  expect(await search.best()).toMatchObject({ enlace: enlaceOf("da") });
  // Ese no sirvió.
  await expect(search.best()).rejects.toMatchObject({
    esperas: [{ url: "https://pide.example/" }],
  });
  expect(tries).toBe(1);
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
    longestOnPc = null,
    onResolve = () => {},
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
    /** Lo que dura el más largo de los demás Episodios de esta PC. */
    longestOnPc?: number | null;
    onResolve?(names: string[]): void;
  },
) {
  const servidores = names.map((name) => {
    const tab = name === "Desu" ? "1" : null;
    return { name, playerUrl: `https://${name}.example/`, sizeBytes, tab };
  });
  return searchEnlaces({
    activos: sitiosActivos,
    open: openOnly("jkanime", servidores),
    resolve: (group) => {
      onResolve(group.map(({ name }) => name));
      return group.map(async ({ name }) => {
        if (failing[name]) throw failing[name];
        return enlaceOf(name);
      });
    },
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
    resume: left ? { sitio: "jkanime", isIt: ({ name }) => name === left } : null,
    hasRetries: () => !isLast,
    onRetry: () => {},
    hasInternet: async () => hasInternet,
    longestOnPc: async () => longestOnPc,
  });
}
const full = { resolution: { width: 1920, height: 1080 } };
const lower = { resolution: { width: 1280, height: 720 } };
const later = new TransientEnlaceError("Ahora no");
const silent = new TransientEnlaceError("No dio ningún video", { isSilent: true });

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

test("un fallo pasajero del primero se reintenta con él, y en el último intento se pasa a los siguientes", async () => {
  const options = { failing: { Mp4upload: later }, measured: { VOE: full } };
  await expect(searchIn(["Mp4upload", "VOE"], options).best()).rejects.toBe(later);
  const last = searchIn(["Mp4upload", "VOE"], { ...options, isLast: true });
  expect(await last.best()).toMatchObject({ servidor: { name: "VOE" } });
});

test("el primero sin medir se compara con los siguientes, y no se reintenta si uno da 1080p", async () => {
  const measured = { Mp4upload: later, VOE: lower, Streamwish: full };
  const search = searchIn(["Mp4upload", "VOE", "Streamwish"], { measured });
  expect(await search.best()).toMatchObject({ servidor: { name: "Streamwish" } });
});

test("el que da un enlace que falla también se espera, salvo en el último intento", async () => {
  const names = ["Mp4upload", "VOE"];
  const waited = searchIn(names, {});
  await waited.best();
  await expect(waited.failed(later)).rejects.toBe(later);

  const last = searchIn(names, { isLast: true });
  await last.best();
  await last.failed(later);
  expect(await last.best()).toMatchObject({ servidor: { name: "VOE" } });
  await last.failed(later);
  await expect(last.best()).rejects.toBe(later);
});

test("lo que ya bajó no se tira por un fallo pasajero, salvo en el último intento", async () => {
  const names = ["Mp4upload", "VOE"];
  const failing = { VOE: later };
  await expect(searchIn(names, { left: "VOE", failing }).best()).rejects.toBe(later);
  const cut = searchIn(names, { left: "VOE" });
  expect(await cut.best()).toMatchObject({ servidor: { name: "VOE" } });
  await expect(cut.failed(later)).rejects.toBe(later);

  const next = { servidor: { name: "Mp4upload" } };
  const unresolved = searchIn(names, { left: "VOE", isLast: true, failing });
  expect(await unresolved.best()).toMatchObject(next);
  const lost = searchIn(names, { left: "VOE", isLast: true });
  await lost.best();
  await lost.failed(later);
  expect(await lost.best()).toMatchObject(next);

  // Si la culpa es de esta PC, se queda.
  const offline = searchIn(names, { left: "VOE", isLast: true, hasInternet: false });
  await offline.best();
  await expect(offline.failed(later)).rejects.toBe(later);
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

const first = ["open animeav1", "open jkanime", "resolve Mp4upload", "measure Mp4upload"];
const compared = [...first, "resolve VOE, Streamwish", "measure VOE", "measure Streamwish"];
test.each([
  { when: "abre un Sitio", steps: first.slice(0, 2) },
  { when: "saca un enlace", steps: first.slice(0, 3) },
  { when: "mide el primero", steps: first },
  { when: "compara varios", steps: compared },
  // La segunda medida de Streamwish también falla, y espera para volver a hacerla.
  {
    when: "espera para volver a medir",
    steps: [...compared, "measure Streamwish"],
    isWaiting: true,
  },
])("si se cancela mientras $when no sigue, y no deja nada abierto", async (options) => {
  const { steps, isWaiting = false } = options;
  const controller = new AbortController();
  const cancelled = new Error("Cancelada");
  const done: string[] = [];
  const signals: AbortSignal[] = [];
  /** Un paso de la búsqueda. El último se queda a medias hasta que lo detienen. */
  const step = async (name: string, signal: AbortSignal) => {
    signals.push(signal);
    if (done.push(name) !== steps.length) return;
    setImmediate(() => controller.abort(cancelled));
    if (!isWaiting) await hang(signal);
  };
  const servidores = ["Mp4upload", "VOE", "Streamwish", "Mega"].map((name) => ({
    ...{ name, playerUrl: `https://${name}.example/`, sizeBytes: null, tab: null },
  }));
  const search = searchEnlaces({
    activos: sitiosActivos,
    open: async (sitio) => {
      // Al detenerlo no falla: responde lo que tenga.
      await step(`open ${sitio}`, controller.signal).catch(() => {});
      return openOnly("jkanime", servidores)(sitio);
    },
    resolve: (group, signal) => {
      const asked = step(`resolve ${group.map(({ name }) => name).join(", ")}`, signal);
      return group.map(({ name }) => asked.then(() => enlaceOf(name)));
    },
    measure: async ({ url }, { signal }) => {
      const name = servidores.find(({ name }) => enlaceOf(name).url === url)?.name;
      await step(`measure ${name}`, signal);
      if (isWaiting && name === "Streamwish") throw later;
      return medidasOf(720);
    },
    canUse: () => true,
    signal: controller.signal,
    onTry: () => {},
    ...alone,
  });

  await expect(search.best()).rejects.toBe(cancelled);
  await new Promise(setImmediate);
  expect(done).toEqual(steps);
  expect(signals.every(({ aborted }) => aborted)).toBe(true);
});

test("con uno a 1080p, el colgado no lo retrasa más que un margen corto, y se detiene", async () => {
  vi.useFakeTimers();
  try {
    let isStopped = false;
    const search = searchIn(["VOE", "Streamwish"], {
      measure: async ({ url }, { signal }) => {
        if (url.includes("Streamwish")) return medidasOf(1080);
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
    expect(found).toMatchObject({ servidor: { name: "Streamwish" } });
    expect(isStopped).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

test("dentro del margen, a igual resolución gana el orden global aunque llegue después", async () => {
  vi.useFakeTimers();
  try {
    const after = (ms: number) =>
      searchIn(["VOE", "Streamwish"], {
        measure: async ({ url }) => {
          if (url.includes("VOE")) await new Promise((done) => setTimeout(done, ms));
          return medidasOf(1080);
        },
      }).best();
    const inTime = after(8000);
    await vi.advanceTimersByTimeAsync(8000);
    expect(await inTime).toMatchObject({ servidor: { name: "VOE" } });
    const tooLate = after(12_000);
    await vi.advanceTimersByTimeAsync(12_000);
    expect(await tooLate).toMatchObject({ servidor: { name: "Streamwish" } });
  } finally {
    vi.useRealTimers();
  }
});

test("con uno a 1080p, los que fallan no gastan un intento", async () => {
  const names = ["VOE", "Streamwish"];
  const best = { servidor: { name: "Streamwish" } };
  const unmeasured = { measured: { VOE: later, Streamwish: full } };
  expect(await searchIn(names, unmeasured).best()).toMatchObject(best);
  const unresolved = { failing: { VOE: later }, measured: { Streamwish: full } };
  expect(await searchIn(names, unresolved).best()).toMatchObject(best);
});

test("si el de 1080p no sirve, se vuelve a los que se dejaron antes de bajar uno de menos", async () => {
  let isReady = false;
  const search = searchIn(["VOE", "Streamwish", "Desu"], {
    measure: async ({ url }) => {
      if (url.includes("VOE")) return medidasOf(1080);
      if (url.includes("Streamwish")) return medidasOf(720);
      if (!isReady) throw later;
      return medidasOf(1080);
    },
  });
  expect(await search.best()).toMatchObject({ servidor: { name: "VOE" } });
  isReady = true;
  expect(await search.best()).toMatchObject({ servidor: { name: "Desu" } });
  expect(await search.best()).toMatchObject({ servidor: { name: "Streamwish" } });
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

describe("un video de pocos minutos, sin saber cuánto pesa el Episodio", () => {
  const short = { ...full, durationSeconds: 75 };
  const whole = { ...lower, durationSeconds: 1400 };

  /** Los que va dando, y los que se probaron hasta el primero. */
  async function giveAll(...[names, options]: Parameters<typeof searchIn>) {
    const tried: string[] = [];
    const search = searchIn(names, { ...options, onResolve: (more) => tried.push(...more) });
    const given: string[] = [];
    let triedForFirst = 0;
    for (let one = await search.best(); one; one = await search.best()) {
      if (given.push(one.servidor.name) === 1) triedForFirst = tried.length;
    }
    return { given, tried: tried.slice(0, triedForFirst || undefined) };
  }

  test("puede ser un aviso de que se eliminó: va detrás de todos los demás", async () => {
    const measured = { Mp4upload: short, VOE: whole, Mega: whole };
    expect(await giveAll(["Mp4upload", "VOE", "Mega"], { measured })).toEqual({
      given: ["VOE", "Mega", "Mp4upload"],
      tried: ["Mp4upload", "VOE"],
    });
  });

  test("si nadie da otro, es el Episodio", async () => {
    const measured = { Mp4upload: short };
    const failing = { Mega: silent };
    expect(await giveAll(["Mp4upload"], { measured })).toMatchObject({ given: ["Mp4upload"] });
    expect(await giveAll(["Mp4upload", "Mega"], { measured, failing })).toEqual({
      given: ["Mp4upload"],
      tried: ["Mp4upload", "Mega"],
    });
  });

  test("lo aclara lo que duran los demás Episodios que ya están en esta PC", async () => {
    const measured = { Mp4upload: short, VOE: whole };
    const names = ["Mp4upload", "VOE"];
    const inShortAnime = await giveAll(names, { measured, longestOnPc: 180 });
    expect(inShortAnime).toMatchObject({ given: ["Mp4upload", "VOE"], tried: ["Mp4upload"] });
    expect(await giveAll(["Mp4upload"], { measured, longestOnPc: 1400 })).toMatchObject({
      given: [],
    });
  });

  test("no espera al Usuario, como todo lo que ya se encontró", async () => {
    const measured = { Mp4upload: short };
    const failing = { Desu: new VerificationNeededError("https://jkanime.net/jkplayer/um") };
    const search = searchIn(["Mp4upload", "Desu"], { measured, failing });
    expect(await search.best()).toMatchObject({ servidor: { name: "Mp4upload" } });
    await expect(search.best()).rejects.toMatchObject({ name: "ApartadoError" });
  });
});
