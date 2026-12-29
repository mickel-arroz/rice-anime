import { sessionSecondTryMs } from "@rice-anime/shared";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  fakeApi,
  fakeStorage,
  openSession as open,
  signedIn,
  signedOut,
} from "./testing-session.ts";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const oneCheck = "PUT /dispositivo Bearer t1";

const openSession = (...[file, api]: Parameters<typeof open>) =>
  open(file, api, { secondTryMs: sessionSecondTryMs });

/** Una sesión con el inicio a la vista, y sin nada anotado todavía. */
async function openSignedIn() {
  const api = fakeApi("t1");
  const storage = fakeStorage();
  const opened = openSession(storage, api);
  await opened.session.start("t1");
  api.requests.length = 0;
  opened.states.length = 0;
  return { ...opened, api, storage };
}

describe.each(["offline", 500] as const)("si la API falla (%s)", (failure) => {
  test("un fallo suelto no cambia nada: a los 2 segundos lo intenta otra vez", async () => {
    const { session, states, api } = await openSignedIn();
    api.failure = failure;
    const checked = session.refresh();
    await vi.advanceTimersByTimeAsync(1_999);
    expect(api.requests).toEqual([oneCheck]);
    expect(states).toEqual([]);
    expect(session.needsRetry()).toBe(false);

    api.failure = undefined;
    await vi.advanceTimersByTimeAsync(1);
    await checked;

    expect(api.requests).toEqual([oneCheck, oneCheck]);
    expect(states).toEqual([signedIn]);
  });

  test("con dos seguidos dice que no hay conexión, y al volver se recupera", async () => {
    const { session, states, api } = await openSignedIn();
    api.failure = failure;
    const checked = session.refresh();
    await vi.advanceTimersByTimeAsync(2_000);
    await checked;
    expect(states).toEqual([{ ...signedIn, offline: true }]);
    expect(session.needsRetry()).toBe(true);

    api.failure = undefined;
    await session.refresh();

    expect(states.at(-1)).toEqual(signedIn);
    expect(states).toHaveLength(2);
  });

  test.each([
    ["con uno entra sin haberlo dicho", undefined, signedIn],
    ["con dos dice que no hay conexión", failure, { status: "unreachable" }],
  ] as const)("al abrir la app, igual: %s", async (_case, then, last) => {
    const api = fakeApi("t1");
    api.failure = failure;
    const { session, states } = openSession(fakeStorage("t1"), api);
    await session.getState();
    await vi.advanceTimersByTimeAsync(1_999);
    expect(states).toEqual([{ status: "loading" }]);

    api.failure = then;
    await vi.advanceTimersByTimeAsync(1);

    expect(states).toEqual([{ status: "loading" }, last]);
  });
});

test("si la sesión ya no vale, sale al momento y sin segundo intento", async () => {
  const { session, states, api } = await openSignedIn();
  api.valid.clear();

  await session.refresh();
  await vi.advanceTimersByTimeAsync(10_000);

  expect(states).toEqual([signedOut]);
  expect(api.requests).toEqual([oneCheck]);
});

test("si deja de valer durante la espera, tampoco hay segundo intento", async () => {
  const { session, states, api } = await openSignedIn();
  api.failure = "offline";
  const checked = session.refresh();
  await vi.advanceTimersByTimeAsync(1_000);
  api.failure = undefined;
  api.valid.clear();

  await session.request("/descargas");
  await checked;

  expect(vi.getTimerCount()).toBe(0);
  expect(states).toEqual([signedOut]);
  expect(api.requests).toEqual([oneCheck, "GET /descargas Bearer t1"]);
});

test("dos comprobaciones no corren a la vez: la segunda espera a la que ya está", async () => {
  const { session, states, api } = await openSignedIn();
  const { promise, resolve } = Promise.withResolvers<void>();
  api.hold = promise;
  const first = session.refresh();
  const second = session.refresh();
  await vi.advanceTimersByTimeAsync(0);
  expect(api.requests).toEqual([oneCheck]);

  api.failure = "offline";
  resolve();
  await vi.advanceTimersByTimeAsync(1_000);
  const third = session.refresh();
  api.failure = undefined;
  await vi.advanceTimersByTimeAsync(1_000);
  await Promise.all([first, second, third]);

  expect(api.requests).toEqual([oneCheck, oneCheck]);
  expect(states).toEqual([signedIn]);
});

describe("si algo falla con una comprobación ya en marcha", () => {
  test("y esa va bien, se comprueba otra vez: la conexión pudo irse después", async () => {
    const { session, states, api } = await openSignedIn();
    const before = Promise.withResolvers<void>();
    const after = Promise.withResolvers<void>();
    api.hold = before.promise;
    const first = session.refresh();
    await vi.advanceTimersByTimeAsync(0);
    const failed = [session.refreshAfterFailure(), session.refreshAfterFailure()];
    await vi.advanceTimersByTimeAsync(0);
    api.hold = after.promise;
    before.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(states).toEqual([signedIn]);

    api.failure = "offline";
    after.resolve();
    await vi.advanceTimersByTimeAsync(2_000);
    await Promise.all([first, ...failed]);

    expect(states).toEqual([signedIn, { ...signedIn, offline: true }]);
    // Los dos fallos comparten la segunda, con sus dos intentos.
    expect(api.requests).toEqual([oneCheck, oneCheck, oneCheck]);
  });

  test("y esa ya dice que no hay conexión, no se repite", async () => {
    const { session, states, api } = await openSignedIn();
    api.failure = "offline";
    const first = session.refresh();
    await vi.advanceTimersByTimeAsync(0);
    const failed = session.refreshAfterFailure();
    await vi.advanceTimersByTimeAsync(2_000);
    await Promise.all([first, failed]);

    expect(states).toEqual([{ ...signedIn, offline: true }]);
    expect(api.requests).toEqual([oneCheck, oneCheck]);
  });
});

test("reintentar con una comprobación en marcha enseña la carga, y después lo que ella diga", async () => {
  const api = fakeApi("t1");
  api.failure = "offline";
  const { session, states } = openSession(fakeStorage("t1"), api);
  await session.getState();
  await vi.advanceTimersByTimeAsync(2_000);
  expect(states.at(-1)).toEqual({ status: "unreachable" });
  const checked = session.refresh();
  await vi.advanceTimersByTimeAsync(1_000);

  const retried = session.retry();
  await vi.advanceTimersByTimeAsync(0);
  expect(states.at(-1)).toEqual({ status: "loading" });
  api.failure = undefined;
  await vi.advanceTimersByTimeAsync(1_000);
  await Promise.all([checked, retried]);

  expect(states.at(-1)).toEqual(signedIn);
});

test.each([
  ["cerrar sesión", signedOut, (session: Opened["session"]) => session.signOut()],
  ["cerrar la app", undefined, async (session: Opened["session"]) => session.stop()],
] as const)("%s durante la espera no deja nada pendiente", async (_case, last, end) => {
  const { session, states, api } = await openSignedIn();
  api.failure = "offline";
  const checked = session.refresh();
  await vi.advanceTimersByTimeAsync(1_000);
  api.failure = undefined;

  await end(session);
  await checked;

  expect(vi.getTimerCount()).toBe(0);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(states.at(-1)).toEqual(last);
  expect(api.requests.filter((request) => request === oneCheck)).toHaveLength(1);
});

test("si la app se cierra con el primer intento en marcha, tampoco", async () => {
  const { session, states, api } = await openSignedIn();
  const { promise, resolve } = Promise.withResolvers<void>();
  api.hold = promise;
  api.failure = "offline";
  const checked = session.refresh();
  await vi.advanceTimersByTimeAsync(0);

  session.stop();
  resolve();
  await checked;

  expect(vi.getTimerCount()).toBe(0);
  expect(states).toEqual([]);
});

test("al entrar con otra sesión durante la espera, se comprueba la nueva y se olvida la anterior", async () => {
  const { session, states, api } = await openSignedIn();
  api.valid.add("t2");
  api.failure = "offline";
  const checked = session.refresh();
  await vi.advanceTimersByTimeAsync(1_000);
  api.failure = undefined;

  await session.start("t2");
  await checked;
  await vi.advanceTimersByTimeAsync(10_000);

  expect(states).toEqual([{ status: "loading" }, signedIn]);
  expect(api.requests).toEqual([oneCheck, "GET /me Bearer t2", "PUT /dispositivo Bearer t2"]);
});

describe("los cortes de conexión", () => {
  /** Una app que abre con la sesión guardada, y lo que avisa de sus cortes. */
  function openWithCortes(failure?: "offline" | number) {
    const api = fakeApi("t1");
    api.failure = failure;
    const cortes: string[] = [];
    const opened = open(fakeStorage("t1"), api, {
      secondTryMs: sessionSecondTryMs,
      cortes: {
        began: (error) => cortes.push(`empieza: ${error}`),
        ended: () => cortes.push("termina"),
      },
    });
    /** Hace algo con la sesión y le da tiempo a los dos intentos. */
    const run = async (action: () => Promise<unknown>) => {
      const done = action();
      await vi.advanceTimersByTimeAsync(2_000);
      await done;
    };
    return { ...opened, api, cortes, run };
  }

  const lost = "empieza: TypeError: fetch failed";

  test("empieza una vez, con el error del segundo intento, y termina al volver", async () => {
    const { session, api, cortes, run } = openWithCortes();
    await run(session.getState);
    expect(cortes).toEqual([]);

    api.failure = 500;
    await run(async () => {
      const checked = session.refresh();
      await vi.advanceTimersByTimeAsync(1_000);
      api.failure = "offline";
      await checked;
    });
    await run(session.refresh);
    await run(session.refresh);
    expect(cortes).toEqual([lost]);

    api.failure = undefined;
    await run(session.refresh);
    await run(session.refresh);
    expect(cortes).toEqual([lost, "termina"]);
  });

  test("un fallo suelto no es un corte", async () => {
    const { session, api, cortes, run } = openWithCortes();
    await run(session.getState);
    api.failure = "offline";
    await run(async () => {
      const checked = session.refresh();
      await vi.advanceTimersByTimeAsync(1_000);
      api.failure = undefined;
      await checked;
    });

    expect(cortes).toEqual([]);
  });

  test("al abrir sin conexión también, y Reintentar no empieza otro", async () => {
    const { session, api, cortes, run } = openWithCortes("offline");
    await run(session.getState);
    await run(session.retry);
    expect(cortes).toEqual([lost]);

    api.failure = undefined;
    await run(session.retry);

    expect(cortes).toEqual([lost, "termina"]);
  });

  test.each([
    ["cerrar la sesión", (session: Opened["session"]) => session.signOut()],
    ["que ya no valga", (session: Opened["session"]) => session.refresh()],
  ])("%s también lo termina", async (_case, end) => {
    const { session, api, cortes, run } = openWithCortes("offline");
    await run(session.getState);
    api.failure = undefined;
    api.valid.clear();

    await run(() => end(session));

    expect(cortes).toEqual([lost, "termina"]);
  });
});

type Opened = Awaited<ReturnType<typeof openSignedIn>>;
