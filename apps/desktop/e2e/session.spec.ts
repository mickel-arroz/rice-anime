import { existsSync, readFileSync } from "node:fs";
import type { RequestListener } from "node:http";
import { hostname } from "node:os";
import { json } from "node:stream/consumers";
import { expect } from "@playwright/test";
import type { DesktopRequests } from "../src/shared/ipc.ts";
import {
  accountItem,
  focusLater,
  home,
  killApp,
  loginButton,
  openAccountMenu,
  test,
} from "./fixtures.ts";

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
      // Al preguntar de quién es la sesión todavía no se sabe.
      if (id) api.dispositivoIds.add(id);
      if (request.method === "PUT" && request.url === "/dispositivo") {
        const now = new Date().toISOString();
        const registration = (await json(request)) as object;
        return response.end(
          JSON.stringify({
            id,
            ...registration,
            linkedAt: now,
            lastSeenAt: now,
            downloadsSince: null,
          }),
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

test("con una sesión guardada abre en el inicio, y al cerrarla vuelve al login", async ({
  openApp,
  startApi,
}, testInfo) => {
  const api = fakeApi();
  const apiUrl = await startApi(api.listener);
  const first = await openApp(apiUrl, { sessionToken: token });
  const firstWindow = await first.firstWindow();
  await expect(home(firstWindow)).toBeVisible();

  const protection = await firstWindow.evaluate(() =>
    (
      window as unknown as { riceAnime: { getTokenProtection(): Promise<string> } }
    ).riceAnime.getTokenProtection(),
  );
  // Si el sistema no cifrara, el resto del test no probaría nada: mejor que falle a que se salte.
  expect(protection).not.toBe("not-stored");
  console.log(`Cifrado de la sesión en este sistema: ${protection}`);
  expect(readFileSync(testInfo.outputPath("user-data", "session.bin"), "latin1")).not.toContain(
    token,
  );
  await first.close();

  const second = await openApp(apiUrl);
  const window = await second.firstWindow();
  await expect(home(window)).toBeVisible();
  await openAccountMenu(window);
  await expect(window.getByText("Ana Pérez")).toBeVisible();
  await expect(window.getByText("ana@example.com")).toBeVisible();
  await accountItem(window, "Cerrar sesión").click();
  await expect(loginButton(window)).toBeVisible();
  expect(api.valid).toBe(false);
  await second.close();

  await expect(loginButton(await (await openApp(apiUrl)).firstWindow())).toBeVisible();
});

test("si la app se cierra de golpe nada más estrenarla, la sesión sigue iniciada", async ({
  openApp,
  startApi,
}) => {
  const apiUrl = await startApi(fakeApi().listener);
  const first = await openApp(apiUrl, { sessionToken: token });
  await expect(home(await first.firstWindow())).toBeVisible();
  await killApp(first);

  await expect(home(await (await openApp(apiUrl)).firstWindow())).toBeVisible();
});

test("el inicio muestra este Dispositivo, con el mismo id aunque se cierre sesión y se reabra", async ({
  openApp,
  startApi,
}) => {
  const api = fakeApi();
  const apiUrl = await startApi(api.listener);
  const first = await openApp(apiUrl, { sessionToken: token });
  const firstWindow = await first.firstWindow();

  await openAccountMenu(firstWindow);
  await expect(firstWindow.getByRole("menu")).toContainText(hostname().replace(/\.local$/, ""));
  await accountItem(firstWindow, "Cerrar sesión").click();
  await expect(loginButton(firstWindow)).toBeVisible();
  await first.close();

  api.valid = true;
  await expect(
    home(await (await openApp(apiUrl, { sessionToken: token })).firstWindow()),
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
  await expect(home(window)).toBeVisible();
});

for (const [protection, warning] of [
  ["weak", "Tu sesión se guarda con un cifrado débil"],
  ["not-stored", "Este sistema no ofrece cifrado, así que tu sesión no se guarda."],
] as const) {
  test(`el inicio avisa cómo queda guardada la sesión (${protection})`, async ({
    openApp,
    startApi,
  }) => {
    const app = await openApp(await startApi(fakeApi().listener), { sessionToken: token });
    const window = await app.firstWindow();
    await expect(home(window)).toBeVisible();

    // Lo que responde este sistema de verdad lo cubre el primer test.
    await app.evaluate(
      ({ ipcMain }, { channel, protection }) => {
        ipcMain.removeHandler(channel);
        ipcMain.handle(channel, () => protection);
      },
      { channel: "getTokenProtection" satisfies keyof DesktopRequests, protection },
    );
    await window.reload();

    await expect(window.getByText(warning)).toBeVisible();
    await expect(home(window)).toBeVisible();
  });
}

test("al volver a la ventana nota si se perdió la conexión, y si se revocó la sesión", async ({
  openApp,
  startApi,
}) => {
  const api = fakeApi();
  let broken = false;
  const apiUrl = await startApi((request, response) => {
    if (!broken) return api.listener(request, response);
    response.statusCode = 500;
    response.end();
  });
  const app = await openApp(apiUrl, { sessionToken: token });
  const window = await app.firstWindow();
  await expect(home(window)).toBeVisible();
  await expect(window.getByText("Conectado", { exact: true })).toBeVisible();

  broken = true;
  await focusLater(app);
  await expect(window.getByText("Sin conexión", { exact: true })).toBeVisible();
  await expect(window.getByText("la app se reconectará sola")).toBeVisible();
  await expect(home(window)).toBeVisible();

  broken = false;
  await focusLater(app);
  await expect(window.getByText("Conectado", { exact: true })).toBeVisible();

  api.valid = false;
  await focusLater(app);
  await expect(loginButton(window)).toBeVisible();
});

test("cerrar sesión sin conexión la deja pendiente, y al reabrir la app se revoca", async ({
  openApp,
  startApi,
}, testInfo) => {
  const api = fakeApi();
  let broken = false;
  const apiUrl = await startApi((request, response) => {
    if (!broken) return api.listener(request, response);
    response.statusCode = 500;
    response.end();
  });
  const first = await openApp(apiUrl, { sessionToken: token });
  const window = await first.firstWindow();
  await expect(home(window)).toBeVisible();

  broken = true;
  await openAccountMenu(window);
  await accountItem(window, "Cerrar sesión").click();
  await expect(window.getByText("no pudimos avisarle a la API")).toBeVisible();
  await first.close();
  const pending = testInfo.outputPath("user-data", "session.bin");
  expect(readFileSync(pending, "latin1")).not.toContain(token);
  expect(api.valid).toBe(true);

  broken = false;
  await expect(loginButton(await (await openApp(apiUrl)).firstWindow())).toBeVisible();
  await expect.poll(() => api.valid).toBe(false);
  await expect.poll(() => existsSync(pending)).toBe(false);
});
