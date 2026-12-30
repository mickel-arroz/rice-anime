import { createHash } from "node:crypto";
import { expect } from "vitest";
import type { SessionState } from "../shared/ipc.ts";
import { createApiClient } from "./api-client.ts";
import { createSession } from "./session.ts";
import type { SecretFile } from "./token-storage.ts";

export const ana = { id: "u1", name: "Ana", email: "ana@example.com", photoUrl: null };
export const beto = { id: "u2", name: "Beto", email: "beto@example.com", photoUrl: null };
export const thisDispositivo = {
  id: "0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0001",
  name: "PC-DE-ANA",
  os: "Windows 11",
};
export const dates = {
  linkedAt: "2026-01-01T00:00:00.000Z",
  lastSeenAt: "2026-01-02T00:00:00.000Z",
  downloadsSince: null,
};
export const signedIn = {
  status: "signed-in",
  usuario: ana,
  dispositivo: { ...thisDispositivo, ...dates },
  offline: false,
};
export const since = "2026-01-03T00:00:00.000Z";
export const downloading = {
  ...signedIn,
  dispositivo: { ...signedIn.dispositivo, downloadsSince: since },
};
export const signedOut = {
  status: "signed-out",
  revocationFailed: false,
  loginError: null,
  unlinked: false,
};

/** Archivo cifrado falso: conserva las sesiones entre "aperturas" de la app. */
export function fakeStorage(token: string | null = null) {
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

export const loginCode = "c".repeat(43);

/** API falsa con el contrato real: cada token válido es una sesión de Ana, salvo los de `ofBeto`. */
export function fakeApi(...validTokens: string[]) {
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
    /** Los Sitios activos que da al registrarse. Sin ellos no dice nada, como la API anterior. */
    sitiosActivos: undefined as unknown,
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
        const { sitiosActivos } = api;
        return Response.json({
          ...{ id, ...(await request.json()), ...dates, downloadsSince },
          ...{ sitiosActivos },
        });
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

/** Una sesión con la API falsa. El segundo intento va enseguida; los tests que lo miran ponen su tiempo de verdad. */
export function openSession(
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
    secondTryMs: 0,
    onChange: (state) => states.push(state),
    ...options,
  });
  return { session, states, browser, settled: () => expect.poll(() => states.at(-1)) };
}
