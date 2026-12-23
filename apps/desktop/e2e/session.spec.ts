import { readFileSync } from "node:fs";
import type { RequestListener } from "node:http";
import { hostname } from "node:os";
import { json } from "node:stream/consumers";
import { expect, type Page } from "@playwright/test";
import { test } from "./fixtures.ts";

const token = "token-de-prueba";

/** API falsa con una sola sesión válida, la de `token`. */
function fakeApi() {
  const api = {
    valid: true,
    /** Ids de Dispositivo que llegaron en las peticiones con sesión. */
    dispositivoIds: new Set<unknown>(),
    listener: (async (request, response) => {
      response.setHeader("content-type", "application/json");
      if (request.url === "/health") return response.end('{"status":"ok"}');
      if (!api.valid || request.headers.authorization !== `Bearer ${token}`) {
        response.statusCode = 401;
        return response.end("{}");
      }
      const id = request.headers["x-dispositivo-id"];
      api.dispositivoIds.add(id);
      if (request.method === "PUT" && request.url === "/dispositivo") {
        const now = new Date().toISOString();
        const registration = (await json(request)) as object;
        return response.end(
          JSON.stringify({ id, ...registration, linkedAt: now, lastSeenAt: now }),
        );
      }
      if (request.method === "DELETE" && request.url === "/session") {
        api.valid = false;
        response.statusCode = 204;
        return response.end();
      }
      response.end(
        JSON.stringify({ id: "u1", name: "Ana Pérez", email: "ana@example.com", photoUrl: null }),
      );
    }) satisfies RequestListener,
  };
  return api;
}

const greeting = (window: Page) => window.getByRole("heading", { name: "Hola, Ana Pérez" });
const loginButton = (window: Page) =>
  window.getByRole("button", { name: "Iniciar sesión con Google" });

test("con una sesión guardada abre en el inicio, y al cerrarla vuelve al login", async ({
  openApp,
  startApi,
}, testInfo) => {
  const api = fakeApi();
  const apiUrl = await startApi(api.listener);
  const first = await openApp(apiUrl, { sessionToken: token });
  const firstWindow = await first.firstWindow();
  await expect(greeting(firstWindow)).toBeVisible();

  const protection = await firstWindow.evaluate(() =>
    (
      window as unknown as { riceAnime: { getTokenProtection(): Promise<string> } }
    ).riceAnime.getTokenProtection(),
  );
  test.skip(protection === "not-stored", "Este sistema no ofrece cifrado: la sesión no se guarda");
  expect(readFileSync(testInfo.outputPath("user-data", "session.bin"), "latin1")).not.toContain(
    token,
  );
  await first.close();

  const second = await openApp(apiUrl);
  const window = await second.firstWindow();
  await expect(greeting(window)).toBeVisible();
  await expect(window.getByText("ana@example.com")).toBeVisible();
  await window.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(loginButton(window)).toBeVisible();
  expect(api.valid).toBe(false);
  await second.close();

  await expect(loginButton(await (await openApp(apiUrl)).firstWindow())).toBeVisible();
});

test("el inicio muestra este Dispositivo, con el mismo id aunque se cierre sesión y se reabra", async ({
  openApp,
  startApi,
}) => {
  const api = fakeApi();
  const apiUrl = await startApi(api.listener);
  const first = await openApp(apiUrl, { sessionToken: token });
  const firstWindow = await first.firstWindow();

  const card = firstWindow.getByRole("region", { name: "Este Dispositivo" });
  await expect(card).toContainText(hostname().replace(/\.local$/, ""));
  await expect(card).toContainText(/Sistema(Windows 1[01]|macOS [\d.]+|Linux)/);
  await expect(card).toContainText("VinculadoHoy");
  await expect(card).toContainText("Última vez vistoAhora");
  await firstWindow.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(loginButton(firstWindow)).toBeVisible();
  await first.close();

  api.valid = true;
  await expect(
    greeting(await (await openApp(apiUrl, { sessionToken: token })).firstWindow()),
  ).toBeVisible();
  expect(api.dispositivoIds.size).toBe(1);
  expect([...api.dispositivoIds][0]).toMatch(/^[0-9a-f-]{36}$/);
});

test("si la API responde 401, vuelve al login", async ({ openApp, startApi }) => {
  const api = fakeApi();
  api.valid = false;

  const window = await (
    await openApp(await startApi(api.listener), { sessionToken: token })
  ).firstWindow();

  await expect(loginButton(window)).toBeVisible();
});

test("muestra Skeletons mientras carga el Usuario, y deja reintentar si la API falla", async ({
  openApp,
  startApi,
}) => {
  const api = fakeApi();
  let broken = true;
  let hold: Promise<void> | undefined;
  const apiUrl = await startApi(async (request, response) => {
    await hold;
    if (!broken) return api.listener(request, response);
    response.statusCode = 500;
    response.end();
  });
  const window = await (await openApp(apiUrl, { sessionToken: token })).firstWindow();
  await expect(window.getByText("No se pudo conectar con la API.")).toBeVisible();

  const { promise, resolve: release } = Promise.withResolvers<void>();
  hold = promise;
  broken = false;
  await window.getByRole("button", { name: "Reintentar" }).click();

  await expect(window.locator("[aria-busy=true]")).toBeVisible();
  await expect(window.getByRole("status")).toHaveText("Cargando tu cuenta");
  release();
  await expect(greeting(window)).toBeVisible();
});
