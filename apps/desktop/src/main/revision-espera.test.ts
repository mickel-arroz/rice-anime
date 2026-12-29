import { expect, test } from "vitest";
import { verificationPage } from "./sitios/jkanime/testing.ts";
import {
  advance,
  home,
  horario,
  hour,
  minute,
  open,
  prepareRevision,
  second,
  type World,
} from "./testing-revision.ts";

prepareRevision();

const down = { status: 503, html: "" };

/** AnimeAV1 contesta su próxima página, y justo entonces falla todo lo demás. */
function answersOnce({ site }: World, onAnswer = () => {}) {
  site.respond = (name) => {
    site.respond = () => down;
    onAnswer();
    return site.normal(name);
  };
}

/** Se completó una Revisión con AnimeAV1 caído: falta la lista, y lo que solo se sigue ahí. */
async function openWithoutAnimeav1(options: Parameters<typeof open>[0]) {
  const world = await open(options, ({ site }) => {
    site.respond = () => down;
  });
  await advance(minute);
  expect(world.api.ends).toEqual(["completed"]);
  return world;
}

/** Los segundos entre una visita al inicio y la siguiente, desde la primera de ellas. */
const gaps = (visits: [number, string][]) => {
  const times = visits.filter(([, name]) => name === home).map(([time]) => time);
  return times.slice(1).map((time, i) => time - (times[i] ?? 0));
};

test.each([
  ["solo falta la lista", { slugs: [], respaldo: ["naruto"] }, []],
  ["faltan también sus Fichas", { slugs: ["bleach", "karin"] }, ["bleach", "karin"]],
])(
  "si AnimeAV1 vuelve y justo entonces se va internet, no insiste hasta que vuelva: %s",
  async (_case, options, late) => {
    const world = await openWithoutAnimeav1(options);
    const { api, site, internet, revision, visited } = world;
    const [visits, requests] = [visited.length, api.requests.length];
    // Sin esto, un bucle no dejaría avanzar el reloj.
    site.delay = second;
    answersOnce(world, () => {
      internet.isUp = false;
    });
    await advance(hour);

    // Solo la que contestó.
    expect(visited.slice(visits)).toEqual([`AnimeAV1: ${home}`]);
    expect(api.requests).toHaveLength(requests);
    expect(revision.isRunning()).toBe(false);
    expect(api.lock).toBeNull();

    internet.isUp = true;
    site.respond = site.normal;
    await advance(minute);
    expect(api.lateUltimos).toHaveLength(1);
    expect(api.lateUploads.map(([slug]) => slug)).toEqual(late);
  },
);

test("si se va a mitad, al volver sigue con los que faltan", async () => {
  const world = await openWithoutAnimeav1({ slugs: ["bleach", "karin"] });
  const { api, site, internet } = world;
  site.respond = (name) => {
    if (name !== "karin") return site.normal(name);
    internet.isUp = false;
    return down;
  };
  await advance(hour);
  expect(site.slugs().slice(1)).toEqual([home, home, horario, "bleach", "karin"]);

  internet.isUp = true;
  site.respond = site.normal;
  await advance(minute);
  expect(site.slugs().slice(6)).toEqual([horario, "karin"]);
  expect(api.lateUploads.map(([slug]) => slug)).toEqual(["bleach", "karin"]);
});

test("si falla AnimeAV1 al leer lo que faltó espera cada vez más, y al salir bien empieza de nuevo", async () => {
  const world = await openWithoutAnimeav1({ slugs: [], respaldo: ["naruto"] });
  const { api, site } = world;
  answersOnce(world);
  await advance(14.5 * minute);
  expect(site.visits).toHaveLength(3);

  await advance(65 * minute);
  // La que contestó, la que falló, y una por plazo.
  expect(gaps(site.visits).slice(1)).toEqual([0, 1, 2, 4, 8, 15, 15, 15].map((n) => n * 60));

  // Contesta otra vez y vuelve a fallar: el plazo sigue siendo el más largo.
  const flapped = site.visits.length;
  answersOnce(world);
  await advance(30 * minute);
  expect(gaps(site.visits.slice(flapped)).slice(0, 2)).toEqual([0, 15 * 60]);

  site.respond = site.normal;
  await advance(16 * minute);
  expect(api.lateUltimos).toHaveLength(1);

  // En la siguiente Revisión vuelve a pasar lo mismo.
  site.respond = () => down;
  await advance(2 * hour);
  expect(api.ends).toEqual(["completed", "completed"]);
  const again = site.visits.length;
  answersOnce(world);
  await advance(20 * minute);
  expect(gaps(site.visits.slice(again)).slice(0, 4)).toEqual([0, 60, 120, 240]);
});

test("lo de jkanime también se repite, sin esperar a la siguiente Revisión", async () => {
  const world = await open({ slugs: [], respaldo: ["karin", "naruto"] }, ({ jkanime }) => {
    jkanime.respond = () => verificationPage;
  });
  const { api, jkanime } = world;
  await advance(minute);
  jkanime.solve();
  jkanime.respond = () => down;
  await advance(5 * minute);
  // Cada vez, la Ficha y el inicio, que dice si falla todo él.
  expect(jkanime.slugs()).toEqual(["karin", ...Array(3).fill(["karin", home]).flat()]);
  expect(api.lateUploads).toEqual([]);

  jkanime.respond = jkanime.normal;
  await advance(5 * minute);
  expect(api.lateUploads.map(([slug]) => slug)).toEqual(["karin", "naruto"]);
  expect(api.ends).toEqual(["completed"]);
});

/** AnimeAV1 volvió a fallar tantas veces que ahora espera 15 minutos. */
async function openWaiting() {
  const world = await openWithoutAnimeav1({ slugs: ["bleach"] });
  answersOnce(world);
  await advance(35 * minute);
  expect(world.revision.isRunning()).toBe(false);
  expect(world.api.lock).toBeNull();
  return world;
}

test("“Revisar ahora” no espera ese plazo", async () => {
  const { api, revision } = await openWaiting();
  expect(await revision.reviseNow()).toBe(true);
  expect(revision.getState()?.running).toMatchObject({ by: "here" });
  await advance(minute);
  expect(api.ends).toEqual(["completed", "completed"]);
});

test("si otra lectura dice que el Sitio volvió, no se espera al plazo", async () => {
  const { api, jkanime, sitios } = await open({ slugs: [], respaldo: ["karin"] }, ({ jkanime }) => {
    jkanime.respond = () => verificationPage;
  });
  await advance(minute);
  jkanime.solve();
  jkanime.respond = () => down;
  // Falló a los 0, 1, 3 y 7 minutos: la siguiente sería a los 15.
  await advance(8 * minute);
  expect(jkanime.visits).toHaveLength(9);

  jkanime.respond = jkanime.normal;
  const { signal } = new AbortController();
  await sitios.readInicio("jkanime", { signal });
  await advance(second);
  expect(api.lateUploads.map(([slug]) => slug)).toEqual(["karin"]);
});

test("si se va internet mientras espera al Sitio, al volver lo prueba enseguida", async () => {
  const { api, site, internet } = await openWaiting();
  internet.isUp = false;
  await advance(20 * minute);
  internet.isUp = true;
  site.respond = site.normal;
  await advance(minute);
  expect(api.lateUploads.map(([slug]) => slug)).toEqual(["bleach"]);
});

test.each([
  ["cerrar la app", (world: World) => world.revision.stop()],
  ["cerrar la sesión", (world: World) => world.revision.dispose()],
])("%s corta la espera", async (_case, close) => {
  const world = await openWithoutAnimeav1({ slugs: ["bleach"] });
  const { api, site, internet } = world;
  answersOnce(world, () => {
    internet.isUp = false;
  });
  await advance(16 * minute);
  await close(world);
  internet.isUp = true;
  site.respond = site.normal;
  await advance(hour);
  expect(api.lateUploads).toEqual([]);
});
