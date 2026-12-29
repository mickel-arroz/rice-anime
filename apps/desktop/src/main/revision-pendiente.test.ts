import { expect, test } from "vitest";
import { upTo } from "./sitios/animeav1/testing.ts";
import { verificationPage } from "./sitios/jkanime/testing.ts";
import {
  advance,
  home,
  hour,
  minute,
  open,
  prepareRevision,
  progressOf,
  second,
} from "./testing-revision.ts";

prepareRevision();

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

test.each(["offline", 500] as const)(
  "si la API falla un momento al subir lo que faltó (%s), lo repite sola, aunque la sesión no lo note",
  async (fail) => {
    const { api, jkanime } = await openWithMissed();
    api.fail = fail;
    jkanime.solve();
    await advance(second);
    expect(api.lateUploads).toEqual([]);

    api.fail = null;
    await advance(2 * minute);

    expect(api.lateUploads.map(([slug]) => slug)).toEqual(["toriko", "naruto"]);
    expect(api.ends).toEqual(["completed"]);
  },
);

test("si la API no deja subirlo, lo repite cada vez más tarde, y al salir bien empieza de nuevo", async () => {
  const { api, jkanime } = await openWithMissed();
  const asked = jkanime.visits.length;
  api.hold = async (name) => {
    api.fail = name.startsWith("PUT") ? 500 : null;
  };
  /** Los minutos entre una lectura y la siguiente, desde esa visita. */
  const waits = (from: number) => {
    const times = jkanime.visits.slice(from).map(([time]) => time);
    return times.slice(1).map((time, i) => (time - (times[i] ?? 0)) / 60);
  };
  jkanime.solve();
  await advance(50 * minute);
  expect(waits(asked)).toEqual([1, 2, 4, 8, 15, 15]);

  api.hold = async () => {};
  api.fail = null;
  await advance(15 * minute);
  expect(api.lateUploads.map(([slug]) => slug)).toEqual(["toriko", "naruto"]);

  // Con la siguiente Revisión vuelve a pasar lo mismo.
  jkanime.respond = () => verificationPage;
  await advance(3 * hour);
  expect(api.ends).toEqual(["completed", "completed"]);
  api.hold = async (name) => {
    api.fail = name.startsWith("PUT") ? 500 : null;
  };
  const again = jkanime.visits.length;
  jkanime.solve();
  await advance(8 * minute);
  expect(waits(again)).toEqual([1, 2, 4]);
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
