import { createHash, randomBytes } from "node:crypto";
import type { Usuario } from "@rice-anime/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { account, session } from "./db/schema.ts";
import { createTestApi } from "./testing.ts";
import { createBrowser, createFakeGoogle, type GoogleProfile, linkIn } from "./testing-login.ts";

const google = { clientId: "cliente-de-prueba", clientSecret: "secreto-de-prueba" };
const random = () => randomBytes(32).toString("base64url");

/** Los datos de Ana en Google; cada test puede cambiarlos. */
let profile: GoogleProfile;

beforeEach(() => {
  profile = { name: "Ana", picture: "https://lh3.googleusercontent.com/ana" };
  vi.stubGlobal("fetch", (input: Request) => createFakeGoogle(google.clientId, profile)(input));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

type TestApi = Awaited<ReturnType<typeof createTestApi>>;

const browserFor = ({ app }: TestApi) => createBrowser((path, init) => app.request(path, init));

const locationOf = (response: Response) => new URL(response.headers.get("location") ?? "");

/** El enlace con el que esa página abre la app. */
const appLink = async (response: Response) => new URL(linkIn(await response.text()));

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
  const browser = browserFor(api);
  const toGoogle = locationOf(await browser.open(attempt.loginUrl));
  const back = await browser.open(
    `/api/auth/callback/google?${answer}&state=${toGoogle.searchParams.get("state")}`,
  );
  const link = await appLink(await browser.open(back.headers.get("location") ?? ""));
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

test("cada login trae el nombre y la foto que el Usuario tiene ahora en Google", async () => {
  const api = await createTestApi({ google });
  const signIn = async () => {
    const { code, verifier } = await logIn(api);
    const { token } = (await (await exchange(api, code, verifier)).json()) as { token: string };
    return (await (await api.requestAs(token, "/me")).json()) as Usuario;
  };
  const first = await signIn();

  profile = { name: "Ana María", picture: "https://lh3.googleusercontent.com/otra" };

  expect(await signIn()).toEqual({
    ...first,
    name: "Ana María",
    photoUrl: "https://lh3.googleusercontent.com/otra",
  });

  profile = { name: "Ana María" };
  expect((await signIn()).photoUrl).toBeNull();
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

  const link = await appLink(await browserFor(api).open(loginUrl));

  expect(Object.fromEntries(link.searchParams)).toEqual({ state, error: "failed" });
  expect(api.errors).not.toEqual([]);
});

test("sin credenciales de Google, la app se entera de que faltan", async () => {
  const api = await createTestApi();
  const { state, loginUrl } = createAttempt();

  const link = await appLink(await browserFor(api).open(loginUrl));

  expect(Object.fromEntries(link.searchParams)).toEqual({ state, error: "not_configured" });
});

test("al terminar, la pestaña abre la app y dice que ya se puede cerrar; recargarla no la abre otra vez", async () => {
  const api = await createTestApi({ google });
  const { browser } = await logIn(api);
  const { loginUrl } = createAttempt();
  const failed = await browserFor(await createTestApi()).open(loginUrl);
  expect(failed.status).toBe(200);
  expect(await failed.text()).toContain("No se inició la sesión");

  const attempt = createAttempt();
  const toGoogle = locationOf(await browser.open(attempt.loginUrl));
  const back = await browser.open(
    `/api/auth/callback/google?code=otro&state=${toGoogle.searchParams.get("state")}`,
  );
  const page = await browser.open(back.headers.get("location") ?? "");
  // Lleva el código: no se guarda, y solo corre lo suyo.
  expect(page.headers.get("cache-control")).toBe("no-store");
  expect(page.headers.get("content-security-policy")).toContain("default-src 'none'");
  const html = await page.text();
  expect(html).toContain("Ya puedes cerrar esta pestaña.");
  const [, done = ""] = /replaceState\(null, "", "([^"]+)"\)/.exec(html) ?? [];
  const reloaded = await (await browser.open(done)).text();
  expect(reloaded).toContain("Ya puedes cerrar esta pestaña.");
  expect(linkIn(reloaded)).toBe("");
});

test("sin un state conocido, el navegador lo explica y no abre la app", async () => {
  const api = await createTestApi({ google });
  const browser = browserFor(api);

  const back = await browser.open("/api/auth/callback/google?code=x&state=inventado");
  const pages = [
    await browser.open(back.headers.get("location") ?? ""),
    await browser.open("/desktop/login"),
    await browser.open("/desktop/login?state=corto&code_challenge=corto"),
    await browser.open("/desktop/callback"),
  ];

  for (const page of pages) {
    expect(page.status).toBe(400);
    const html = await page.text();
    expect(html).toContain("Vuelve a rice-anime");
    // Con la fuente de la app, que va en la página: no se pide a ningún sitio.
    expect(html).toContain('body { font-family: "Geist Mono"');
    expect(html).not.toMatch(/https?:/);
  }
});

test("terminar el login sin haber pasado por Google no da un código", async () => {
  const api = await createTestApi({ google });
  const { state, loginUrl } = createAttempt();

  const link = await appLink(
    await browserFor(api).open(loginUrl.replace("/desktop/login", "/desktop/callback")),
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
