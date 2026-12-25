import { expect, test, vi } from "vitest";
import { fixture, upTo } from "./sitios/animeav1/testing.ts";
import {
  advance,
  at,
  home,
  horario,
  hour,
  minute,
  open,
  prepareRevision,
  progressOf,
  second,
  start,
} from "./testing-revision.ts";

prepareRevision();

test("al abrir revisa los Animes uno por uno, con pausas, y sube lo que falta de cada uno", async () => {
  const { api, site, revision, states, saved } = await open({}, ({ site }) => {
    site.episodios = upTo(14);
    site.delay = 2 * second;
  });
  await advance(minute);

  expect(site.slugs()).toEqual([home, horario, "bleach", "karin", "toriko"]);
  expect(site.maxOpenPages).toBe(1);
  const starts = site.visits.map(([time]) => time);
  for (const [index, time] of starts.slice(1).entries()) {
    // Lo que tardó la página, y al menos tres segundos de pausa.
    expect(time - (starts[index] ?? 0)).toBeGreaterThanOrEqual(2 + 3);
  }
  // Solo lo que falta.
  const upload = api.uploads[0]?.[1];
  expect(upload?.episodios.map(({ number }) => number)).toEqual([13, 14]);
  expect(upload?.listed).toEqual({ count: 14, last: 14 });
  // De la misma página sale también que terminó, y qué es.
  expect(upload).toMatchObject({ tipo: "series", estado: "finished" });
  expect(api.uploads.map(([slug]) => slug)).toEqual(["bleach", "karin", "toriko"]);
  expect(api.ends).toEqual(["completed"]);
  expect(saved).toEqual(["bleach", "karin", "toriko"]);

  expect(progressOf(states)).toEqual([0, 1, 2, 3].map((read) => `animeav1: ${read} de 3`));
  // Al terminar se ve de una vez cuándo toca la siguiente.
  expect(states.slice(4)).toEqual([revision.getState()]);
  expect(revision.getState()).toMatchObject({ running: null });
  expect(revision.getState()?.lastCompletedAt).not.toBeNull();
});

test("empieza por los Últimos agregados, y los sube antes de visitar ningún Anime", async () => {
  const { api, site, onUltimosSaved } = await open();
  await advance(second);

  expect(site.slugs()).toEqual([home]);
  expect(api.ultimos).toHaveLength(1);
  expect(api.ultimos[0]).toHaveLength(20);
  expect(api.ultimos[0]?.[1]).toMatchObject({
    slug: "tetsuryou-meet-with-tetsudou-musume",
    number: 12,
  });
  expect(onUltimosSaved).toHaveBeenCalledTimes(1);

  await advance(minute);
  expect(site.slugs()).toEqual([home, horario, "bleach", "karin", "toriko"]);
  expect(api.ultimos).toHaveLength(1);
});

test("si todavía no toca no visita ningún Sitio, ni vuelve a preguntar hasta que toque", async () => {
  const { api, site, revision } = await open({}, ({ api }) => {
    api.last = start - hour;
  });

  expect(revision.getState()).toEqual({
    lastCompletedAt: at(-hour),
    nextAt: at(3 * hour),
    manualAt: at(-45 * minute),
    running: null,
  });
  // Nadie puede completar otra antes: preguntar no serviría de nada.
  await advance(3 * hour - minute);
  expect(api.names()).toEqual(["POST /revision/lock"]);
  expect(site.visits).toEqual([]);

  await advance(minute);
  expect(site.visits[0]?.[0]).toBe((3 * hour) / second);
});

test("las horas se cuentan con la API: un reloj mal puesto no cambia cuánto falta", async () => {
  const { revision } = await open({}, ({ api }) => {
    api.skew = -7 * hour;
    api.last = start - 7 * hour - hour;
  });

  expect(revision.getState()).toMatchObject({ lastCompletedAt: at(-hour), nextAt: at(3 * hour) });
});

test("la hora de la última no se mueve mientras avanza una Revisión larga", async () => {
  const { states } = await open({}, ({ api, site }) => {
    api.last = start - 5 * hour;
    site.delay = 5 * minute;
  });
  await advance(24 * minute);

  const running = states.filter((state) => state?.running);
  expect(running).toHaveLength(3);
  expect(new Set(running.map((state) => state?.lastCompletedAt))).toEqual(new Set([at(-5 * hour)]));
});

test("sin ningún Seguimiento, la Revisión igual lee los Últimos agregados y se completa", async () => {
  const { api, site } = await open({ slugs: [] });

  expect(api.ends).toEqual(["completed"]);
  expect(site.slugs()).toEqual([home]);
  expect(api.ultimos).toHaveLength(1);
});

test("un Anime sin Episodios nuevos renueva el candado, pero no avisa de cambios", async () => {
  const { api, saved } = await open({ slugs: ["karin"] });
  await advance(minute);

  expect(api.uploads).toMatchObject([["karin", { episodios: [], listed: { count: 12 } }]]);
  expect(api.ends).toEqual(["completed"]);
  expect(saved).toEqual([]);
});

test("un Anime que el Sitio ya no tiene no cancela la Revisión", async () => {
  const { api } = await open({}, ({ site }) => {
    const { respond } = site;
    site.respond = (slug) =>
      slug === "karin" ? { status: 404, html: fixture("no-encontrada.html") } : respond(slug);
  });
  await advance(minute);

  expect(api.uploads.map(([slug]) => slug)).toEqual(["bleach", "toriko"]);
  expect(api.ends).toEqual(["completed"]);
});

test("un Anime con menos Episodios en jkanime que en el Catálogo no se relee entero cada vez", async () => {
  const { api, jkanime } = await open(
    { slugs: [], respaldo: ["one-piece"] },
    ({ api, jkanime }) => {
      jkanime.episodios = upTo(1180).filter((number) => number !== 700);
      for (const ficha of api.fichas) ficha.listed = { count: 1180, last: 1180 };
    },
  );
  await advance(minute);
  expect(jkanime.episodioPages).toBe(75);

  await advance(4 * hour + 15 * minute);

  expect(api.ends).toEqual(["completed", "completed"]);
  expect(jkanime.episodioPages).toBe(76);
});

test("una Revisión cancelada no avisa de que se completó", async () => {
  const { api, revision, onCompleted } = await open();
  await revision.stop();

  expect(api.ends).toEqual(["cancelled"]);
  expect(onCompleted).not.toHaveBeenCalled();
});

test("una lectura larga no cuenta como espera de la verificación", async () => {
  const { api } = await open({ slugs: ["karin"] }, ({ site }) => {
    site.delay = 12 * minute;
  });
  await advance(37 * minute);

  expect(api.ends).toEqual(["completed"]);
});

test("mientras otro revisa lo dice, lo sigue de cerca y avisa cuando termina", async () => {
  const { api, site, revision, onRevisedElsewhere } = await open({}, ({ api }) => {
    api.lock = { by: "elsewhere", expiresAt: start + 30 * minute };
  });
  expect(revision.getState()?.running).toEqual({ by: "elsewhere" });
  await advance(2 * minute);
  expect(onRevisedElsewhere).not.toHaveBeenCalled();

  api.lock = null;
  api.last = Date.now();
  await advance(minute + 10 * second);

  expect(revision.getState()).toMatchObject({ running: null, lastCompletedAt: at(2 * minute) });
  expect(onRevisedElsewhere.mock.calls).toEqual([[{ isCompleted: true }]]);
  expect(site.visits).toEqual([]);
  // Ya no hay nada que seguir: vuelve al ritmo de siempre.
  const asked = api.requests.length;
  await advance(5 * minute);
  expect(api.requests).toHaveLength(asked);
});

test("avisa de los Últimos agregados que subió otro, aunque al final cancelara", async () => {
  const { api, onRevisedElsewhere } = await open({}, ({ api }) => {
    api.lock = { by: "elsewhere", expiresAt: start + 30 * minute };
  });
  api.ultimosAt = Date.now();
  await advance(minute + 10 * second);
  expect(onRevisedElsewhere.mock.calls).toEqual([[{ isCompleted: false }]]);

  api.lock = null;
  await advance(5 * minute);
  expect(onRevisedElsewhere).toHaveBeenCalledTimes(1);
});

test("también si se entera al tomar el candado, y ningún Sitio le deja leer la lista", async () => {
  const { api, bothRespond, onUltimosSaved, onRevisedElsewhere } = await open({}, ({ api }) => {
    api.last = start - hour;
  });
  // Con la computadora suspendida, otro completó una Revisión y ya toca la siguiente.
  api.last = start + 3 * hour;
  api.ultimosAt = start + 3 * hour;
  vi.setSystemTime(start + 8 * hour);
  bothRespond({ status: 503, html: "" });
  await advance(minute);

  expect(api.ends).toEqual(["cancelled"]);
  expect(onUltimosSaved).not.toHaveBeenCalled();
  expect(onRevisedElsewhere).toHaveBeenCalledTimes(1);
});

test("de su propia Revisión avisa al completarla, y no como si fuera de otro", async () => {
  const { api, onCompleted, onRevisedElsewhere } = await open();
  expect(onCompleted).not.toHaveBeenCalled();
  await advance(5 * hour);

  expect(api.ends).toEqual(["completed", "completed"]);
  expect(onRevisedElsewhere).not.toHaveBeenCalled();
});

test("si pierde el candado se detiene, y no termina una Revisión que ya no es suya", async () => {
  const { api, site, revision } = await open();
  // Lo justo para el inicio, el horario y el primer Anime.
  await advance(9 * second);
  api.lock = { by: "elsewhere", expiresAt: start + hour };
  await advance(minute);

  expect(site.slugs()).toEqual([home, horario, "bleach", "karin"]);
  expect(api.ends).toEqual([]);
  expect(revision.getState()?.running).toEqual({ by: "elsewhere" });
});

test("si la API deja de responder se detiene, y al volver retoma donde iba", async () => {
  const { api, site, revision } = await open();
  // Lo justo para el inicio, el horario y el primer Anime.
  await advance(9 * second);
  api.fail = "offline";
  await advance(minute);
  expect(site.slugs()).toEqual([home, horario, "bleach", "karin"]);
  expect(revision.getState()?.running).toBeNull();

  // El candado quedó tomado: es suyo, así que lo suelta y lo toma otra vez.
  revision.sessionChecked({ offline: true });
  api.fail = null;
  revision.sessionChecked({ offline: false });
  await advance(minute);

  const before = [home, horario, "bleach", "karin"];
  expect(site.slugs()).toEqual([...before, home, horario, "karin", "toriko"]);
  expect(api.ends).toEqual(["cancelled", "completed"]);
});

test("un error de la API no hace revisar más seguido, aunque la sesión se compruebe", async () => {
  const { api, site, revision } = await open({}, ({ api }) => {
    api.hold = async (name) => {
      api.fail = name.startsWith("PUT") ? 500 : null;
    };
  });
  for (let i = 0; i < 5; i++) {
    revision.sessionChecked({ offline: false });
    await advance(minute);
  }

  expect(site.visits).toHaveLength(1);
  expect(api.ends).toEqual(["cancelled"]);
});

test("no solapa dos ejecuciones, aunque una dure más de 15 minutos", async () => {
  const { api, site } = await open({}, ({ site }) => {
    site.delay = 14 * minute;
  });
  await advance(69 * minute);

  expect(site.maxOpenPages).toBe(1);
  expect(api.names().filter((name) => name === "POST /revision/lock")).toHaveLength(1);
  await advance(2 * minute);
  expect(api.ends).toEqual(["completed"]);
});

test("al detenerla deja de leer y suelta el candado, sin empezar otra", async () => {
  const { api, site, revision } = await open({}, ({ site }) => {
    site.delay = 5 * second;
  });

  const stopped = revision.stop();
  await advance(0);
  await stopped;

  expect(api.ends).toEqual(["cancelled"]);
  expect(api.uploads).toEqual([]);
  // La sesión todavía no se ha cerrado, y puede comprobarse justo ahora.
  revision.sessionChecked({ offline: false });
  await advance(hour);
  expect(site.visits).toHaveLength(1);
});

test("si se detiene mientras pide el candado, lo suelta en cuanto llega", async () => {
  const { promise, resolve } = Promise.withResolvers<void>();
  const { api, site, revision } = await open({}, ({ api }) => {
    api.hold = () => promise;
  });

  const stopped = revision.stop();
  resolve();
  await stopped;

  expect(api.ends).toEqual(["cancelled"]);
  expect(site.visits).toEqual([]);
});

test("detenerla no espera para siempre a una API que no responde", async () => {
  const { api, revision } = await open();
  api.hold = () => new Promise(() => {});

  const stopped = vi.fn();
  revision.stop().then(stopped);
  await advance(2 * second);

  expect(stopped).toHaveBeenCalled();
});

test("al desecharla a mitad no sigue leyendo, ni muestra nada, ni vuelve a empezar", async () => {
  const { api, site, revision, states } = await open();

  revision.dispose();
  const [shown, asked] = [states.length, api.requests.length];
  await advance(5 * hour);

  expect(site.slugs()).toEqual([home]);
  expect(revision.getState()).toBeNull();
  expect(states.at(-1)).toBeNull();
  expect(states).toHaveLength(shown);
  // Solo intenta soltar el candado. Aquí la API la deja; la sesión de un Usuario que salió, no.
  expect(api.names().slice(asked)).toEqual(["POST /revision/end"]);
});
