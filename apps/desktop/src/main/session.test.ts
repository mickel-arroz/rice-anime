import { expect, test } from "vitest";
import type { SessionState } from "../shared/ipc.ts";
import { createApiClient } from "./api-client.ts";
import { createSession, type TokenStorage } from "./session.ts";

const ana = { id: "u1", name: "Ana", email: "ana@example.com", photoUrl: null };

/** Almacenamiento seguro falso: conserva el token entre "aperturas" de la app. */
function fakeStorage(token: string | null = null) {
  const storage: TokenStorage & { token: string | null } = {
    token,
    load: async () => storage.token,
    save: async (value: string) => {
      storage.token = value;
    },
    clear: async () => {
      storage.token = null;
    },
  };
  return storage;
}

/** API falsa con el contrato real: cada token válido es una sesión de Ana. */
function fakeApi(...validTokens: string[]) {
  const valid = new Set(validTokens);
  const api = {
    valid,
    /** `offline` rechaza como `fetch` sin red; un número responde siempre ese estado. */
    failure: undefined as "offline" | number | undefined,
    requests: [] as string[],
    fetch: async (input: string | URL | Request, init?: RequestInit) => {
      const request = new Request(input, init);
      const { pathname } = new URL(request.url);
      const authorization = request.headers.get("authorization");
      api.requests.push(`${request.method} ${pathname} ${authorization}`);
      if (api.failure === "offline") throw new TypeError("fetch failed");
      if (api.failure) return new Response("Error", { status: api.failure });
      const token = authorization?.replace("Bearer ", "") ?? "";
      if (!valid.has(token)) return new Response("Unauthorized", { status: 401 });
      if (request.method === "DELETE" && pathname === "/session") {
        valid.delete(token);
        return new Response(null, { status: 204 });
      }
      return pathname === "/me" ? Response.json(ana) : new Response("Not Found", { status: 404 });
    },
  };
  return api;
}

function openSession(storage: TokenStorage, api: ReturnType<typeof fakeApi>) {
  const states: SessionState[] = [];
  const session = createSession({
    storage,
    api: createApiClient({ baseUrl: "https://api.test", fetch: api.fetch }),
    onChange: (state) => states.push(state),
  });
  return { session, states, settled: () => expect.poll(() => states.at(-1)) };
}

test("con un token guardado, lo envía a la API y entra con el Usuario", async () => {
  const api = fakeApi("t1");
  const { session, settled } = openSession(fakeStorage("t1"), api);

  expect(await session.getState()).toEqual({ status: "loading" });

  await settled().toEqual({ status: "signed-in", usuario: ana });
  expect(await session.getState()).toEqual({ status: "signed-in", usuario: ana });
  expect(api.requests).toEqual(["GET /me Bearer t1"]);
});

test("sin token guardado, queda sin sesión y no llama a la API", async () => {
  const api = fakeApi();
  const { session } = openSession(fakeStorage(), api);

  expect(await session.getState()).toEqual({ status: "signed-out" });
  expect(api.requests).toEqual([]);
});

test("al iniciar sesión guarda el token, y al reabrir la app entra directo", async () => {
  const api = fakeApi("t1");
  const storage = fakeStorage();
  const first = openSession(storage, api);

  await first.session.start("t1");
  expect(await first.session.getState()).toEqual({ status: "signed-in", usuario: ana });

  const second = openSession(storage, api);
  await second.session.getState();
  await second.settled().toEqual({ status: "signed-in", usuario: ana });
});

test("cerrar sesión la revoca en la API y borra el token guardado", async () => {
  const api = fakeApi("t1");
  const storage = fakeStorage();
  const { session, states } = openSession(storage, api);
  await session.start("t1");

  await session.signOut();

  expect(api.valid.size).toBe(0);
  expect(storage.token).toBeNull();
  expect(states.at(-1)).toEqual({ status: "signed-out" });
});

test.each(["offline", 500] as const)(
  "cerrar sesión borra el token aunque la API falle (%s), y avisa que no se revocó",
  async (failure) => {
    const api = fakeApi("t1");
    const storage = fakeStorage();
    const { session, states } = openSession(storage, api);
    await session.start("t1");
    api.failure = failure;

    await session.signOut();

    expect(storage.token).toBeNull();
    expect(states.at(-1)).toEqual({ status: "signed-out", revocationFailed: true });
  },
);

test("si la API responde 401 al abrir, borra el token y queda sin sesión", async () => {
  const storage = fakeStorage("revocado");
  const { session, settled } = openSession(storage, fakeApi());

  await session.getState();

  await settled().toEqual({ status: "signed-out" });
  expect(storage.token).toBeNull();
});

test("un 401 en cualquier petición con sesión también la cierra", async () => {
  const api = fakeApi("t1");
  const storage = fakeStorage();
  const { session, states } = openSession(storage, api);
  await session.start("t1");
  api.valid.clear();

  const response = await session.request("/otra-ruta");

  expect(response.status).toBe(401);
  expect(storage.token).toBeNull();
  expect(states.at(-1)).toEqual({ status: "signed-out" });
});

test("un 401 atrasado de una sesión anterior no cierra la nueva", async () => {
  const api = fakeApi("t1", "t2");
  const storage = fakeStorage();
  const { session } = openSession(storage, api);
  await session.start("t1");
  api.valid.delete("t1");

  const late = session.request("/otra-ruta");
  await session.start("t2");

  expect((await late).status).toBe(401);
  expect(storage.token).toBe("t2");
  expect(await session.getState()).toEqual({ status: "signed-in", usuario: ana });
});

test.each(["offline", 500] as const)(
  "si la API no está disponible (%s) conserva la sesión y permite reintentar",
  async (failure) => {
    const api = fakeApi("t1");
    const storage = fakeStorage("t1");
    const { session, settled } = openSession(storage, api);
    api.failure = failure;

    await session.getState();
    await settled().toEqual({ status: "unreachable" });
    expect(storage.token).toBe("t1");

    api.failure = undefined;
    await session.retry();
    expect(await session.getState()).toEqual({ status: "signed-in", usuario: ana });
  },
);
