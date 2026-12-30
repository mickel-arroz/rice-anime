import { jkanime } from "@rice-anime/shared";
import { expect, test } from "vitest";
import { enJkanime } from "../../testing.ts";
import type { OpenPage, Page } from "../adapter.ts";
import { createSitioBrowser } from "../browser.ts";
import { createSitioReader, type SitioReader } from "../sitio-reader.ts";
import { createJkanimeAdapter } from "./adapter.ts";
import { episodioPageJson, episodiosUpTo, fixture, verificationPage } from "./testing.ts";

const signal = new AbortController().signal;

/** Un jkanime falso con un solo Anime, que responde a lo que pide su página. */
function setUp({ html = fixture("anime-largo.html"), episodios = episodiosUpTo(1180) } = {}) {
  const world = {
    page: { status: 200, html } as Page,
    episodios,
    /** Cambia la respuesta de una página de Episodios. */
    answer: (page: number): Page => ({
      status: 200,
      html: episodioPageJson(world.episodios, page),
    }),
    /** Lo que se le pidió a jkanime, en orden, con las pausas. */
    requests: [] as string[],
    solve: () => {},
  };
  const post: OpenPage["post"] = async (path, fields) => {
    world.requests.push(`${path} ${fields._token}`);
    return world.answer(Number(path.split("/").at(-1)));
  };
  const adapter = createJkanimeAdapter({
    pause: async () => void world.requests.push("pausa"),
  });
  const browser = createSitioBrowser({
    sitio: jkanime,
    isVerificationPage: adapter.isVerificationPage,
    withPage: (url, _signal, use) => {
      world.requests.push(url);
      return use({ ...world.page, post });
    },
    openVerificationWindow: ({ onPage, onClosed }) => {
      world.solve = () => onPage({ status: 200, html: "" });
      return { focus: () => {}, close: onClosed };
    },
    isAppFocused: () => true,
    notifyVerification: () => {},
    onStateChange: () => {},
  });
  const reader = createSitioReader({ adapter, browser, siteUrl: "https://jkanime.net/" });
  /** Las páginas de Episodios que se pidieron. */
  const pages = () =>
    world.requests.flatMap((request) => {
      const page = /^\/ajax\/episodes\/\d+\/(\d+) /.exec(request)?.[1];
      return page ? [Number(page)] : [];
    });
  return { world, reader, pages };
}

const numbers = (reading: Awaited<ReturnType<SitioReader["readAnime"]>>) =>
  reading.status === "read" ? reading.value?.ficha.episodios.map(({ number }) => number) : reading;

test("lee un Anime con todos sus Episodios", async () => {
  const { world, reader } = setUp({ html: fixture("anime-corto.html") });
  world.answer = () => ({ status: 200, html: fixture("episodios-con-especial.derivada.json") });
  const slug = "kikansha-no-mahou-wa-tokubetsu-desu-2nd-season";

  const reading = await reader.readAnime(enJkanime(slug), { known: null, signal });

  expect(reading).toMatchObject({
    status: "read",
    value: {
      ficha: {
        title: "Kikansha no Mahou wa Tokubetsu desu 2nd Season",
        description: "Segunda temporada de Kikansha no Mahou wa Tokubetsu desu",
      },
    },
  });
  expect(numbers(reading)).toEqual([1, 2, 3, 4, 5, 6, 6.5, 8, 9, 10, 11, 12]);
  expect(world.requests).toEqual([
    `https://jkanime.net/${slug}/`,
    "/ajax/episodes/4956/1 token-de-prueba",
  ]);
});

test("una lista repartida en páginas sale completa, pidiéndolas una tras otra y con pausas", async () => {
  const { world, reader, pages } = setUp({ episodios: episodiosUpTo(40) });
  const progress: unknown[] = [];

  const reading = await reader.readAnime(enJkanime("one-piece"), {
    known: null,
    signal,
    onProgress: ({ title, read, total }) => progress.push([title, read, total]),
  });

  expect(numbers(reading)).toEqual(episodiosUpTo(40).map(({ number }) => number));
  expect(pages()).toEqual([1, 2, 3]);
  expect(world.requests.slice(1).map((request) => request.split(" ")[0])).toEqual([
    "/ajax/episodes/201/1",
    "pausa",
    "/ajax/episodes/201/2",
    "pausa",
    "/ajax/episodes/201/3",
  ]);
  expect(progress).toEqual([
    ["One Piece", 0, null],
    ["One Piece", 16, 40],
    ["One Piece", 32, 40],
    ["One Piece", 40, 40],
  ]);
});

test("un Anime sin Episodios se lee con la lista vacía", async () => {
  const { reader } = setUp({ episodios: [] });

  expect(numbers(await reader.readAnime(enJkanime("one-piece"), { known: null, signal }))).toEqual(
    [],
  );
});

test.each([
  ["no hay nada nuevo", 1180, 1180, [74], []],
  ["hay nuevos en la última página conocida", 1178, 1180, [74], [1179, 1180]],
  ["la última página conocida estaba llena", 1168, 1170, [73, 74], [1169, 1170]],
  ["faltan varias páginas", 30, 50, [2, 3, 4], Array.from({ length: 20 }, (_, i) => 31 + i)],
])("con lo guardado pide solo lo que falta: %s", async (_case, count, total, asked, found) => {
  const { reader, pages } = setUp({ episodios: episodiosUpTo(total) });

  const reading = await reader.readAnime(enJkanime("one-piece"), {
    known: { count, last: count },
    signal,
  });

  expect(numbers(reading)).toEqual(found);
  expect(pages()).toEqual(asked);
});

test.each([
  ["jkanime tiene menos que lo guardado", episodiosUpTo(18), { count: 20, last: 20 }],
  [
    "apareció un especial antes del último",
    [...episodiosUpTo(20), { id: 9000, number: 6.5 }].sort((a, b) => a.number - b.number),
    { count: 20, last: 20 },
  ],
  ["lo guardado llega a otro número", episodiosUpTo(20), { count: 18, last: 19 }],
  [
    "los nuevos no van en orden",
    [...episodiosUpTo(18), { id: 9000, number: 20 }, { id: 9001, number: 19 }],
    { count: 18, last: 18 },
  ],
])("si %s, lee la lista completa", async (_case, episodios, known) => {
  const { reader, pages } = setUp({ episodios });

  const reading = await reader.readAnime(enJkanime("one-piece"), { known, signal });

  expect(numbers(reading)).toEqual(episodios.map(({ number }) => number).sort((a, b) => a - b));
  expect(pages()).toEqual([2, 1, 2]);
});

test("dice hasta dónde llega la lista de jkanime, se haya leído entera o solo el final", async () => {
  const { world, reader } = setUp({ episodios: [...episodiosUpTo(12), { id: 9000, number: 6.5 }] });
  const listed = async (known: { count: number; last: number } | null) => {
    const reading = await reader.readAnime(enJkanime("one-piece"), { known, signal });
    return reading.status === "read" && reading.value?.ficha.listed;
  };

  // El último de la lista, que no siempre es el número más alto.
  expect(await listed(null)).toEqual({ count: 13, last: 6.5 });
  expect(await listed({ count: 13, last: 6.5 })).toEqual({ count: 13, last: 6.5 });
  world.episodios = episodiosUpTo(20);
  expect(await listed({ count: 12, last: 12 })).toEqual({ count: 20, last: 20 });
  world.episodios = [];
  expect(await listed(null)).toEqual({ count: 0, last: null });
});

test("si jkanime quitó un Episodio, lee la lista completa esa vez y las siguientes solo el final", async () => {
  const { world, reader, pages } = setUp({ episodios: episodiosUpTo(1180) });
  world.episodios = world.episodios.filter(({ number }) => number !== 700);

  const first = await reader.readAnime(enJkanime("one-piece"), {
    known: { count: 1180, last: 1180 },
    signal,
  });
  expect(pages()).toHaveLength(75);
  const known = (first.status === "read" && first.value?.ficha.listed) || null;
  world.requests.length = 0;
  const second = await reader.readAnime(enJkanime("one-piece"), { known, signal });

  expect(numbers(second)).toEqual([]);
  expect(pages()).toEqual([74]);
});

test("si sale un Episodio a mitad de la lectura, empieza de nuevo y no se lo salta", async () => {
  const { world, reader, pages } = setUp({ episodios: episodiosUpTo(32) });
  const { answer } = world;
  world.answer = (page) => {
    if (pages().length === 2) world.episodios = episodiosUpTo(33);
    return answer(page);
  };

  const reading = await reader.readAnime(enJkanime("one-piece"), { known: null, signal });

  expect(numbers(reading)).toHaveLength(33);
  expect(pages()).toEqual([1, 2, 1, 2, 3]);
});

test.each<[string, (page: number) => string]>([
  ["repite siempre la misma página", () => episodioPageJson(episodiosUpTo(40), 1)],
  [
    "repite los mismos Episodios en otra página",
    (page) =>
      JSON.stringify({
        ...JSON.parse(episodioPageJson(episodiosUpTo(32), 1)),
        current_page: page,
      }),
  ],
  [
    "entrega páginas incompletas",
    (page) => episodioPageJson(episodiosUpTo(40), page).replace(/\{"id":5000,"number":1\},/, ""),
  ],
  ["responde otra cosa", () => "<h1>Rediseño</h1>"],
])(
  "nunca da por buena una lista a medias: si jkanime %s, cambió su página",
  async (_case, json) => {
    const { world, reader } = setUp();
    world.answer = (page) => ({ status: 200, html: json(page) });

    expect(await reader.readAnime(enJkanime("one-piece"), { known: null, signal })).toEqual({
      status: "changed",
    });
  },
);

test("si jkanime deja de responder a mitad de la lista, no entrega lo leído", async () => {
  const { world, reader } = setUp();
  const { answer } = world;
  world.answer = (page) => (page === 3 ? { status: 503, html: "" } : answer(page));

  expect(await reader.readAnime(enJkanime("one-piece"), { known: null, signal })).toEqual({
    status: "unresponsive",
  });
});

test("si pide la verificación a mitad de la lista, al pasarla la lee completa", async () => {
  const { world, reader } = setUp({ episodios: episodiosUpTo(40) });
  const { answer } = world;
  world.answer = (page) => (page === 2 ? verificationPage : answer(page));

  const pending = reader.readAnime(enJkanime("one-piece"), { known: null, signal });
  await new Promise((resolve) => setImmediate(resolve));
  world.answer = answer;
  world.solve();

  expect(numbers(await pending)).toHaveLength(40);
});

test("un Anime que jkanime no tiene se lee como `null`", async () => {
  const { world, reader } = setUp();
  world.page = { status: 404, html: fixture("no-encontrada.html") };

  expect(await reader.readAnime(enJkanime("no-existe"), { known: null, signal })).toEqual({
    status: "read",
    value: null,
  });
});
