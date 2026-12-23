import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import { text } from "node:stream/consumers";
import { pathToFileURL } from "node:url";
import { type ElectronApplication, expect, type Page } from "@playwright/test";
import { createBrowser } from "../../api/src/testing-login.ts";
import { test as base, greeting, loginButton } from "./fixtures.ts";

const apiEntry = resolve(import.meta.dirname, "../../api/src/local.ts");
const googleStub = pathToFileURL(resolve(import.meta.dirname, "google-stub.ts")).href;

async function freePort() {
  const server = createServer().listen(0, "localhost");
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  server.close();
  await once(server, "close");
  return port;
}

interface Fixtures {
  /** Levanta la API local de verdad, con una base nueva y un Google falso. */
  startRealApi: (options?: { google?: boolean }) => Promise<string>;
}

const test = base.extend<Fixtures>({
  startRealApi: async ({ openApp: _ }, use, testInfo) => {
    const started: ReturnType<typeof spawn>[] = [];
    await use(async ({ google = true } = {}) => {
      const port = await freePort();
      const api = spawn(process.execPath, ["--import", googleStub, apiEntry], {
        env: {
          ...process.env,
          PORT: String(port),
          LOCAL_DB_PATH: testInfo.outputPath("api.db"),
          GOOGLE_CLIENT_ID: google ? "cliente-de-prueba" : "",
          GOOGLE_CLIENT_SECRET: google ? "secreto-de-prueba" : "",
        },
        stdio: ["ignore", "pipe", "inherit"],
      });
      started.push(api);
      for await (const line of api.stdout) if (String(line).includes("API local en")) break;
      return `http://localhost:${port}`;
    });
    for (const api of started) {
      if (api.exitCode !== null) continue;
      api.kill();
      await once(api, "exit");
    }
  },
});

// Cada test arranca la API y Electron varias veces; en una máquina cargada pasa de 30 s.
test.setTimeout(90_000);

const waiting = (window: Page) => window.getByText("Termina de iniciar sesión en tu navegador.");

/** Anota las URL que la app abre en el navegador del sistema, en vez de abrirlas. */
async function captureBrowser(app: ElectronApplication) {
  await app.evaluate(({ shell }) => {
    const opened: string[] = [];
    Object.assign(globalThis, { opened });
    shell.openExternal = async (url) => {
      opened.push(url);
    };
  });
  return () =>
    app.evaluate(() => (globalThis as unknown as { opened: string[] }).opened.at(-1) ?? "");
}

/**
 * Hace de navegador y de Usuario: sigue el login en la API y responde en Google con `answer`.
 * Devuelve el enlace `rice-anime://` con el que termina.
 */
async function browse(apiUrl: string, loginUrl: string, answer = "code=codigo-de-google") {
  const browser = createBrowser((path, init) => fetch(new URL(path, apiUrl), init));
  const open = async (url: string) => (await browser.open(url)).headers.get("location") ?? "";
  const next = await open(loginUrl);
  if (!next.startsWith("https://accounts.google.com/")) return next;
  const state = new URL(next).searchParams.get("state");
  return open(await open(`/api/auth/callback/google?${answer}&state=${state}`));
}

test("inicia sesión en el navegador y el enlace vuelve a la app que ya estaba abierta", async ({
  openApp,
  openAgain,
  startRealApi,
}) => {
  const apiUrl = await startRealApi();
  const app = await openApp(apiUrl);
  const lastOpened = await captureBrowser(app);
  const window = await app.firstWindow();

  await loginButton(window).click();
  await expect(waiting(window)).toBeVisible();
  await window.getByRole("button", { name: "Abrir el navegador otra vez" }).click();
  await openAgain(await browse(apiUrl, await lastOpened()));

  await expect(greeting(window)).toBeVisible();
  await expect(window.getByText("ana@example.com")).toBeVisible();
  await expect(window.getByRole("region", { name: "Este Dispositivo" })).toContainText("Hoy");
  expect(app.windows()).toHaveLength(1);
});

test("si no se puede registrar el Dispositivo tras el canje, reintentar entra sin otro login", async ({
  openApp,
  openAgain,
  startApi,
  startRealApi,
}) => {
  const realUrl = await startRealApi();
  let broken = true;
  // Un intermediario que solo hace fallar el registro.
  const apiUrl = await startApi(async (request, response) => {
    if (broken && request.method === "PUT") {
      response.statusCode = 500;
      return response.end();
    }
    const { host: _, connection: __, ...headers } = request.headers;
    const body = await text(request);
    const answer = await fetch(new URL(request.url ?? "", realUrl), {
      method: request.method ?? "GET",
      headers: headers as Record<string, string>,
      ...(body && { body }),
    });
    response.writeHead(answer.status, { "content-type": "application/json" });
    response.end(await answer.text());
  });
  const app = await openApp(apiUrl);
  const lastOpened = await captureBrowser(app);
  const window = await app.firstWindow();
  await loginButton(window).click();
  await expect(waiting(window)).toBeVisible();

  await openAgain(await browse(realUrl, await lastOpened()));
  await expect(window.getByText("No se pudo conectar con la API.")).toBeVisible();

  broken = false;
  await window.getByRole("button", { name: "Reintentar" }).click();
  await expect(greeting(window)).toBeVisible();
});

test("si el Usuario cancela, la app lo dice y deja reintentar", async ({
  openApp,
  openAgain,
  startRealApi,
}) => {
  const apiUrl = await startRealApi();
  const app = await openApp(apiUrl);
  const lastOpened = await captureBrowser(app);
  const window = await app.firstWindow();

  await loginButton(window).click();
  await window.getByRole("button", { name: "Cancelar" }).click();
  await loginButton(window).click();
  await expect(waiting(window)).toBeVisible();
  await openAgain(await browse(apiUrl, await lastOpened(), "error=access_denied"));
  await expect(window.getByText("Cancelaste el inicio de sesión en Google.")).toBeVisible();

  await loginButton(window).click();
  await expect(waiting(window)).toBeVisible();
  await openAgain(await browse(apiUrl, await lastOpened()));
  await expect(greeting(window)).toBeVisible();
});

test("sin credenciales de Google en la API, la app dice que faltan", async ({
  openApp,
  openAgain,
  startRealApi,
}) => {
  const apiUrl = await startRealApi({ google: false });
  const app = await openApp(apiUrl);
  const lastOpened = await captureBrowser(app);
  const window = await app.firstWindow();

  await loginButton(window).click();
  await expect(waiting(window)).toBeVisible();
  await openAgain(await browse(apiUrl, await lastOpened()));

  await expect(window.getByText("Faltan sus credenciales.")).toBeVisible();
});

test("si la app estaba cerrada, el enlace la abre y explica que ese login ya no sirve", async ({
  openApp,
  startRealApi,
}) => {
  const secret = "x".repeat(43);

  const app = await openApp(await startRealApi(), {
    link: `rice-anime://login?code=${secret}&state=${secret}`,
  });

  await expect(
    (await app.firstWindow()).getByText("un inicio de sesión que ya no está en curso"),
  ).toBeVisible();
});

test("en macOS y Linux sin instalar, explica que el navegador no podrá volver", async ({
  openApp,
  startRealApi,
}) => {
  test.skip(process.platform === "win32", "En Windows el enlace sí vuelve, y registraría la app");
  const app = await openApp(await startRealApi(), { deliversLinks: false });
  const lastOpened = await captureBrowser(app);
  const window = await app.firstWindow();

  await loginButton(window).click();

  await expect(window.getByText("el navegador solo puede volver a la app instalada")).toBeVisible();
  await expect(loginButton(window)).toBeVisible();
  expect(await lastOpened()).toBe("");
});
