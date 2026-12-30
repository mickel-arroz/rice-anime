import { animeav1, jkanime } from "@rice-anime/shared";
import { expect, test } from "vitest";
import { verificationPage } from "./sitios/jkanime/testing.ts";
import {
  advance,
  home,
  hour,
  minute,
  open,
  prepareRevision,
  second,
  setUp,
  start,
} from "./testing-revision.ts";

prepareRevision();

/** jkanime va el primero: es quien lleva la Revisión. AnimeAV1 es libre, y si la pide cuenta como caído. */
const conJkanime: Parameters<typeof setUp>[0] = {
  activos: [jkanime, animeav1],
  fichas: {
    ...{ bleach: ["jkanime", "animeav1"], karin: ["jkanime", "animeav1"] },
    toriko: ["jkanime", "animeav1"],
  },
};

test("si la piden los dos notifica y espera solo la de jkanime, y al resolverla sigue sola", async () => {
  const { api, jkanime, site, revision } = await open(conJkanime, ({ bothRespond }) => {
    bothRespond(verificationPage);
  });
  await advance(9 * minute);
  expect(jkanime.notifications).toBe(1);
  // El Usuario tiene que pasar una sola.
  expect(site.notifications).toBe(0);
  const { length } = jkanime.visits;
  expect(revision.getState()?.running).toEqual({
    by: "here",
    sitio: "jkanime",
    read: 0,
    total: 3,
  });

  jkanime.solve();
  await advance(minute);

  expect(jkanime.slugs().slice(length)).toEqual([home, "bleach", "karin", "toriko"]);
  expect(api.ends).toEqual(["completed"]);
});

test("si nadie la resuelve, cancela antes de que expire el candado y sin mover la fecha", async () => {
  const { api, revision } = await open(conJkanime, ({ api, bothRespond }) => {
    api.last = start - 5 * hour;
    bothRespond(verificationPage);
  });

  await advance(11 * minute);

  expect(api.ends).toEqual(["cancelled"]);
  expect(api.last).toBe(start - 5 * hour);
  expect(revision.getState()).toMatchObject({ running: null });
});

test("notifica aunque la verificación ya estuviera pendiente de una búsqueda, y una sola vez", async () => {
  const { jkanime, jkanimeBrowser, revision, bothRespond } = setUp(conJkanime);
  bothRespond(verificationPage);
  jkanime.focused = true;
  // El Usuario busca, cierra la ventana de la verificación sin pasarla, y minimiza.
  jkanimeBrowser.read("https://jkanime.net/buscar/karin/", ({ html }) => html, {
    signal: new AbortController().signal,
  });
  await advance(0);
  jkanime.windows[0]?.onClosed();
  jkanime.focused = false;
  expect(jkanime.notifications).toBe(0);

  revision.sessionChecked({ offline: false });
  await advance(9 * minute);
  expect(jkanime.notifications).toBe(1);

  // Después de cancelar solo prueba, sin insistir.
  await advance(40 * minute);
  expect(jkanime.notifications).toBe(1);
});

test("con la app a la vista no notifica una verificación que ya estaba pendiente", async () => {
  const { jkanime, jkanimeBrowser, revision, bothRespond } = setUp(conJkanime);
  bothRespond(verificationPage);
  jkanime.focused = true;
  jkanimeBrowser.read("https://jkanime.net/buscar/karin/", ({ html }) => html, {
    signal: new AbortController().signal,
  });
  await advance(0);

  revision.sessionChecked({ offline: false });
  await advance(minute);

  expect(jkanime.notifications).toBe(0);
  expect(jkanime.windows).toHaveLength(1);
});

test("si se resuelve con la Revisión ya cancelada, la reintenta en ese momento", async () => {
  const { api, jkanime } = await open(conJkanime, ({ bothRespond }) => {
    bothRespond(verificationPage);
  });
  await advance(12 * minute);
  expect(api.ends).toEqual(["cancelled"]);

  jkanime.solve();
  await advance(30 * second);

  expect(api.ends).toEqual(["cancelled", "completed"]);
});

test("también si se resuelve justo mientras se está cancelando", async () => {
  const { api, jkanime } = await open(conJkanime, ({ bothRespond }) => {
    bothRespond(verificationPage);
  });
  const { promise, resolve } = Promise.withResolvers<void>();
  api.hold = (name) => (name === "POST /revision/end" ? promise : Promise.resolve());
  await advance(10 * minute + 10 * second);
  jkanime.solve();
  await advance(0);
  resolve();
  await advance(30 * second);

  expect(api.ends).toEqual(["cancelled", "completed"]);
});

test.each([
  [503, "la API falla"],
  [409, "el candado ya expiró"],
])("también si al cancelar la API respondió %i porque %s", async (status) => {
  const { api, jkanime, revision } = await open(conJkanime, ({ bothRespond }) => {
    bothRespond(verificationPage);
  });
  api.hold = async (name) => {
    api.fail = name === "POST /revision/end" ? status : null;
  };
  await advance(11 * minute);
  expect(api.ends).toEqual([]);
  expect(revision.getState()).toMatchObject({ running: null });

  api.hold = async () => {
    api.fail = null;
  };
  jkanime.solve();
  await advance(30 * second);

  expect(api.ends.at(-1)).toBe("completed");
});

test("también si mientras tanto otro Dispositivo lo intentó y no la completó", async () => {
  const { api, jkanime, revision } = await open(conJkanime, ({ bothRespond }) => {
    bothRespond(verificationPage);
  });
  await advance(11 * minute);
  api.lock = { by: "elsewhere", expiresAt: Date.now() + 30 * minute };
  await advance(15 * minute);
  expect(revision.getState()?.running).toEqual({ by: "elsewhere" });
  api.lock = null;
  await advance(minute + 10 * second);
  expect(revision.getState()?.running).toBeNull();

  jkanime.solve();
  await advance(30 * second);

  expect(api.ends.at(-1)).toBe("completed");
});

test("si mientras tanto la completó otro Dispositivo, al volver el Sitio no la repite", async () => {
  const { api, site, visited } = await open({}, ({ bothRespond }) => {
    bothRespond({ status: 503, html: "" });
  });
  await advance(minute);
  api.last = Date.now();
  await advance(16 * minute);
  expect(api.ends).toEqual(["cancelled"]);

  site.respond = site.normal;
  const { length } = visited;
  await advance(20 * minute);

  // Solo se probó si había vuelto.
  expect(visited.slice(length)).toEqual([`AnimeAV1: ${home}`]);
  expect(api.ends).toEqual(["cancelled"]);
});

test("si sigue sin resolverse, cada 15 minutos prueba sin retener el candado ni insistir", async () => {
  const { api, jkanime, site } = await open(conJkanime, ({ bothRespond }) => {
    bothRespond(verificationPage);
  });
  await advance(11 * minute);
  expect(api.ends).toEqual(["cancelled"]);

  await advance(16 * minute);
  expect(api.ends).toEqual(["cancelled", "cancelled"]);
  expect(jkanime.notifications).toBe(1);
  expect(site.notifications).toBe(0);

  // Si ya no la pide, sigue.
  jkanime.respond = jkanime.normal;
  await advance(16 * minute);
  expect(api.ends.at(-1)).toBe("completed");
});

test("una búsqueda no espera a la Revisión, ni abre otra ventana de verificación", async () => {
  const { jkanime, jkanimeBrowser } = await open(conJkanime, ({ jkanime }) => {
    jkanime.respond = (slug) =>
      slug === "buscar/karin" ? { status: 200, html: "Resultados" } : verificationPage;
  });
  const search = () =>
    jkanimeBrowser.read("https://jkanime.net/buscar/karin/", ({ html }) => html, {
      signal: new AbortController().signal,
    });

  jkanime.respond = () => verificationPage;
  const pending = search();
  await advance(0);
  expect(jkanime.windows).toHaveLength(1);
  expect(jkanime.notifications).toBe(1);

  jkanime.respond = (slug) =>
    slug === "buscar/karin" ? { status: 200, html: "Resultados" } : jkanime.normal(slug);
  jkanime.windows[0]?.onPage({ status: 200, html: "" });
  await advance(0);
  expect(await pending).toEqual({ status: "read", value: "Resultados" });

  // Con la Revisión en plena pausa, otra búsqueda sale enseguida.
  const before = Date.now();
  expect(await search()).toEqual({ status: "read", value: "Resultados" });
  expect(Date.now()).toBe(before);
});
