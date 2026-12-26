import { inspect } from "node:util";
import { expect, test } from "vitest";
import { createTestApi } from "./testing.ts";

test("devuelve el nombre, el correo y la foto del Usuario de la sesión", async () => {
  const api = await createTestApi();
  const { token, userId } = await api.seedSession({
    name: "Ana",
    email: "ana@example.com",
    photoUrl: "https://lh3.googleusercontent.com/ana",
  });

  const response = await api.requestAs(token, "/me");

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    id: userId,
    name: "Ana",
    email: "ana@example.com",
    photoUrl: "https://lh3.googleusercontent.com/ana",
  });
});

test("responde 401 sin token, con uno desconocido y con una sesión expirada", async () => {
  const api = await createTestApi();
  const expired = await api.seedSession({ expiresAt: new Date(Date.now() - 1000) });

  expect((await api.app.request("/me")).status).toBe(401);
  expect((await api.requestAs("desconocido", "/me")).status).toBe(401);
  expect((await api.requestAs(expired.token, "/me")).status).toBe(401);
});

test("cerrar sesión revoca esa sesión y ninguna otra", async () => {
  const api = await createTestApi();
  const here = await api.seedSession({ email: "ana@example.com" });
  const elsewhere = await api.seedSession({ email: "ana@example.com" });

  const response = await api.requestAs(here.token, "/session", { method: "DELETE" });

  expect(response.status).toBe(204);
  expect((await api.requestAs(here.token, "/me")).status).toBe(401);
  expect((await api.requestAs(elsewhere.token, "/me")).status).toBe(200);
});

test("cerrar sesión sin una sesión válida responde 401", async () => {
  const api = await createTestApi();

  const response = await api.app.request("/session", { method: "DELETE" });

  expect(response.status).toBe(401);
});

test("si la base falla responde 500 y no 401, y no registra el token", async () => {
  const api = await createTestApi();
  const { token } = await api.seedSession();
  api.db.$client.close();

  expect((await api.requestAs(token, "/me")).status).toBe(500);
  expect((await api.requestAs(token, "/session", { method: "DELETE" })).status).toBe(500);
  expect(inspect(api.errors, { depth: null })).toContain("CLIENT_CLOSED");
  expect(inspect(api.errors, { depth: null })).not.toContain(token);
});
