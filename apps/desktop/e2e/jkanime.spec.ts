import { readFileSync } from "node:fs";
import type { RequestListener } from "node:http";
import { join } from "node:path";
import { type ElectronApplication, expect, type Page } from "@playwright/test";
import type { DesktopRequests } from "../src/shared/ipc.ts";
import { home, test } from "./fixtures.ts";

const fixture = (name: string) =>
  readFileSync(join(import.meta.dirname, "../src/main/jkanime/fixtures", name), "utf8");

/** API falsa: cualquier sesión es la de Ana. */
const api: RequestListener = (request, response) => {
  const now = new Date().toISOString();
  response.setHeader("content-type", "application/json");
  response.end(
    JSON.stringify(
      request.url === "/dispositivo"
        ? {
            id: crypto.randomUUID(),
            name: "PC-DE-ANA",
            os: "Windows 11",
            linkedAt: now,
            lastSeenAt: now,
          }
        : { id: "u1", name: "Ana Pérez", email: "ana@example.com", photoUrl: null },
    ),
  );
};

/**
 * jkanime falso, con el HTML real de los fixtures. Con `protected`, pide la verificación a quien no
 * traiga la cookie, como Cloudflare; el botón añadido al reto hace de Usuario que lo resuelve.
 */
function fakeJkanime() {
  const site = {
    protected: false,
    searches: [] as string[],
    result: { status: 200, html: fixture("busqueda.html") },
    listener: ((request, response) => {
      const url = request.url ?? "/";
      response.setHeader("content-type", "text/html; charset=utf-8");
      if (url === "/resuelta") {
        response.setHeader("set-cookie", "cf_clearance=prueba; Path=/; Max-Age=3600; HttpOnly");
        response.writeHead(302, { location: "/" }).end();
        return;
      }
      const isSearch = url.startsWith("/buscar/");
      if (isSearch) site.searches.push(decodeURIComponent(url));
      if (site.protected && !request.headers.cookie?.includes("cf_clearance=")) {
        const solve = '<a href="/resuelta">Verifique que es un ser humano</a></body>';
        response.statusCode = 403;
        response.end(fixture("verificacion.html").replace("</body>", solve));
        return;
      }
      response.statusCode = isSearch ? site.result.status : 200;
      response.end(isSearch ? site.result.html : fixture("inicio.html"));
    }) satisfies RequestListener,
  };
  return site;
}

/** La app con sesión y un jkanime falso. Las imágenes las responde el test. */
async function openWith(
  { openApp, startApi }: Pick<Parameters<Parameters<typeof test>[2]>[0], "openApp" | "startApi">,
  site: ReturnType<typeof fakeJkanime>,
) {
  const jkanimeUrl = `${await startApi(site.listener)}/`;
  const app = await openApp(await startApi(api), { sessionToken: "t", jkanimeUrl });
  const window = await app.firstWindow();
  await window.route("https://cdn.jkdesa.com/**", (route) =>
    route.fulfill({
      contentType: "image/gif",
      body: Buffer.from("R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==", "base64"),
    }),
  );
  await expect(home(window)).toBeVisible();
  return { app, window, jkanimeUrl };
}

const search = async (window: Page, text: string) => {
  await window.getByRole("searchbox", { name: "Buscar un Anime en jkanime" }).fill(text);
  await window.getByRole("button", { name: "Buscar", exact: true }).click();
};
const results = (window: Page) =>
  window.getByRole("list", { name: "Resultados" }).getByRole("listitem");
const problem = (window: Page) => window.getByRole("alert");
const strip = (window: Page) => window.getByRole("status").first();

/** Quién tiene el foco lo decide el sistema, y varía al correr los tests: aquí se fija. */
const setFocused = (app: ElectronApplication, focused: boolean) =>
  app.evaluate(({ BrowserWindow }, focused) => {
    const [window] = BrowserWindow.getAllWindows();
    BrowserWindow.getFocusedWindow = () => (focused ? (window ?? null) : null);
  }, focused);

const visibleWindows = (app: ElectronApplication) =>
  app.evaluate(
    ({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w.isVisible()).length,
  );

/** La página de la ventana de verificación, que es la única visible de jkanime. */
async function verificationPage(app: ElectronApplication, jkanimeUrl: string) {
  await expect.poll(() => visibleWindows(app)).toBe(2);
  const isOpen = () => app.windows().find((page) => page.url().startsWith(jkanimeUrl));
  await expect.poll(isOpen).toBeTruthy();
  return isOpen() as Page;
}

test("busca al enviar, no al escribir, y muestra imagen y título de cada Anime", async ({
  openApp,
  startApi,
}) => {
  const site = fakeJkanime();
  const { app, window } = await openWith({ openApp, startApi }, site);

  const box = window.getByRole("searchbox", { name: "Buscar un Anime en jkanime" });
  await box.pressSequentially("one piece", { delay: 20 });
  await window.waitForTimeout(500);
  expect(site.searches).toEqual([]);
  await box.press("Enter");

  await expect(window.getByRole("heading", { name: "Resultados de “one piece”" })).toBeVisible();
  await expect(results(window)).toHaveCount(22);
  await expect(results(window).first()).toHaveText("One Piece");
  const image = results(window).first().locator("img");
  await expect(image).toHaveAttribute(
    "src",
    "https://cdn.jkdesa.com/assets/images/animes/image/one-piece.jpg",
  );
  // Cargó: la CSP permite las imágenes de jkanime.
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
  expect(site.searches).toEqual(["/buscar/one piece/"]);
  // La ventana oculta ya se cerró.
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1);

  await window.getByRole("button", { name: "Volver a Estoy viendo" }).click();
  await expect(home(window)).toBeVisible();
  await expect(box).toHaveValue("");
});

test("muestra Skeletons mientras busca, y dice si no hay resultados", async ({
  openApp,
  startApi,
}) => {
  const site = fakeJkanime();
  const { promise: held, resolve: release } = Promise.withResolvers<void>();
  const answer = site.listener;
  site.listener = async (request, response) => {
    await held;
    answer(request, response);
  };
  site.result.html = fixture("busqueda-sin-resultados.derivada.html");
  const { window } = await openWith({ openApp, startApi }, site);

  await search(window, "zzz");
  await expect(window.locator("[aria-busy=true]")).toBeVisible();
  release();

  await expect(
    window.getByText("jkanime no tiene ningún Anime con “zzz”. Prueba con menos palabras."),
  ).toBeVisible();
  await expect(window.locator("[aria-busy=true]")).toHaveCount(0);
});

test("si jkanime pide la verificación abre una ventana y, al resolverla, la búsqueda sigue sola", async ({
  openApp,
  startApi,
}) => {
  const site = fakeJkanime();
  site.protected = true;
  const { app, window, jkanimeUrl } = await openWith({ openApp, startApi }, site);
  await setFocused(app, true);

  await search(window, "one piece");
  const challenge = await verificationPage(app, jkanimeUrl);
  await expect(problem(window)).toContainText("jkanime pide una verificación");
  await expect(problem(window).getByRole("button", { name: "Pasar verificación" })).toBeVisible();
  await expect(strip(window)).toContainText("Sin ella no podemos buscar");
  await expect(window.getByRole("button", { name: "Pasar verificación" })).toHaveCount(2);

  // El Usuario la cierra sin resolverla: nada se pierde, y el botón la vuelve a abrir.
  await challenge.close();
  await expect.poll(() => visibleWindows(app)).toBe(1);
  await window.getByRole("button", { name: "Pasar verificación" }).first().click();
  const again = await verificationPage(app, jkanimeUrl);
  expect(site.searches).toHaveLength(1);

  await again.getByText("Verifique que es un ser humano").click();
  await expect(results(window)).toHaveCount(22);
  await expect.poll(() => visibleWindows(app)).toBe(1);
  await expect(strip(window)).not.toContainText("verificación");
  expect(site.searches).toHaveLength(2);

  // La sesión se reutiliza en la siguiente búsqueda, y también al reabrir la app.
  await search(window, "toriko");
  await expect(window.getByRole("heading", { name: "Resultados de “toriko”" })).toBeVisible();
  await expect(results(window)).toHaveCount(22);
  expect(site.searches).toHaveLength(3);
  // Chromium escribe las cookies en el disco con retraso.
  await app.evaluate(({ session }) =>
    session.fromPartition("persist:jkanime").cookies.flushStore(),
  );
  await app.close();

  const reopened = await openApp(await startApi(api), { sessionToken: "t", jkanimeUrl });
  const newWindow = await reopened.firstWindow();
  await expect(home(newWindow)).toBeVisible();
  await search(newWindow, "karin");
  await expect(results(newWindow)).toHaveCount(22);
  expect(site.searches).toHaveLength(4);
});

test("con la app minimizada notifica, y al pulsar la notificación se abre la ventana", async ({
  openApp,
  startApi,
}) => {
  const site = fakeJkanime();
  site.protected = true;
  const { app, window, jkanimeUrl } = await openWith({ openApp, startApi }, site);
  // La notificación no llega al sistema: se guarda para pulsarla desde el test.
  await app.evaluate(({ BrowserWindow, Notification }) => {
    const shown: Electron.Notification[] = [];
    Object.assign(globalThis, { shown });
    Notification.prototype.show = function () {
      shown.push(this);
    };
    BrowserWindow.getAllWindows()[0]?.minimize();
  });
  const notifications = () =>
    app.evaluate(() =>
      (globalThis as unknown as { shown: Electron.Notification[] }).shown.map(({ title }) => title),
    );
  await expect
    .poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getFocusedWindow() === null))
    .toBe(true);

  await window.evaluate(() => {
    const { riceAnime } = globalThis as unknown as { riceAnime: DesktopRequests };
    void riceAnime.searchAnimes("one piece");
  });
  await expect.poll(notifications).toEqual(["Hay que pasar la verificación de jkanime"]);
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1);

  await app.evaluate(() => {
    (globalThis as unknown as { shown: Electron.Notification[] }).shown[0]?.emit("click");
  });
  await expect
    .poll(() => app.windows().some((page) => page.url().startsWith(jkanimeUrl)))
    .toBe(true);
});

test("distingue que jkanime no responda de que haya cambiado su página", async ({
  openApp,
  startApi,
}) => {
  const site = fakeJkanime();
  const { window } = await openWith({ openApp, startApi }, site);

  site.result = { status: 503, html: "<h1>Service Unavailable</h1>" };
  await search(window, "one piece");
  await expect(problem(window)).toContainText("jkanime no respondió");
  await expect(strip(window)).toContainText("jkanime no responde");

  site.result = { status: 200, html: "<h1>Un rediseño</h1>" };
  await problem(window).getByRole("button", { name: "Reintentar" }).click();
  await expect(problem(window)).toContainText("No pudimos leer la página de jkanime");
  await expect(problem(window)).toContainText("hace falta actualizar la app");
  await expect(problem(window).getByRole("button")).toHaveCount(0);
  await expect(strip(window)).toContainText("Hace falta una versión nueva de rice-anime.");

  site.result = { status: 200, html: fixture("busqueda.html") };
  await search(window, "one piece");
  await expect(results(window)).toHaveCount(22);
  await expect(strip(window)).toBeEmpty();
});

test("las ventanas de jkanime están aisladas y no salen del sitio", async ({
  openApp,
  startApi,
}) => {
  const site = fakeJkanime();
  site.protected = true;
  const other = await startApi((_request, response) => response.end("Otro sitio"));
  const { app, window, jkanimeUrl } = await openWith({ openApp, startApi }, site);
  await setFocused(app, true);
  await search(window, "one piece");
  const challenge = await verificationPage(app, jkanimeUrl);

  const jkanimeWindow = await app.evaluate(({ BrowserWindow }) => {
    const contents = BrowserWindow.getAllWindows().find((w) => w.getTitle().startsWith("jkanime"))
      ?.webContents as unknown as Electron.WebContents & {
      getLastWebPreferences(): Electron.WebPreferences;
    };
    const { contextIsolation, sandbox, nodeIntegration, preload } =
      contents.getLastWebPreferences();
    return {
      preferences: { contextIsolation, sandbox, nodeIntegration, preload: preload ?? null },
      muted: contents.isAudioMuted(),
    };
  });
  expect(jkanimeWindow).toEqual({
    preferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, preload: null },
    muted: true,
  });

  // El fixture trae la CSP del reto, que no impide navegar ni abrir ventanas.
  const page = await challenge.evaluate(async (other) => {
    const popup = globalThis.open(other);
    const permission = await navigator.permissions
      .query({ name: "geolocation" })
      .then(({ state }) => state);
    location.href = other;
    return { popup: popup === null, permission, api: "riceAnime" in globalThis };
  }, other);
  expect(page).toEqual({ popup: true, permission: "denied", api: false });
  await challenge.waitForTimeout(500);
  expect(challenge.url()).toMatch(new RegExp(`^${jkanimeUrl}`));
  expect(await visibleWindows(app)).toBe(2);

  // Cerrar la app cierra también la verificación, y nada queda abierto.
  const closed = app.waitForEvent("close");
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((w) => !w.getTitle().startsWith("jkanime"))
      ?.close();
  });
  if (process.platform !== "darwin") await closed;
});
