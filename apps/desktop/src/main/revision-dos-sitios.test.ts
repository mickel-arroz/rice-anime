import { expect, test } from "vitest";
import { noDisponible } from "../shared/sitios.ts";
import { fixture, upTo } from "./sitios/animeav1/testing.ts";
import { verificationPage } from "./sitios/jkanime/testing.ts";
import {
  advance,
  home,
  horario,
  hour,
  minute,
  open,
  prepareRevision,
  progressOf,
  setUp,
  start,
} from "./testing-revision.ts";

prepareRevision();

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
    expect(api.names()).not.toContain("PUT /revision/inicio");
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
    const { api, site, sitios, visited, states, saved, onCompleted } = await open(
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

    // Es libre: aunque la pida, al Usuario no se le ofrece pasarla.
    expect(sitios.getToVerify()).toBeNull();
    expect([site.notifications, site.windows]).toEqual([0, []]);

    // Al volver se leen sus Fichas, sin esperar a la siguiente Revisión y sin el candado.
    const [shown, asked] = [visited.length, api.requests.length];
    site.respond = site.normal;
    await advance(16 * minute);
    expect(visited.slice(shown)).toEqual([
      // Primero se prueba si volvió.
      `AnimeAV1: ${home}`,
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
