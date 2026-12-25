import { once } from "node:events";
import type { RequestListener } from "node:http";
import { type ElectronApplication, expect, type Page } from "@playwright/test";
import { fixture } from "../src/main/sitios/jkanime/testing.ts";
import type { DesktopRequests } from "../src/shared/ipc.ts";
import { fakeAnimeav1 } from "./fake-animeav1.ts";
import {
  answerImages,
  fakeJkanime,
  results,
  searchInJkanime,
  setFocused,
  verificationPage,
  visibleWindows,
} from "./fake-jkanime.ts";
import {
  closeWindow,
  home,
  mainWindow,
  quitFromTray,
  test,
  trayImage,
  trayText,
} from "./fixtures.ts";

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
            downloadsSince: null,
          }
        : { id: "u1", name: "Ana Pérez", email: "ana@example.com", photoUrl: null },
    ),
  );
};

/** La app con sesión, un jkanime falso y un AnimeAV1 sin Animes. Las imágenes las responde el test. */
async function openWith(
  { openApp, startApi }: Pick<Parameters<Parameters<typeof test>[2]>[0], "openApp" | "startApi">,
  site: ReturnType<typeof fakeJkanime>,
) {
  const jkanimeUrl = `${await startApi(site.listener)}/`;
  const animeav1Url = `${await startApi(fakeAnimeav1().listener)}/`;
  const urls = { animeav1Url, jkanimeUrl };
  const app = await openApp(await startApi(api), { sessionToken: "t", ...urls });
  const window = await app.firstWindow();
  await answerImages(window);
  await expect(home(window)).toBeVisible();
  return { app, window, urls, jkanimeUrl };
}

/** El de la búsqueda: con la API falsa, los Últimos agregados también fallan, en su columna. */
const problem = (window: Page) => window.getByRole("main").getByRole("alert");
const strip = (window: Page) => window.getByRole("status").first();

test("busca al pedirlo, no al escribir ni al buscar en AnimeAV1, y muestra imagen y título de cada Anime", async ({
  openApp,
  startApi,
}) => {
  const site = fakeJkanime();
  const { app, window } = await openWith({ openApp, startApi }, site);

  const box = window.getByRole("searchbox", { name: "Buscar un Anime" });
  await box.pressSequentially("one piece", { delay: 20 });
  await window.waitForTimeout(500);
  expect(site.searches).toEqual([]);
  await box.press("Enter");
  const inJkanime = window.getByRole("button", { name: "Buscar en jkanime" });
  await expect(inJkanime).toBeVisible();
  expect(site.requests).toEqual([]);
  await inJkanime.click();

  await expect(window.getByRole("heading", { name: "Resultados de “one piece”" })).toBeVisible();
  await expect(results(window)).toHaveCount(22);
  await expect(results(window).first()).toHaveText("One Piece Solo en jkanime");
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

  await searchInJkanime(window, "zzz");
  await expect(window.getByText("Buscando en jkanime")).toBeAttached();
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
  const { app, window, urls, jkanimeUrl } = await openWith({ openApp, startApi }, site);
  await setFocused(app, true);

  await searchInJkanime(window, "one piece");
  const verification = await verificationPage(app, jkanimeUrl);
  await expect(problem(window)).toContainText("jkanime pide una verificación");
  await expect(problem(window).getByRole("button", { name: "Pasar verificación" })).toBeVisible();
  await expect(strip(window)).toContainText("Hace falta para lo que solo está en jkanime");
  await expect(window.getByRole("button", { name: "Pasar verificación" })).toHaveCount(2);

  // El Usuario la cierra sin resolverla: nada se pierde, y el botón la vuelve a abrir.
  await verification.close();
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
  await searchInJkanime(window, "toriko");
  await expect(window.getByRole("heading", { name: "Resultados de “toriko”" })).toBeVisible();
  await expect(results(window)).toHaveCount(22);
  expect(site.searches).toHaveLength(3);
  // Chromium escribe las cookies en el disco con retraso.
  await app.evaluate(({ session }) =>
    session.fromPartition("persist:jkanime").cookies.flushStore(),
  );
  await app.close();

  const reopened = await openApp(await startApi(api), { sessionToken: "t", ...urls });
  const newWindow = await reopened.firstWindow();
  await expect(home(newWindow)).toBeVisible();
  await searchInJkanime(newWindow, "karin");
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
  await app.evaluate(({ Notification }) => {
    const shown: Electron.Notification[] = [];
    Object.assign(globalThis, { shown });
    Notification.prototype.show = function () {
      shown.push(this);
    };
  });
  await (await mainWindow(app)).evaluate((own) => own.minimize());
  const icon = await trayImage(app);
  const notifications = () =>
    app.evaluate(() =>
      (globalThis as unknown as { shown: Electron.Notification[] }).shown.map(({ title }) => title),
    );
  // En el Linux de la CI no hay gestor de ventanas: minimizada, sigue con el foco hasta que lo toma otra.
  await setFocused(app, false);

  await window.evaluate(() => {
    const { riceAnime } = globalThis as unknown as { riceAnime: DesktopRequests };
    void riceAnime.searchAnimes("jkanime", "one piece");
  });
  await expect.poll(notifications).toEqual(["Hay que pasar la verificación de jkanime"]);
  expect(await trayText(app)).toBe("jkanime pide una verificación");
  expect(await trayImage(app)).not.toBe(icon);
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
  await searchInJkanime(window, "one piece");
  await expect(problem(window)).toContainText("jkanime no respondió");

  site.result = { status: 200, html: "<h1>Un rediseño</h1>" };
  await problem(window).getByRole("button", { name: "Reintentar" }).click();
  await expect(problem(window)).toContainText("No pudimos leer la página de jkanime");
  await expect(problem(window)).toContainText("hace falta actualizar la app");
  await expect(problem(window).getByRole("button")).toHaveCount(0);
  // La franja solo habla de la Revisión, que aquí no ha fallado.
  await expect(strip(window)).toBeEmpty();

  site.result = { status: 200, html: fixture("busqueda.html") };
  await searchInJkanime(window, "one piece");
  await expect(results(window)).toHaveCount(22);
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
  await searchInJkanime(window, "one piece");
  const verification = await verificationPage(app, jkanimeUrl);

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
  const page = await verification.evaluate(async (other) => {
    const popup = globalThis.open(other);
    const permission = await navigator.permissions
      .query({ name: "geolocation" })
      .then(({ state }) => state);
    location.href = other;
    return { popup: popup === null, permission, api: "riceAnime" in globalThis };
  }, other);
  expect(page).toEqual({ popup: true, permission: "denied", api: false });
  await verification.waitForTimeout(500);
  expect(verification.url()).toMatch(new RegExp(`^${jkanimeUrl}`));
  expect(await visibleWindows(app)).toBe(2);

  // Salir de la app cierra también la verificación, y nada queda abierto.
  await quitFromTray(app);
});

test("en la PC de quien corre los tests, ninguna ventana sale a la vista ni toma el foco", async ({
  openApp,
  startApi,
}) => {
  test.skip(Boolean(process.env.CI), "en CI las ventanas se abren como en la app");
  const site = fakeJkanime();
  site.protected = true;
  const { app, window, jkanimeUrl } = await openWith({ openApp, startApi }, site);
  await app.evaluate(({ app, BrowserWindow, screen }) => {
    /** Las que alguna vez estuvieron en una pantalla o tuvieron el foco del sistema. */
    const seen: string[] = [];
    const opened: boolean[] = [];
    const check = (window: Electron.BrowserWindow, when: string) => {
      if (window.isDestroyed()) return;
      const { x, y, width, height } = window.getBounds();
      const isOnScreen = screen
        .getAllDisplays()
        .some(
          ({ bounds: b }) =>
            x < b.x + b.width && x + width > b.x && y < b.y + b.height && y + height > b.y,
        );
      if (isOnScreen) seen.push(`${when}: en pantalla, ${x},${y}`);
      if (window.isFocused()) seen.push(`${when}: con el foco`);
    };
    const watch = (window: Electron.BrowserWindow) => {
      check(window, "al abrir");
      // Al cerrarse la ventana de otro programa, Windows le da el foco a la siguiente que lo admita.
      process.nextTick(() => {
        if (window.isFocusable()) seen.push("al abrir: admite el foco");
      });
      window.on("show", () => check(window, "al mostrarse"));
      window.on("move", () => check(window, "al moverse"));
      window.on("focus", () => seen.push("recibió el foco"));
      setInterval(() => check(window, "después"), 20);
    };
    for (const window of BrowserWindow.getAllWindows()) watch(window);
    app.on("browser-window-created", (_event, window) => {
      process.nextTick(() => opened.push(window.isVisible()));
      watch(window);
    });
    Object.assign(globalThis, { seen, opened });
  });

  await searchInJkanime(window, "one piece");
  const verification = await verificationPage(app, jkanimeUrl);
  await verification.getByText("Verifique que es un ser humano").click();
  await expect(results(window)).toHaveCount(22);

  const { seen, opened } = await app.evaluate(
    () => globalThis as unknown as { seen: string[]; opened: boolean[] },
  );
  expect(seen).toEqual([]);
  // La oculta de AnimeAV1 y, de jkanime, la oculta que encontró el reto, la de verificación y la oculta
  // que volvió a buscar.
  expect(opened).toHaveLength(4);
});

const openWindows = (app: ElectronApplication) =>
  app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);

test("cerrar la ventana de la app no corta lo que se está leyendo", async ({
  openApp,
  startApi,
}) => {
  const site = fakeJkanime();
  const { promise: held, resolve: release } = Promise.withResolvers<void>();
  site.heldAnime = held;
  const { app, window } = await openWith({ openApp, startApi }, site);
  await window.evaluate(() => {
    const { riceAnime } = globalThis as unknown as { riceAnime: DesktopRequests };
    void riceAnime.openAnime({ sitio: "jkanime", slug: "one-piece" });
  });
  await expect.poll(() => openWindows(app)).toBe(2);

  await closeWindow(app);
  await expect.poll(() => visibleWindows(app)).toBe(0);
  expect(await openWindows(app)).toBe(2);
  release();

  await expect.poll(() => site.episodioPages).toEqual([1]);
  // Queda la de la app, oculta.
  await expect.poll(() => openWindows(app)).toBe(1);
});

test("al salir de la app no queda nada abierto, aunque una página de jkanime no se deje cerrar", async ({
  openApp,
  startApi,
}) => {
  const site = fakeJkanime();
  site.protected = true;
  const { app, window, jkanimeUrl } = await openWith({ openApp, startApi }, site);
  await setFocused(app, true);
  await searchInJkanime(window, "one piece");
  const verification = await verificationPage(app, jkanimeUrl);
  await verification.evaluate(() => {
    globalThis.addEventListener("beforeunload", (event) => event.preventDefault());
  });
  // Chromium solo le hace caso si el Usuario ya tocó la página.
  await verification.locator("body").click({ position: { x: 1, y: 1 } });

  const exited = once(app.process(), "exit");
  await app.evaluate(({ app }) => app.quit()).catch(() => {});
  await exited;
});
