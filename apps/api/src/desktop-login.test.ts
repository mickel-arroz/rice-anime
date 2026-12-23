import { createHash, randomBytes } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { account, session } from "./db/schema.ts";
import { createTestApi } from "./testing.ts";

const google = { clientId: "cliente-de-prueba", clientSecret: "secreto-de-prueba" };
const random = () => randomBytes(32).toString("base64url");

/** Google falso: solo su ruta de tokens, la única a la que llama la API. */
async function fakeGoogle(input: string | URL | Request) {
  const url = new Request(input).url;
  if (url !== "https://oauth2.googleapis.com/token") throw new Error(`Petición a ${url}`);
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: "https://accounts.google.com",
    aud: google.clientId,
    sub: "google-ana",
    email: "ana@example.com",
    email_verified: true,
    name: "Ana",
    picture: "https://lh3.googleusercontent.com/ana",
    iat: now,
    exp: now + 3600,
  };
  return Response.json({
    access_token: "token-de-google",
    id_token: `${encode({ alg: "RS256", kid: "k1" })}.${encode(claims)}.firma`,
    token_type: "Bearer",
    expires_in: 3600,
    scope: "openid email profile",
  });
}

beforeEach(() => {
  vi.stubGlobal("fetch", fakeGoogle);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

type TestApi = Awaited<ReturnType<typeof createTestApi>>;

/** Navegador del sistema: conserva las cookies entre las páginas de la API. */
function createBrowser({ app }: TestApi) {
  const cookies = new Map<string, string>();
  return {
    cookies,
    async open(url: string) {
      const { pathname, search } = new URL(url, "http://api.test");
      const cookie = [...cookies].map(([name, value]) => `${name}=${value}`).join("; ");
      const response = await app.request(pathname + search, { headers: { cookie } });
      for (const header of response.headers.getSetCookie()) {
        const [, name = "", value = ""] = /^([^=]+)=([^;]*)/.exec(header) ?? [];
        if (/max-age=0/i.test(header)) cookies.delete(name);
        else cookies.set(name, value);
      }
      return response;
    },
  };
}

const locationOf = (response: Response) => new URL(response.headers.get("location") ?? "");

/** Lo que hace la app antes de abrir el navegador. */
function createAttempt() {
  const verifier = random();
  const state = random();
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, state, loginUrl: `/desktop/login?state=${state}&code_challenge=${challenge}` };
}

/** Recorre el login y responde en Google con `answer`. Devuelve el enlace que recibe la app. */
async function logIn(api: TestApi, answer = "code=codigo-de-google") {
  const attempt = createAttempt();
  const browser = createBrowser(api);
  const toGoogle = locationOf(await browser.open(attempt.loginUrl));
  const back = await browser.open(
    `/api/auth/callback/google?${answer}&state=${toGoogle.searchParams.get("state")}`,
  );
  const response = await browser.open(back.headers.get("location") ?? "");
  const link = locationOf(response);
  return { ...attempt, browser, toGoogle, link, code: link.searchParams.get("code") ?? "" };
}

const exchange = (api: TestApi, code: string, verifier: string) =>
  api.app.request("/desktop/token", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code, code_verifier: verifier }),
  });

test("entra con Google y canjea el código por una sesión del Usuario", async () => {
  const api = await createTestApi({ google });

  const { link, state, code, verifier } = await logIn(api);
  expect(link.href).toMatch(/^rice-anime:\/\/login\?/);
  expect(link.searchParams.get("state")).toBe(state);

  const response = await exchange(api, code, verifier);
  expect(response.status).toBe(200);
  expect(api.errors).toEqual([]);
  const { token } = (await response.json()) as { token: string };
  expect(await (await api.requestAs(token, "/me")).json()).toMatchObject({
    name: "Ana",
    email: "ana@example.com",
    photoUrl: "https://lh3.googleusercontent.com/ana",
  });
});

test("a Google solo le pide nombre, correo y foto", async () => {
  const api = await createTestApi({ google });

  const { toGoogle } = await logIn(api);

  expect(toGoogle.origin).toBe("https://accounts.google.com");
  expect(toGoogle.searchParams.get("scope")?.split(" ").sort()).toEqual([
    "email",
    "openid",
    "profile",
  ]);
  expect(toGoogle.searchParams.get("redirect_uri")).toBe(
    "http://api.test/api/auth/callback/google",
  );
  expect(toGoogle.searchParams.has("include_granted_scopes")).toBe(false);
});

test("no deja una sesión en el navegador ni los tokens de Google legibles", async () => {
  const api = await createTestApi({ google });

  const { browser } = await logIn(api);

  expect([...browser.cookies.keys()].filter((name) => name.includes("session"))).toEqual([]);
  expect(await api.db.select().from(session)).toEqual([]);
  const [row] = await api.db.select().from(account);
  expect(row?.accessToken).toBeTruthy();
  expect(row?.accessToken).not.toContain("token-de-google");
});

test("un código ya usado no sirve, tampoco si se canjea a la vez", async () => {
  const api = await createTestApi({ google });
  const { code, verifier } = await logIn(api);

  const responses = await Promise.all([1, 2, 3].map(() => exchange(api, code, verifier)));

  expect(responses.map(({ status }) => status).sort()).toEqual([200, 400, 400]);
  expect((await exchange(api, code, verifier)).status).toBe(400);
  expect(await api.db.select().from(session)).toHaveLength(1);
});

test("el código expira a los 60 segundos", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const api = await createTestApi({ google });
  const inTime = await logIn(api);
  vi.setSystemTime(Date.now() + 59_000);
  expect((await exchange(api, inTime.code, inTime.verifier)).status).toBe(200);

  const late = await logIn(api);
  vi.setSystemTime(Date.now() + 60_000);
  expect((await exchange(api, late.code, late.verifier)).status).toBe(400);
});

test("con un verificador incorrecto falla, y el código queda gastado", async () => {
  const api = await createTestApi({ google });
  const { code, verifier } = await logIn(api);

  expect((await exchange(api, code, random())).status).toBe(400);
  expect((await exchange(api, code, verifier)).status).toBe(400);
  expect(await api.db.select().from(session)).toEqual([]);
});

test.each(["", "[]", '{"code":"corto","code_verifier":"corto"}'])(
  "un canje mal formado responde 400 (%s)",
  async (body) => {
    const api = await createTestApi({ google });

    const response = await api.app.request("/desktop/token", { method: "POST", body });

    expect(response.status).toBe(400);
  },
);

test("si el Usuario cancela en Google, la app se entera", async () => {
  const api = await createTestApi({ google });

  const { link, state } = await logIn(api, "error=access_denied");

  expect(Object.fromEntries(link.searchParams)).toEqual({ state, error: "cancelled" });
});

test("si Google falla, la app se entera sin recibir el detalle", async () => {
  const api = await createTestApi({ google });

  const { link, state } = await logIn(api, "error=server_error");

  expect(Object.fromEntries(link.searchParams)).toEqual({ state, error: "failed" });
});

test("si la base falla durante el login, la app se entera", async () => {
  const api = await createTestApi({ google });
  const { state, loginUrl } = createAttempt();
  api.db.$client.close();

  const link = locationOf(await createBrowser(api).open(loginUrl));

  expect(Object.fromEntries(link.searchParams)).toEqual({ state, error: "failed" });
  expect(api.errors).not.toEqual([]);
});

test("sin credenciales de Google, la app se entera de que faltan", async () => {
  const api = await createTestApi();
  const { state, loginUrl } = createAttempt();

  const link = locationOf(await createBrowser(api).open(loginUrl));

  expect(Object.fromEntries(link.searchParams)).toEqual({ state, error: "not_configured" });
});

test("sin un state conocido, el navegador lo explica y no abre la app", async () => {
  const api = await createTestApi({ google });
  const browser = createBrowser(api);

  const back = await browser.open("/api/auth/callback/google?code=x&state=inventado");
  const pages = [
    await browser.open(back.headers.get("location") ?? ""),
    await browser.open("/desktop/login"),
    await browser.open("/desktop/login?state=corto&code_challenge=corto"),
    await browser.open("/desktop/callback"),
  ];

  for (const page of pages) {
    expect(page.status).toBe(400);
    expect(await page.text()).toContain("Vuelve a rice-anime");
  }
});

test("terminar el login sin haber pasado por Google no da un código", async () => {
  const api = await createTestApi({ google });
  const { state, loginUrl } = createAttempt();

  const link = locationOf(
    await createBrowser(api).open(loginUrl.replace("/desktop/login", "/desktop/callback")),
  );

  expect(Object.fromEntries(link.searchParams)).toEqual({ state, error: "failed" });
});

test("de Better Auth solo se expone el regreso de Google", async () => {
  const api = await createTestApi({ google });
  const { token } = await api.seedSession();

  for (const [method, path] of [
    ["GET", "/api/auth/get-session"],
    ["GET", "/api/auth/list-sessions"],
    ["POST", "/api/auth/sign-out"],
    ["POST", "/api/auth/sign-in/social"],
    ["POST", "/api/auth/update-user"],
  ] as const) {
    expect((await api.requestAs(token, path, { method })).status, path).toBe(404);
  }
});
