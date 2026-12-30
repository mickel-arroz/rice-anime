import { expect, test } from "vitest";
import { verificationPage } from "./sitios/jkanime/testing.ts";
import {
  advance,
  at,
  home,
  horario,
  hour,
  minute,
  open,
  prepareRevision,
  second,
  start,
  type World,
} from "./testing-revision.ts";

prepareRevision();

/** Con una Revisión completada hace una hora: la siguiente toca dentro de 3. */
const openRevised = (prepare: (world: World) => void = () => {}) =>
  open({}, (world) => {
    world.api.last = start - hour;
    prepare(world);
  });

test("“Revisar ahora” revisa sin esperar las 4 horas, también lo que se leyó hace poco, y las reinicia", async () => {
  const { api, site, revision, onCompleted } = await open();
  await advance(16 * minute);
  expect(api.ends).toEqual(["completed"]);
  site.visits.length = 0;

  expect(await revision.reviseNow()).toBe(true);
  expect(revision.getState()?.running).toMatchObject({ by: "here", read: 0, total: 3 });
  await advance(minute);

  expect(site.slugs()).toEqual([home, horario, "bleach", "karin", "toriko"]);
  expect(api.ends).toEqual(["completed", "completed"]);
  // Con eso se hace la Sincronización.
  expect(onCompleted).toHaveBeenCalledTimes(2);
  const last = Date.parse(revision.getState()?.lastCompletedAt ?? "");
  expect(last).toBeGreaterThan(start + 16 * minute);
  expect(revision.getState()).toMatchObject({
    nextAt: at(last - start + 4 * hour),
    manualAt: at(last - start + 15 * minute),
  });

  // La siguiente automática cuenta desde esta, y es como siempre.
  await advance(4 * hour - 2 * minute);
  expect(api.ends).toHaveLength(2);
  await advance(3 * minute);
  expect(api.ends).toHaveLength(3);
  expect(api.names().filter((name) => name === "POST /revision/lock/manual")).toHaveLength(1);
});

test("si otro Dispositivo revisó hace poco, no revisa y ya sabe desde cuándo se puede", async () => {
  const { api, site, revision, onRevisedElsewhere } = await openRevised();
  // Aquí todavía no se sabía.
  api.last = start - minute;

  expect(await revision.reviseNow()).toBe(true);
  await advance(minute);

  expect(revision.getState()).toMatchObject({ running: null, manualAt: at(14 * minute) });
  expect(onRevisedElsewhere).toHaveBeenCalledTimes(1);
  expect(site.visits).toEqual([]);
});

test("si otro Dispositivo está revisando, no empieza otra y lo dice", async () => {
  const { api, site, revision } = await openRevised();
  api.lock = { by: "elsewhere", expiresAt: start + 30 * minute };

  expect(await revision.reviseNow()).toBe(true);

  expect(revision.getState()?.running).toEqual({ by: "elsewhere" });
  expect(site.visits).toEqual([]);
});

test.each(["offline", 500] as const)(
  "si la API no deja empezarla (%s) lo dice, y no empieza sola después",
  async (fail) => {
    const { api, site, revision } = await openRevised();
    const before = revision.getState();
    api.fail = fail;

    expect(await revision.reviseNow()).toBe(false);
    expect(revision.getState()).toEqual(before);

    revision.sessionChecked({ offline: true });
    api.fail = null;
    revision.sessionChecked({ offline: false });
    await advance(hour);
    expect(site.visits).toEqual([]);
    // Pulsarlo otra vez sí.
    expect(await revision.reviseNow()).toBe(true);
    await advance(minute);
    expect(api.ends).toEqual(["completed"]);
  },
);

test("una pedida a mano que se cancela por la verificación se retoma al pasarla, aunque no toque", async () => {
  const { api, jkanime, revision } = await openRevised(({ bothRespond }) => {
    bothRespond(verificationPage);
  });
  await revision.reviseNow();
  await advance(12 * minute);
  expect(api.ends).toEqual(["cancelled"]);
  expect(api.last).toBe(start - hour);

  // Sin pasarla no insiste: la automática no toca hasta dentro de casi 3 horas.
  await advance(hour);
  expect(api.ends).toEqual(["cancelled"]);
  jkanime.solve();
  await advance(minute);

  expect(api.ends).toEqual(["cancelled", "completed"]);
  expect(revision.getState()).toMatchObject({ running: null });
});

test("también si la verificación se pasa justo mientras se cancela", async () => {
  const { promise, resolve } = Promise.withResolvers<void>();
  const { api, jkanime, revision } = await openRevised(({ bothRespond }) => {
    bothRespond(verificationPage);
  });
  api.hold = (name) => (name === "POST /revision/end" ? promise : Promise.resolve());
  await revision.reviseNow();
  await advance(10 * minute + 10 * second);
  jkanime.solve();
  await advance(0);
  resolve();
  await advance(minute);

  expect(api.ends).toEqual(["cancelled", "completed"]);
});

test("si la API se cae a mitad de una pedida a mano, al volver sigue donde iba", async () => {
  const { api, site, revision } = await openRevised();
  await revision.reviseNow();
  await advance(9 * second);
  api.fail = "offline";
  await advance(minute);
  expect(site.slugs()).toEqual([home, horario, "bleach", "karin"]);

  revision.sessionChecked({ offline: true });
  api.fail = null;
  revision.sessionChecked({ offline: false });
  await advance(minute);

  expect(site.slugs().slice(4)).toEqual([home, horario, "karin", "toriko"]);
  expect(api.ends).toEqual(["cancelled", "completed"]);
});

test("si la API falla un momento a mitad de una pedida a mano, sigue sola donde iba", async () => {
  const { api, site, revision } = await openRevised();
  await revision.reviseNow();
  await advance(9 * second);
  api.fail = 500;
  await advance(10 * second);
  expect(revision.getState()?.running).toBeNull();

  api.fail = null;
  await advance(2 * minute);

  expect(site.slugs().slice(4)).toEqual([home, horario, "karin", "toriko"]);
  expect(api.ends).toEqual(["cancelled", "completed"]);
});

test("si a mitad de una pedida a mano se va internet, no pregunta nada a la API hasta que vuelva", async () => {
  const { api, internet, revision } = await openRevised();
  await revision.reviseNow();
  await advance(9 * second);
  api.fail = "offline";
  internet.isUp = false;
  await advance(10 * second);
  const { length } = api.requests;
  await advance(hour);
  expect(api.requests).toHaveLength(length);

  api.fail = null;
  internet.isUp = true;
  await advance(minute);
  expect(api.ends).toEqual(["completed"]);
});

test("tras completar una a mano, volver la conexión no empieza otra", async () => {
  const { api, site, jkanime, revision } = await open(
    { slugs: ["bleach"], respaldo: ["karin"] },
    ({ api, jkanime }) => {
      api.last = start - hour;
      jkanime.respond = () => verificationPage;
    },
  );
  await revision.reviseNow();
  await advance(minute);
  expect(api.ends).toEqual(["completed"]);
  // La API falla al subir lo que faltaba de jkanime.
  api.fail = "offline";
  jkanime.solve();
  await advance(16 * minute);
  const { length } = site.visits;

  revision.sessionChecked({ offline: true });
  api.fail = null;
  revision.sessionChecked({ offline: false });
  await advance(minute);

  expect(api.lateUploads.map(([slug]) => slug)).toEqual(["karin"]);
  expect(site.visits).toHaveLength(length);
});

test("pulsarlo con una Revisión en curso no empieza otra", async () => {
  const { api, site, revision } = await open();

  expect(await revision.reviseNow()).toBe(true);
  await advance(minute);

  expect(api.ends).toEqual(["completed"]);
  expect(site.visits).toHaveLength(5);
});

test("pulsarlo mientras la app pregunta si ya toca espera a saberlo, y revisa si no tocaba", async () => {
  const { promise, resolve } = Promise.withResolvers<void>();
  const { api, revision } = await openRevised(({ api }) => {
    api.hold = () => promise;
  });

  const asked = revision.reviseNow();
  await advance(second);
  expect(api.names()).toEqual(["POST /revision/lock"]);
  resolve();

  expect(await asked).toBe(true);
  expect(api.names().slice(0, 2)).toEqual(["POST /revision/lock", "POST /revision/lock/manual"]);
  await advance(minute);
  expect(api.ends).toEqual(["completed"]);
});

test("al salir ya no se puede pedir otra", async () => {
  const { api, revision } = await openRevised();
  await revision.stop();

  expect(await revision.reviseNow()).toBe(false);
  expect(api.names()).not.toContain("POST /revision/lock/manual");
});
