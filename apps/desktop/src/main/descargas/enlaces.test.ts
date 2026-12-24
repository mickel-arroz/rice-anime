import { expect, test } from "vitest";
import { readServidores } from "../jkanime/reader.ts";
import { fixture } from "../jkanime/testing.ts";
import { type EnlaceDirecto, searchEnlaces, VerificationNeededError } from "./enlaces.ts";
import type { Medidas } from "./ffmpeg.ts";
import { TransientEnlaceError } from "./transporte.ts";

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
    canSettle: async () => true,
    canUse: ({ kind }) => kind === "file",
    signal: new AbortController().signal,
    onTry: (position, total) => positions.push(`${position} de ${total}`),
    resumeWith: servidores.find(({ name }) => name === resumeWith),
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
    canSettle: async () => true,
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
    canSettle: async () => true,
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
    canSettle = false,
  }: {
    failing?: Record<string, Error>;
    measured?: Record<string, Partial<Medidas> | Error>;
    sizeBytes?: number | null;
    canSettle?: boolean;
  },
) {
  const asked: string[][] = [];
  const search = searchEnlaces(
    names.map((name) => ({ name, playerUrl: `https://${name}.example/`, sizeBytes, tab: null })),
    {
      resolve: (group) =>
        group.map(async ({ name }) => {
          if (failing[name]) throw failing[name];
          return enlaceOf(name);
        }),
      measure: async ({ url }) => {
        const found = Object.entries(measured).find(([name]) => enlaceOf(name).url === url)?.[1];
        if (found instanceof Error) throw found;
        return { resolution: null, durationSeconds: null, ...found };
      },
      canUse: () => true,
      signal: new AbortController().signal,
      onTry: () => {},
      canSettle: async (errors) => {
        asked.push(errors.map(({ message }) => message));
        return canSettle;
      },
    },
  );
  return { search, asked };
}
const full = { resolution: { width: 1920, height: 1080 } };
const later = new TransientEnlaceError("Ahora no");

test("no se conforma sin saber qué daba uno que falló quizá solo por ahora", async () => {
  const names = ["Mp4upload", "VOE", "Streamwish"];
  const unresolved = searchIn(names, { failing: { VOE: later }, measured: { Mp4upload: full } });
  await expect(unresolved.search.best()).rejects.toBe(later);
  const unmeasured = searchIn(names, { measured: { Mp4upload: full, VOE: later } });
  await expect(unmeasured.search.best()).rejects.toBe(later);
  expect(unmeasured.asked).toEqual([["Ahora no"]]);

  const settled = searchIn(names, {
    measured: { VOE: full, Mp4upload: later },
    canSettle: true,
  });
  expect(await settled.search.best()).toMatchObject({ servidor: { name: "VOE" } });
});

test("si solo queda uno, no hace falta medirlo", async () => {
  const { search, asked } = searchIn(["Mp4upload"], { measured: { Mp4upload: later } });
  expect(await search.best()).toMatchObject({ resolution: null });
  expect(asked).toEqual([]);
});

test("los que casi nunca dan un enlace no se esperan, pero explican por qué no hubo ninguno", async () => {
  const failing = { Mega: later };
  const some = searchIn(["Mega", "Mixdrop"], { failing });
  expect(await some.search.best()).toMatchObject({ servidor: { name: "Mixdrop" } });
  const none = searchIn(["Mega"], { failing });
  await expect(none.search.best()).rejects.toBe(later);
});

test("lo que dura como un anuncio no es el Episodio, si jkanime no dice cuánto pesa", async () => {
  const measured = { Mp4upload: { ...full, durationSeconds: 30 }, VOE: { durationSeconds: 1400 } };
  const names = ["Mp4upload", "VOE"];
  expect(await searchIn(names, { measured }).search.best()).toMatchObject({
    servidor: { name: "VOE" },
  });
  // Si lo dice, se compara con lo que pesa.
  expect(await searchIn(names, { measured, sizeBytes: 1000 }).search.best()).toMatchObject({
    servidor: { name: "Mp4upload" },
  });
});
