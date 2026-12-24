import { createHash } from "node:crypto";
import { describe, expect, test } from "vitest";
import type { SessionState } from "../shared/ipc.ts";
import { createApiClient } from "./api-client.ts";
import { createSession } from "./session.ts";
import type { SecretFile } from "./token-storage.ts";

const ana = { id: "u1", name: "Ana", email: "ana@example.com", photoUrl: null };
const beto = { id: "u2", name: "Beto", email: "beto@example.com", photoUrl: null };
const thisDispositivo = {
  id: "0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0001",
  name: "PC-DE-ANA",
  os: "Windows 11",
};
const dates = {
  linkedAt: "2026-01-01T00:00:00.000Z",
  lastSeenAt: "2026-01-02T00:00:00.000Z",
  downloadsSince: null,
};
const signedIn = {
  status: "signed-in",
  usuario: ana,
  dispositivo: { ...thisDispositivo, ...dates },
  offline: false,
};
const since = "2026-01-03T00:00:00.000Z";
const downloading = {
  ...signedIn,
  dispositivo: { ...signedIn.dispositivo, downloadsSince: since },
};
const signedOut = {
  status: "signed-out",
  revocationFailed: false,
  loginError: null,
  unlinked: false,
};

/** Archivo cifrado falso: conserva las sesiones entre "aperturas" de la app. */
function fakeStorage(token: string | null = null) {
  const read = () => JSON.parse(storage.text ?? '{"token":null,"closed":[]}');
  const storage = {
    text: token && JSON.stringify({ token, closed: [] }),
    /** El disco no deja escribir (`save`), ni tampoco borrar (`all`). */
    broken: undefined as "save" | "all" | undefined,
    get token(): string | null {
      return read().token;
    },
    get closed(): string[] {
      return read().closed;
    },
    load: async () => storage.text,
    save: async (text: string) => {
      if (storage.broken) throw new Error("Disco lleno");
      storage.text = text;
    },
    clear: async () => {
      if (storage.broken === "all") throw new Error("Disco de solo lectura");
      storage.text = null;
    },
  };
  return storage;
}

const loginCode = "c".repeat(43);

/** API falsa con el contrato real: cada token válido es una sesión de Ana, salvo los de `ofBeto`. */
function fakeApi(...validTokens: string[]) {
  const valid = new Set(validTokens);
  const api = {
    valid,
    ofBeto: new Set<string>(),
    /** Los ids de Dispositivo que desvinculó Ana, y las sesiones que se revocaron por eso. */
    unlinked: new Set<string>(),
    revoked: new Set<string>(),
    /** `offline` rechaza como `fetch` sin red; un número responde siempre ese estado. */
    failure: undefined as "offline" | number | undefined,
    /** `false`: falla solo al cerrar una sesión. */
    revocable: true,
    /** Las peticiones que lleguen esperan a que se cumpla. */
    hold: undefined as Promise<void> | undefined,
    requests: [] as string[],
    /** Desafío PKCE del login que Google ya aceptó; `loginCode` lo canjea una sola vez. */
    challenge: undefined as string | undefined,
    /** El Dispositivo que mandó cada petición en la cabecera. */
    dispositivoIds: [] as (string | null)[],
    /** Desde cuándo descarga el Dispositivo, y lo que llegó en cada petición para cambiarlo. */
    downloadsSince: null as string | null,
    downloadsRequests: [] as unknown[],
    fetch: async (input: string | URL | Request, init?: RequestInit) => {
      const request = new Request(input, init);
      const { pathname } = new URL(request.url);
      const authorization = request.headers.get("authorization");
      api.requests.push(`${request.method} ${pathname} ${authorization}`);
      api.dispositivoIds.push(request.headers.get("x-dispositivo-id"));
      // Lo que la API sabía al llegar la petición, aunque tarde en responder.
      const { downloadsSince } = api;
      await api.hold;
      if (api.failure === "offline") throw new TypeError("fetch failed");
      if (api.failure) return new Response("Error", { status: api.failure });
      if (request.method === "POST" && pathname === "/desktop/token") {
        const { code, code_verifier } = (await request.json()) as Record<string, string>;
        const challenge = createHash("sha256")
          .update(code_verifier ?? "")
          .digest("base64url");
        if (code !== loginCode || challenge !== api.challenge) {
          return Response.json({ error: "invalid_grant" }, { status: 400 });
        }
        api.challenge = undefined;
        valid.add("t-nuevo");
        return Response.json({ token: "t-nuevo" });
      }
      const token = authorization?.replace("Bearer ", "") ?? "";
      const isOfBeto = api.ofBeto.has(token);
      const isIdUnlinked =
        !isOfBeto && api.unlinked.has(request.headers.get("x-dispositivo-id") ?? "");
      if (api.revoked.has(token) || (valid.has(token) && isIdUnlinked)) {
        return Response.json({ reason: "Dispositivo desvinculado" }, { status: 401 });
      }
      if (!valid.has(token)) return new Response("Unauthorized", { status: 401 });
      if (request.method === "DELETE" && pathname === "/session") {
        if (!api.revocable) return new Response("Error", { status: 500 });
        valid.delete(token);
        return new Response(null, { status: 204 });
      }
      if (request.method === "PUT" && pathname === "/dispositivo") {
        const id = request.headers.get("x-dispositivo-id");
        return Response.json({ id, ...(await request.json()), ...dates, downloadsSince });
      }
      if (request.method === "PUT" && pathname === "/dispositivo/descarga") {
        const body = (await request.json()) as { enabled: boolean };
        api.downloadsRequests.push(body);
        api.downloadsSince = body.enabled ? since : null;
        return Response.json({ ...signedIn.dispositivo, downloadsSince: api.downloadsSince });
      }
      return pathname === "/me"
        ? Response.json(isOfBeto ? beto : ana)
        : new Response("Not Found", { status: 404 });
    },
  };
  return api;
}

/** Navegador falso: anota lo que se abre y hace de Usuario que responde en Google. */
function createFakeBrowser(api: ReturnType<typeof fakeApi>) {
  const lastQuery = () => new URL(browser.opened.at(-1) ?? "").searchParams;
  const browser = {
    opened: [] as string[],
    fails: false,
    open: async (url: string) => {
      if (browser.fails) throw new Error("No hay navegador");
      browser.opened.push(url);
    },
    /** Acepta en Google. Devuelve el enlace con el que la API llama a la app. */
    accept() {
      api.challenge = lastQuery().get("code_challenge") ?? undefined;
      return `rice-anime://login?code=${loginCode}&state=${lastQuery().get("state")}`;
    },
    fail: (error: string) => `rice-anime://login?error=${error}&state=${lastQuery().get("state")}`,
  };
  return browser;
}

function openSession(
  file: SecretFile,
  api: ReturnType<typeof fakeApi>,
  options: Partial<Parameters<typeof createSession>[0]> = {},
) {
  const states: SessionState[] = [];
  const browser = createFakeBrowser(api);
  const session = createSession({
    file,
    openBrowser: browser.open,
    api: createApiClient({ baseUrl: "https://api.test", fetch: api.fetch }),
    dispositivo: { ...thisDispositivo, id: async () => thisDispositivo.id, discard: () => {} },
    canReceiveLinks: true,
    onChange: (state) => states.push(state),
    ...options,
  });
  return { session, states, browser, settled: () => expect.poll(() => states.at(-1)) };
}

test("con un token guardado, lo envía a la API y entra con el Usuario", async () => {
  const api = fakeApi("t1");
  const { session, settled } = openSession(fakeStorage("t1"), api);

  expect(await session.getState()).toEqual({ status: "loading" });

  await settled().toEqual(signedIn);
  expect(await session.getState()).toEqual(signedIn);
  // Primero quién es: el id del Dispositivo depende del Usuario.
  expect(api.requests).toEqual(["GET /me Bearer t1", "PUT /dispositivo Bearer t1"]);
});

test("sin token guardado, queda sin sesión y no llama a la API", async () => {
  const api = fakeApi();
  const { session } = openSession(fakeStorage(), api);

  expect(await session.getState()).toEqual(signedOut);
  expect(api.requests).toEqual([]);
});

test("al iniciar sesión guarda el token, y al reabrir la app entra directo", async () => {
  const api = fakeApi("t1");
  const storage = fakeStorage();
  const first = openSession(storage, api);

  await first.session.start("t1");
  expect(await first.session.getState()).toEqual(signedIn);

  const second = openSession(storage, api);
  await second.session.getState();
  await second.settled().toEqual(signedIn);
});

test("cerrar sesión la revoca en la API y borra el token guardado", async () => {
  const api = fakeApi("t1");
  const storage = fakeStorage();
  const { session, states } = openSession(storage, api);
  await session.start("t1");

  await session.signOut();

  expect(api.valid.size).toBe(0);
  expect(storage.token).toBeNull();
  expect(states.at(-1)).toEqual(signedOut);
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
    expect(states.at(-1)).toEqual({ ...signedOut, revocationFailed: true });
  },
);

describe("con una sesión cerrada sin conexión", () => {
  /** Cierra la sesión de `token` sin conexión y la recupera. Deja la revocación pendiente. */
  async function signOutOffline(api: ReturnType<typeof fakeApi>, token = "t1") {
    const storage = fakeStorage();
    const opened = openSession(storage, api);
    await opened.session.start(token);
    api.failure = "offline";
    await opened.session.signOut();
    api.failure = undefined;
    return { ...opened, storage };
  }

  test("al reabrir la app la revoca, sin entrar con ella", async () => {
    const api = fakeApi("t1");
    const { storage } = await signOutOffline(api);
    expect(storage.closed).toEqual(["t1"]);
    api.requests.length = 0;

    const { session } = openSession(storage, api);

    expect(await session.getState()).toEqual(signedOut);
    await expect.poll(() => api.valid.size).toBe(0);
    await expect.poll(() => storage.text).toBeNull();
    expect(api.requests).toEqual(["DELETE /session Bearer t1"]);
  });

  test("sigue pendiente mientras la API no responda, por muchas veces que se reabra", async () => {
    const api = fakeApi("t1");
    const { storage } = await signOutOffline(api);
    api.failure = 500;
    api.requests.length = 0;

    for (const attempts of [1, 2]) {
      await openSession(storage, api).session.getState();
      await expect.poll(() => api.requests).toHaveLength(attempts);
    }

    expect(storage.closed).toEqual(["t1"]);
  });

  test("si en la API ya no existía, deja de intentarlo", async () => {
    const api = fakeApi("t1");
    const { storage } = await signOutOffline(api);
    api.valid.clear();

    await openSession(storage, api).session.getState();

    await expect.poll(() => storage.text).toBeNull();
  });

  test("un login nuevo entra con su sesión y revoca solo la anterior", async () => {
    const api = fakeApi("t1");
    const { session, browser, storage, settled } = await signOutOffline(api);

    await session.signIn();
    await session.receiveLink(browser.accept());

    await expect.poll(() => [...api.valid]).toEqual(["t-nuevo"]);
    await expect.poll(() => storage.closed).toEqual([]);
    await settled().toEqual(signedIn);
    expect(storage.token).toBe("t-nuevo");
  });

  test("varias sesiones pendientes se revocan todas", async () => {
    const api = fakeApi("t1", "t2");
    const { session, storage } = await signOutOffline(api);
    // La API acepta sesiones nuevas, pero todavía no puede revocar.
    api.revocable = false;
    await session.start("t2");
    await session.signOut();
    expect(api.valid.size).toBe(2);
    api.revocable = true;

    await openSession(storage, api).session.getState();

    await expect.poll(() => api.valid.size).toBe(0);
    await expect.poll(() => storage.text).toBeNull();
  });

  test("su token no sirve para volver a entrar", async () => {
    const api = fakeApi("t1");
    const { storage } = await signOutOffline(api);
    api.revocable = false;
    const { session, states } = openSession(storage, api);

    expect(await session.getState()).toEqual(signedOut);
    await session.start("t1");

    expect(storage.token).toBeNull();
    expect(states.map(({ status }) => status)).not.toContain("signed-in");
  });
});

describe("si el disco falla al cerrar sesión sin conexión", () => {
  async function signOutWithBrokenDisk(broken: "save" | "all") {
    const api = fakeApi("t1");
    const storage = fakeStorage();
    const opened = openSession(storage, api);
    await opened.session.start("t1");
    storage.broken = broken;
    api.failure = "offline";
    await opened.session.signOut();
    return { ...opened, api, storage };
  }

  test("borra el archivo, para que al reabrir no se entre con ese token", async () => {
    const { states, storage, api } = await signOutWithBrokenDisk("save");

    expect(states.at(-1)).toEqual({ ...signedOut, revocationFailed: true });
    expect(storage.text).toBeNull();
    const { session } = openSession(storage, api);
    expect(await session.getState()).toEqual(signedOut);
  });

  test("si tampoco deja borrar, no entra con él y lo vuelve a intentar", async () => {
    const { session, states, storage } = await signOutWithBrokenDisk("all");
    states.length = 0;
    await session.start("t1");
    expect(states).toEqual([]);

    storage.broken = undefined;
    await session.refresh();

    expect(storage.token).toBeNull();
    expect(storage.closed).toEqual(["t1"]);
  });

  test("con el token ya fuera del disco, conserva las que faltan por revocar", async () => {
    const api = fakeApi("t1", "t2");
    const storage = fakeStorage();
    storage.text = JSON.stringify({ token: null, closed: ["t1", "t2"] });
    const { fetch } = api;
    api.fetch = async (input, init) =>
      new Headers(init?.headers).get("authorization") === "Bearer t2"
        ? new Response("Error", { status: 500 })
        : fetch(input, init);
    storage.broken = "save";
    const { session } = openSession(storage, api);

    await session.getState();
    await session.refresh();

    expect(api.valid).toEqual(new Set(["t2"]));
    expect(storage.closed).toContain("t2");
  });
});

test.each([
  ["de una versión anterior", "un-token-suelto"],
  ["vacío", ""],
  ["con otra forma", '{"token":5,"closed":"t1"}'],
  ["con null", "null"],
])("un archivo de sesión %s lleva al login, y se puede volver a entrar", async (_case, text) => {
  const storage = fakeStorage();
  storage.text = text;
  const { session, states, browser } = openSession(storage, fakeApi("un-token-suelto"));

  expect(await session.getState()).toEqual(signedOut);

  await session.signIn();
  await session.receiveLink(browser.accept());
  expect(states.at(-1)).toEqual(signedIn);
  expect(storage.token).toBe("t-nuevo");
});

describe("comprobar la sesión con la app abierta", () => {
  async function openSignedIn() {
    const api = fakeApi("t1");
    const storage = fakeStorage();
    const opened = openSession(storage, api);
    await opened.session.start("t1");
    api.requests.length = 0;
    opened.states.length = 0;
    return { ...opened, api, storage };
  }

  test("si sigue abierta, gasta una sola petición y no vuelve a la carga", async () => {
    const { session, states, api } = await openSignedIn();

    await session.refresh();
    expect(session.needsRetry()).toBe(false);

    expect(api.requests).toEqual(["PUT /dispositivo Bearer t1"]);
    expect(states).toEqual([signedIn]);
  });

  test("si se revocó, vuelve al login y borra el token", async () => {
    const { session, states, api, storage } = await openSignedIn();
    api.valid.clear();

    await session.refresh();

    expect(states).toEqual([signedOut]);
    expect(storage.token).toBeNull();
  });

  test.each(["offline", 500] as const)(
    "si la API no responde (%s), conserva el inicio y lo dice; al volver, se recupera sola",
    async (failure) => {
      const { session, states, api, storage } = await openSignedIn();
      api.failure = failure;

      await session.refresh();
      expect(session.needsRetry()).toBe(true);
      expect(states).toEqual([{ ...signedIn, offline: true }]);
      expect(storage.token).toBe("t1");

      api.failure = undefined;
      await session.refresh();
      expect(session.needsRetry()).toBe(false);
      expect(states.at(-1)).toEqual(signedIn);
      expect(states.map(({ status }) => status)).not.toContain("loading");
    },
  );

  test("si la app abrió sin conexión, entra sola cuando vuelve", async () => {
    const api = fakeApi("t1");
    const { session, states, settled } = openSession(fakeStorage("t1"), api);
    api.failure = "offline";
    await session.getState();
    await settled().toEqual({ status: "unreachable" });

    await session.refresh();
    expect(session.needsRetry()).toBe(true);
    api.failure = undefined;
    await session.refresh();
    expect(session.needsRetry()).toBe(false);

    expect(states.map(({ status }) => status)).toEqual([
      "loading",
      "unreachable",
      "unreachable",
      "signed-in",
    ]);
  });

  test("una respuesta que llega después de cerrar sesión no la reabre", async () => {
    const { session, states } = await openSignedIn();

    await Promise.all([session.refresh(), session.signOut()]);

    expect(states.at(-1)).toEqual(signedOut);
  });

  test("mientras se cierra la sesión, comprobarla no dice que falta la conexión", async () => {
    const { session, states, api } = await openSignedIn();
    const { promise: held, resolve: release } = Promise.withResolvers<void>();
    api.hold = held;

    const signingOut = session.signOut();
    await expect.poll(() => api.requests).toContain("DELETE /session Bearer t1");
    api.hold = undefined;
    await session.refresh();
    release();
    await signingOut;

    expect(states).toEqual([signedOut]);
  });

  test("sin sesión no llama a la API, salvo para revocar lo pendiente", async () => {
    const { session, states, api } = await openSignedIn();
    api.revocable = false;
    await session.signOut();
    expect(states.at(-1)).toEqual({ ...signedOut, revocationFailed: true });
    await session.refresh();
    expect(session.needsRetry()).toBe(true);

    api.revocable = true;
    await session.refresh();
    expect(session.needsRetry()).toBe(false);
    expect(states.at(-1)).toEqual(signedOut);

    api.requests.length = 0;
    await session.refresh();
    expect(session.needsRetry()).toBe(false);
    expect(api.requests).toEqual([]);
  });
});

test("si la API responde 401 al abrir, borra el token y queda sin sesión", async () => {
  const storage = fakeStorage("revocado");
  const { session, settled } = openSession(storage, fakeApi());

  await session.getState();

  await settled().toEqual(signedOut);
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
  expect(states.at(-1)).toEqual(signedOut);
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
  expect(await session.getState()).toEqual(signedIn);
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
    expect(await session.getState()).toEqual(signedIn);
  },
);

test("iniciar sesión abre el navegador en la API con un state y un desafío PKCE nuevos", async () => {
  const { session, states, browser } = openSession(fakeStorage(), fakeApi());

  await session.signIn();
  await session.cancelSignIn();
  await session.signIn();

  expect(states.at(-1)).toEqual({ status: "signing-in" });
  const urls = browser.opened.map((url) => new URL(url));
  for (const url of urls) {
    expect(url.origin + url.pathname).toBe("https://api.test/desktop/login");
    expect([...url.searchParams.keys()].sort()).toEqual(["code_challenge", "state"]);
    expect(url.searchParams.get("state")).toMatch(/^[\w-]{43}$/);
    expect(url.searchParams.get("code_challenge")).toMatch(/^[\w-]{43}$/);
  }
  const values = urls.flatMap((url) => [...url.searchParams.values()]);
  expect(new Set(values).size).toBe(4);
});

test("con el enlace de vuelta canjea el código, guarda el token y entra", async () => {
  const api = fakeApi();
  const storage = fakeStorage();
  const { session, states, browser } = openSession(storage, api);
  await session.signIn();

  await session.receiveLink(browser.accept());

  expect(storage.token).toBe("t-nuevo");
  expect(states.at(-1)).toEqual(signedIn);
});

test("abrir el navegador otra vez repite el mismo intento, así que sirve cualquier pestaña", async () => {
  const { session, states, browser } = openSession(fakeStorage(), fakeApi());
  await session.signIn();
  await session.signIn();

  expect(browser.opened[1]).toBe(browser.opened[0]);
  await session.receiveLink(browser.accept());
  expect(states.at(-1)).toEqual(signedIn);
});

test.each([
  ["otro state", `rice-anime://login?code=${loginCode}&state=${"x".repeat(43)}`],
  ["un error con otro state", `rice-anime://login?error=cancelled&state=${"x".repeat(43)}`],
  ["sin state", `rice-anime://login?code=${loginCode}`],
  ["otra ruta", `rice-anime://otra?code=${loginCode}&state=${"x".repeat(43)}`],
  ["otro protocolo", `https://login?code=${loginCode}&state=${"x".repeat(43)}`],
  ["algo que no es un enlace", "rice-anime"],
])("rechaza %s sin llamar a la API, y sigue esperando el enlace bueno", async (_case, link) => {
  const api = fakeApi();
  const { session, states, browser } = openSession(fakeStorage(), api);
  await session.signIn();

  await session.receiveLink(link);

  expect(api.requests).toEqual([]);
  expect(await session.getState()).toEqual({ status: "signing-in" });
  await session.receiveLink(browser.accept());
  expect(states.at(-1)).toEqual(signedIn);
});

test.each(["cancelled", "failed", "not_configured"] as const)(
  "si el navegador vuelve con un error (%s), lo dice y deja reintentar",
  async (error) => {
    const { session, states, browser } = openSession(fakeStorage(), fakeApi());
    await session.signIn();

    await session.receiveLink(browser.fail(error));
    expect(states.at(-1)).toEqual({ ...signedOut, loginError: error });

    await session.signIn();
    await session.receiveLink(browser.accept());
    expect(states.at(-1)).toEqual(signedIn);
  },
);

test("si el código ya no sirve, lo dice y no guarda nada", async () => {
  const api = fakeApi();
  const storage = fakeStorage();
  const { session, states, browser } = openSession(storage, api);
  await session.signIn();
  const link = browser.accept();
  api.challenge = undefined;

  await session.receiveLink(link);

  expect(states.at(-1)).toEqual({ ...signedOut, loginError: "expired" });
  expect(storage.token).toBeNull();
});

test.each(["offline", 500] as const)(
  "si la API no responde al canjear el código (%s), lo dice",
  async (failure) => {
    const api = fakeApi();
    const { session, states, browser } = openSession(fakeStorage(), api);
    await session.signIn();
    api.failure = failure;

    await session.receiveLink(browser.accept());

    expect(states.at(-1)).toEqual({ ...signedOut, loginError: "unreachable" });
  },
);

test("si no se puede guardar el token, lo dice en vez de quedarse cargando", async () => {
  const storage = fakeStorage();
  storage.broken = "save";
  const { session, states, browser } = openSession(storage, fakeApi());
  await session.signIn();

  await session.receiveLink(browser.accept());

  expect(states.at(-1)).toEqual({ ...signedOut, loginError: "failed" });
});

test("si no se puede abrir el navegador, lo dice", async () => {
  const { session, states, browser } = openSession(fakeStorage(), fakeApi());
  browser.fails = true;

  await session.signIn();

  expect(states.at(-1)).toEqual({ ...signedOut, loginError: "no_browser" });
});

test("si el enlace no puede volver a esta app, lo dice sin mandar al Usuario al navegador", async () => {
  const { session, states, browser } = openSession(fakeStorage(), fakeApi(), {
    canReceiveLinks: false,
  });

  await session.signIn();

  expect(browser.opened).toEqual([]);
  expect(states).toEqual([{ ...signedOut, loginError: "links_unsupported" }]);
});

test("cancelar vuelve al login, y el enlace que llegue después no inicia sesión", async () => {
  const api = fakeApi();
  const { session, states, browser } = openSession(fakeStorage(), api);
  await session.signIn();

  await session.cancelSignIn();
  expect(states.at(-1)).toEqual(signedOut);

  await session.receiveLink(browser.accept());
  expect(states.at(-1)).toEqual({ ...signedOut, loginError: "stale" });
  expect(api.requests).toEqual([]);
});

test("si el enlace es el que abre la app, explica que ese login ya no sirve", async () => {
  const api = fakeApi();
  const { session } = openSession(fakeStorage(), api);

  await session.receiveLink(`rice-anime://login?code=${loginCode}&state=${"x".repeat(43)}`);

  expect(await session.getState()).toEqual({ ...signedOut, loginError: "stale" });
  expect(api.requests).toEqual([]);
});

test("con sesión, un enlace de login no cambia nada", async () => {
  const api = fakeApi("t1");
  const storage = fakeStorage();
  const { session, browser } = openSession(storage, api);
  await session.signIn();
  const link = browser.accept();
  await session.receiveLink(link);

  await session.receiveLink(link);
  await session.signIn();

  expect(await session.getState()).toEqual(signedIn);
  expect(storage.token).toBe("t-nuevo");
  expect(browser.opened).toHaveLength(1);
});

test("desde que se sabe quién entró, toda petición con sesión envía el id del Dispositivo", async () => {
  const api = fakeApi("t1");
  const { session } = openSession(fakeStorage(), api);

  await session.start("t1");
  await session.request("/otra-ruta");
  // La de cerrarla no: puede ser de alguien que entró antes.
  await session.signOut();

  const { id } = thisDispositivo;
  expect(api.requests.map((request) => request.split(" Bearer")[0])).toEqual([
    "GET /me",
    "PUT /dispositivo",
    "GET /otra-ruta",
    "DELETE /session",
  ]);
  expect(api.dispositivoIds).toEqual([null, id, id, null]);
});

test("si no se pudo registrar el Dispositivo, conserva la sesión y permite reintentar", async () => {
  const api = fakeApi("t1");
  const storage = fakeStorage();
  let broken = true;
  const { session, states } = openSession(storage, api, {
    api: createApiClient({
      baseUrl: "https://api.test",
      fetch: async (input, init) =>
        broken && init?.method === "PUT"
          ? new Response("Error", { status: 500 })
          : api.fetch(input, init),
    }),
  });

  await session.start("t1");
  expect(states.at(-1)).toEqual({ status: "unreachable" });
  expect(storage.token).toBe("t1");

  broken = false;
  await session.retry();
  expect(states.at(-1)).toEqual(signedIn);
});

describe("Esta PC descarga episodios", () => {
  test("se activa y se desactiva en la API, y cambia el Dispositivo de la sesión", async () => {
    const api = fakeApi("t1");
    const { session, states } = openSession(fakeStorage(), api);
    await session.start("t1");

    expect(await session.setDownloads(true)).toBe(true);
    expect(states.at(-1)).toEqual(downloading);
    expect(await session.setDownloads(false)).toBe(true);
    expect(states.at(-1)).toEqual(signedIn);
    // Nada más: la Carpeta raíz no viaja a la API.
    expect(api.downloadsRequests).toEqual([{ enabled: true }, { enabled: false }]);
  });

  test("si la API falla lo dice, no cambia nada y nota que no hay conexión", async () => {
    const api = fakeApi("t1");
    const { session, settled } = openSession(fakeStorage(), api);
    await session.start("t1");
    api.failure = "offline";

    expect(await session.setDownloads(true)).toBe(false);

    await settled().toEqual({ ...signedIn, offline: true });
  });

  test("una comprobación que empezó antes no deshace el cambio", async () => {
    const api = fakeApi("t1");
    const { session, states } = openSession(fakeStorage(), api);
    await session.start("t1");
    const { promise, resolve } = Promise.withResolvers<void>();
    api.hold = promise;
    const refreshed = session.refresh();
    await expect.poll(() => api.requests).toHaveLength(3);
    api.hold = undefined;
    await session.setDownloads(true);
    resolve();

    await refreshed;

    expect(states.at(-1)).toEqual(downloading);
  });

  test("si la sesión se cierra durante la espera, sigue cerrada", async () => {
    const api = fakeApi("t1");
    const { session, states } = openSession(fakeStorage(), api);
    await session.start("t1");
    api.valid.clear();

    expect(await session.setDownloads(true)).toBe(false);

    expect(states.at(-1)).toEqual(signedOut);
  });
});

describe("al desvincular este Dispositivo desde otro", () => {
  /** El primero, el segundo... que tiene aquí un Usuario. */
  const idOf = (count: number) => `0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f100${count}`;

  /** El id de cada Usuario en esta instalación, en memoria. */
  function fakeDispositivo() {
    const counts = new Map<string, number>();
    const id = (usuarioId: string) => idOf(counts.get(usuarioId) ?? 1);
    const discarded: string[] = [];
    return {
      ...thisDispositivo,
      discarded,
      current: id,
      id: async (usuarioId: string) => id(usuarioId),
      discard: (usuarioId: string, unlinked: string) => {
        if (unlinked !== id(usuarioId)) return;
        discarded.push(unlinked);
        counts.set(usuarioId, (counts.get(usuarioId) ?? 1) + 1);
      },
    };
  }

  /** Otro Dispositivo desvincula el que tiene ese id. */
  function unlink(api: ReturnType<typeof fakeApi>, id: string, token: string) {
    api.unlinked.add(id);
    api.valid.delete(token);
    api.revoked.add(token);
  }

  async function openUnlinked() {
    const api = fakeApi("t1");
    const storage = fakeStorage();
    const dispositivo = fakeDispositivo();
    const opened = openSession(storage, api, { dispositivo });
    await opened.session.start("t1");
    unlink(api, idOf(1), "t1");
    return { ...opened, api, storage, dispositivo };
  }

  test("en la siguiente petición descarta el id, vuelve al login y dice por qué", async () => {
    const { session, states, storage, dispositivo } = await openUnlinked();

    // Varias a la vez, como en cada Sincronización.
    await Promise.all([session.refresh(), session.request("/descargas"), session.request("/me")]);

    expect(states.at(-1)).toEqual({ ...signedOut, unlinked: true });
    expect(states.filter(({ status }) => status === "signed-out")).toHaveLength(1);
    expect(storage.token).toBeNull();
    expect(dispositivo.discarded).toEqual([idOf(1)]);
  });

  test("también al abrir la app, y al volver a entrar es un Dispositivo nuevo", async () => {
    const { api, storage, dispositivo } = await openUnlinked();
    const { session, settled, browser } = openSession(storage, api, { dispositivo });

    await session.getState();
    await settled().toEqual({ ...signedOut, unlinked: true });

    await session.signIn();
    await session.receiveLink(browser.accept());
    await settled().toMatchObject({ status: "signed-in", dispositivo: { id: idOf(2) } });
  });

  test("el de otro Usuario que comparte la computadora sigue siendo el mismo", async () => {
    const { session, states, api, dispositivo } = await openUnlinked();
    await session.refresh();
    expect(dispositivo.current(ana.id)).toBe(idOf(2));

    api.valid.add("t-beto");
    api.ofBeto.add("t-beto");
    await session.start("t-beto");

    expect(states.at(-1)).toMatchObject({ usuario: beto, dispositivo: { id: idOf(1) } });
  });

  test("una petición atrasada con el id anterior no saca de la sesión nueva", async () => {
    const api = fakeApi("t1");
    const dispositivo = fakeDispositivo();
    const { session, states } = openSession(fakeStorage(), api, { dispositivo });
    await session.start("t1");
    // La API ya sabe que se desvinculó, pero esta sesión es posterior.
    api.unlinked.add(idOf(1));
    const { promise, resolve } = Promise.withResolvers<void>();
    api.hold = promise;
    const late = session.request("/me");
    await expect.poll(() => api.requests).toHaveLength(3);
    api.hold = undefined;
    await session.refresh();
    expect(states.at(-1)).toMatchObject({ dispositivo: { id: idOf(2) } });

    resolve();

    expect((await late).status).toBe(200);
    expect(states.map(({ status }) => status)).not.toContain("signed-out");
    expect(dispositivo.discarded).toEqual([idOf(1)]);
  });

  test("al volver a entrar es un Dispositivo nuevo, y el aviso ya no sale", async () => {
    const { session, states, browser, api, dispositivo } = await openUnlinked();
    await session.refresh();
    api.dispositivoIds.length = 0;

    await session.signIn();
    await session.cancelSignIn();
    expect(states.at(-1)).toEqual(signedOut);
    await session.signIn();
    await session.receiveLink(browser.accept());

    expect(states.at(-1)).toMatchObject({ status: "signed-in", dispositivo: { id: idOf(2) } });
    expect(new Set(api.dispositivoIds.filter(Boolean))).toEqual(new Set([idOf(2)]));
    expect(dispositivo.discarded).toEqual([idOf(1)]);
  });

  test("si no se enteró hasta volver a entrar, entra a la primera con un id nuevo", async () => {
    const api = fakeApi("t1");
    const dispositivo = fakeDispositivo();
    const { session, states } = openSession(fakeStorage(), api, { dispositivo });
    // Cerró la sesión antes de que lo desvincularan.
    api.unlinked.add(idOf(1));

    await session.start("t1");

    expect(states.map(({ status }) => status)).toEqual(["loading", "signed-in"]);
    expect(states.at(-1)).toMatchObject({ dispositivo: { id: idOf(2) } });
    expect(dispositivo.discarded).toEqual([idOf(1)]);
  });

  test("una respuesta de antes, que llega con la sesión nueva abierta, no la cierra", async () => {
    const { session, states, browser, api, dispositivo } = await openUnlinked();
    const { promise, resolve } = Promise.withResolvers<void>();
    api.hold = promise;
    const late = session.request("/descargas");
    await expect.poll(() => api.requests.at(-1)).toContain("/descargas");
    api.hold = undefined;
    await session.refresh();
    await session.signIn();
    await session.receiveLink(browser.accept());

    resolve();
    expect((await late).status).toBe(401);

    expect(states.at(-1)).toMatchObject({ status: "signed-in" });
    expect(dispositivo.discarded).toEqual([idOf(1)]);
  });

  test("una sesión que solo caducó conserva el id", async () => {
    const api = fakeApi("t1");
    const dispositivo = fakeDispositivo();
    const { session, states } = openSession(fakeStorage(), api, { dispositivo });
    await session.start("t1");
    api.valid.clear();

    await session.refresh();

    expect(states.at(-1)).toEqual(signedOut);
    expect(dispositivo.discarded).toEqual([]);
  });
});
