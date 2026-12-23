import { expect } from "@playwright/test";
import { test } from "./fixtures.ts";

const unavailable =
  "No se pudo conectar con la API. Revisa tu conexión a internet o inténtalo más tarde.";

test("muestra que la API está ok cuando responde", async ({ openApp, startApi }) => {
  const apiUrl = await startApi((request, response) => {
    response.statusCode = request.url === "/health" ? 200 : 404;
    response.setHeader("content-type", "application/json").end('{"status":"ok"}');
  });

  const window = await (await openApp(apiUrl)).firstWindow();

  await expect(window.getByText("API: ok")).toBeVisible();
});

test("avisa en español cuando nada responde en la URL de la API", async ({ openApp }) => {
  // Puerto 1: reservado, nadie escucha ahí.
  const window = await (await openApp("http://127.0.0.1:1")).firstWindow();

  await expect(window.getByText(unavailable)).toBeVisible();
});

test("avisa en español cuando la API responde con un error", async ({ openApp, startApi }) => {
  const apiUrl = await startApi((_request, response) => {
    response.statusCode = 500;
    response.end("Internal Server Error");
  });

  const window = await (await openApp(apiUrl)).firstWindow();

  await expect(window.getByText(unavailable)).toBeVisible();
});

test("la ventana está aislada de Node y con CSP estricta", async ({ openApp, startApi }) => {
  const apiUrl = await startApi((_request, response) => {
    response.setHeader("access-control-allow-origin", "*").end("{}");
  });
  const app = await openApp(apiUrl);
  const window = await app.firstWindow();
  await expect(window.getByRole("main")).toBeVisible();

  const preferences = await app.evaluate(({ BrowserWindow }) => {
    // Existe en Electron, pero no está en sus tipos públicos.
    const contents = BrowserWindow.getAllWindows()[0]?.webContents as unknown as {
      getLastWebPreferences(): Electron.WebPreferences;
    };
    const { contextIsolation, sandbox, nodeIntegration } = contents.getLastWebPreferences();
    return { contextIsolation, sandbox, nodeIntegration };
  });
  expect(preferences).toEqual({ contextIsolation: true, sandbox: true, nodeIntegration: false });

  const page = await window.evaluate(async (url) => {
    const inline = document.createElement("script");
    inline.textContent = "window.inlineRan = true";
    document.body.append(inline);
    return {
      inlineRan: "inlineRan" in window,
      nodeGlobals: ["require", "process", "module"].filter((name) => name in window),
      fetchBlocked: await fetch(url).then(
        () => false,
        () => true,
      ),
    };
  }, apiUrl);
  expect(page).toEqual({ inlineRan: false, nodeGlobals: [], fetchBlocked: true });
});
