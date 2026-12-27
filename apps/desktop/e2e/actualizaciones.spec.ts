import { type ElectronApplication, expect, type Locator, type Page } from "@playwright/test";
import type { ActualizacionStatus } from "../src/shared/actualizaciones.ts";
import { type DescargasState, noDescargas } from "../src/shared/descargas.ts";
import { fakeApi } from "./fake-api.ts";
import { accountItem, home, mainWindow, openAccountMenu, test } from "./fixtures.ts";
import { ajustes, boxOf } from "./pantalla.ts";

const card = (window: Page) =>
  ajustes(window).getByRole("region", { name: "Actualizaciones", exact: true });
const search = (window: Page) =>
  card(window).getByRole("button", { name: "Buscar actualizaciones" });
const restart = (window: Page) => window.getByRole("button", { name: "Reiniciar para actualizar" });
const question = (window: Page) => window.getByRole("alertdialog", { name: "¿Reiniciar ahora?" });

/**
 * Sin instalar, la app no busca versiones: lo que decide se prueba en `actualizaciones.test.ts`, y
 * aquí, lo que se ve cuando lo dice y lo que se le pide.
 */
async function tell(app: ElectronApplication, status: ActualizacionStatus) {
  const state = { version: "1.3.0", checkedAt: new Date().toISOString(), status };
  // Lo que pregunte después, como Ajustes al abrirse, tiene que decir lo mismo.
  await app.evaluate(({ ipcMain }, state) => {
    ipcMain.removeHandler("getActualizaciones");
    ipcMain.handle("getActualizaciones", () => state);
  }, state);
  await (await mainWindow(app)).evaluate(
    (own, state) => own.webContents.send("onActualizacionesChange", state),
    state,
  );
}

/**
 * Desde aquí la ventana solo sabe esto de las Descargas. La app sigue avisando de las suyas, como al
 * terminar la Sincronización de la apertura, y con la PC cargada puede hacerlo después.
 */
async function tellDescargas(app: ElectronApplication, state: DescargasState) {
  await app.evaluate(({ ipcMain }, state) => {
    ipcMain.removeHandler("getDescargas");
    ipcMain.handle("getDescargas", () => state);
  }, state);
  await (await mainWindow(app)).evaluate(({ webContents }, state) => {
    const send = webContents.send.bind(webContents);
    webContents.send = (channel: string, ...args: unknown[]) => {
      if (channel !== "onDescargasChange") send(channel, ...args);
    };
    send("onDescargasChange", state);
  }, state);
}

/** Anota lo que la ventana pide sobre las actualizaciones, en lugar de hacerlo. */
const catchRequests = (app: ElectronApplication) =>
  app.evaluate(({ ipcMain }) => {
    const asked: string[] = [];
    Object.assign(globalThis, { asked });
    for (const name of ["checkActualizaciones", "restartToUpdate", "openReleasePage"]) {
      ipcMain.removeHandler(name);
      ipcMain.handle(name, (_event, ...args) => {
        asked.push([name, ...args].join(" "));
      });
    }
  });
const requests = (app: ElectronApplication) =>
  app.evaluate(() => (globalThis as unknown as { asked: string[] }).asked);

async function openAjustes(window: Page) {
  await openAccountMenu(window);
  await accountItem(window, "Ajustes").click();
}

const ready = { name: "ready", version: "1.4.0" } as const;

test("sin instalar, la app no se actualiza y Ajustes lo explica", async ({ openApp, startApi }) => {
  const app = await openApp(await startApi(fakeApi().listener), { sessionToken: "t" });
  const window = await app.firstWindow();
  await openAjustes(window);

  await expect(card(window)).toContainText("Versión de desarrollo");
  await expect(card(window).getByRole("status")).toHaveText("Esta copia no se actualiza");
  await expect(search(window)).toBeDisabled();
});

test("Ajustes dice la versión y en qué va la búsqueda, y la franja calla hasta que haya algo que hacer", async ({
  openApp,
  startApi,
}) => {
  const app = await openApp(await startApi(fakeApi().listener), { sessionToken: "t" });
  const window = await app.firstWindow();
  await catchRequests(app);
  await openAjustes(window);

  await tell(app, { name: "up-to-date" });
  await expect(card(window)).toContainText("Versión 1.3.0");
  await expect(card(window).getByRole("status")).toHaveText("Al día");
  await search(window).click();
  expect(await requests(app)).toEqual(["checkActualizaciones"]);

  const before = await boxOf(card(window));
  await tell(app, { name: "checking", known: null });
  // Lo dice el botón. Lo último que se supo sigue a la vista, y nada se mueve.
  await expect(card(window).getByRole("button", { name: "Buscando", exact: true })).toBeDisabled();
  await expect(card(window).getByText("Al día", { exact: true })).toBeVisible();
  await expect(card(window).getByText("Buscando actualizaciones")).toHaveClass("visually-hidden");
  expect(await boxOf(card(window))).toEqual(before);

  const totalBytes = 112 * 1024 ** 2;
  await tell(app, { name: "downloading", version: "1.4.0", percent: 46, totalBytes });
  await expect(card(window).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "46");
  await expect(card(window)).toContainText("46 % de 112 MB. Puedes seguir usando la app.");
  await expect(search(window)).toBeDisabled();

  await tell(app, { name: "check-failed", known: null });
  await expect(card(window).getByRole("alert")).toHaveText("No pudimos buscar actualizaciones");
  await expect(search(window)).toBeEnabled();
  await expect(restart(window)).toHaveCount(0);

  // Con una lista de antes, lo dice sin quitarla.
  await tell(app, { name: "check-failed", known: ready });
  await expect(card(window).getByRole("status")).toHaveText("La versión 1.4.0 está lista");
  await expect(card(window).getByRole("alert")).toHaveText(
    "No pudimos buscar actualizaciones. Revisa tu conexión a internet.",
  );
  await expect(
    card(window).getByRole("button", { name: "Reiniciar para actualizar" }),
  ).toBeVisible();
});

const signIn = (window: Page) => window.getByRole("button", { name: "Iniciar sesión con Google" });
const openPage = (window: Page) => window.getByRole("button", { name: "Abrir página de descarga" });

test("en el login avisa debajo de lo demás, y reinicia sin preguntar", async ({ openApp }) => {
  // Nadie responde ahí: también está el aviso de la API.
  const app = await openApp("http://127.0.0.1:1");
  const window = await app.firstWindow();
  await catchRequests(app);
  const apiNotice = window.getByText("No se pudo conectar con la API.");
  await expect(apiNotice).toBeVisible();

  // Buscar, descargar y los errores se ven solo en Ajustes.
  const quiet: ActualizacionStatus[] = [
    { name: "checking", known: null },
    { name: "downloading", version: "1.4.0", percent: 46, totalBytes: null },
    { name: "check-failed", known: null },
    { name: "download-failed", version: "1.4.0" },
  ];
  for (const status of quiet) await tell(app, status);
  await expect(window.getByRole("status")).toHaveCount(1);

  await tell(app, ready);
  await expect(window.getByText("La versión 1.4.0 está lista")).toBeVisible();
  const top = async (locator: Locator) => (await locator.boundingBox())?.y ?? Number.NaN;
  expect(await top(apiNotice)).toBeLessThan(await top(signIn(window)));
  expect(await top(signIn(window))).toBeLessThan(await top(restart(window)));

  await restart(window).click();
  await expect.poll(() => requests(app)).toEqual(["restartToUpdate"]);
  await expect(question(window)).toHaveCount(0);

  await tell(app, { name: "restarting", version: "1.4.0" });
  await expect(window.getByText("Reiniciando para actualizar")).toBeVisible();
  await expect(restart(window)).toHaveCount(0);

  await tell(app, { name: "available", version: "1.4.0", install: "macos" });
  await openPage(window).click();
  await expect.poll(() => requests(app)).toEqual(["restartToUpdate", "openReleasePage"]);
});

test("también avisa mientras se inicia sesión, y si hay una sesión pero la API no responde", async ({
  openApp,
  startRealApi,
}) => {
  const app = await openApp(await startRealApi());
  const window = await app.firstWindow();
  await app.evaluate(({ shell }) => {
    shell.openExternal = async () => {};
  });
  await signIn(window).click();
  await expect(window.getByText("Termina de iniciar sesión en tu navegador.")).toBeVisible();
  await tell(app, ready);
  await expect(restart(window)).toBeVisible();
  await expect(window.getByRole("button", { name: "Cancelar" })).toBeVisible();
  await app.close();

  const offline = await openApp("http://127.0.0.1:1", { sessionToken: "t" });
  const other = await offline.firstWindow();
  await expect(other.getByRole("button", { name: "Reintentar" })).toBeVisible();
  await catchRequests(offline);
  await tell(offline, ready);
  await restart(other).click();
  await expect.poll(() => requests(offline)).toEqual(["restartToUpdate"]);
});

test("con una versión lista, la franja y Ajustes ofrecen reiniciar; sin Descargas, sin preguntar", async ({
  openApp,
  startApi,
}) => {
  const app = await openApp(await startApi(fakeApi().listener), { sessionToken: "t" });
  const window = await app.firstWindow();
  await expect(home(window)).toBeVisible();
  await catchRequests(app);

  await tell(app, ready);
  await expect(window.getByText("La versión 1.4.0 está lista")).toBeVisible();
  expect(await requests(app)).toEqual([]);
  await restart(window).click();
  await expect.poll(() => requests(app)).toEqual(["restartToUpdate"]);
  await tell(app, { name: "restarting", version: "1.4.0" });
  await expect(window.getByText("Reiniciando para actualizar")).toBeVisible();
  await expect(restart(window)).toHaveCount(0);

  await tell(app, ready);
  await openAjustes(window);
  await card(window).getByRole("button", { name: "Reiniciar para actualizar" }).click();
  await expect.poll(() => requests(app)).toHaveLength(2);
});

test("con una Descarga en curso explica qué le pasa, y solo reinicia si se confirma", async ({
  openApp,
  startApi,
}) => {
  const app = await openApp(await startApi(fakeApi().listener), { sessionToken: "t" });
  const window = await app.firstWindow();
  await expect(home(window)).toBeVisible();
  await catchRequests(app);
  await tellDescargas(app, {
    ...noDescargas,
    current: {
      sitio: "jkanime",
      slug: "faro-de-sal",
      title: "Faro de Sal",
      number: 11,
      startEpisodio: 9,
      stage: {
        name: "downloading",
        origen: { sitio: "jkanime", videoServer: "VOE" },
        receivedBytes: 46,
        totalBytes: 100,
        bytesPerSecond: null,
        resumed: null,
      },
    },
  });
  // Una Sincronización de verdad que termina ahora no cambia lo que se finge.
  await window.evaluate(() =>
    (globalThis as unknown as { riceAnime: { sync(): Promise<void> } }).riceAnime.sync(),
  );
  await tell(app, ready);
  await openAjustes(window);

  // Desde Ajustes, sobre él, y al cancelar todo sigue como estaba.
  const inCard = card(window).getByRole("button", { name: "Reiniciar para actualizar" });
  await inCard.click();
  await expect(question(window)).toContainText(
    "Está bajando Faro de Sal, Episodio 11, y va por el 46 %. Se detiene al cerrar la app y se retoma cuando vuelva a abrirse, aunque puede que empiece de cero.",
  );
  await expect(question(window).getByRole("button", { name: "Ahora no" })).toBeFocused();
  await window.keyboard.press("Escape");
  await expect(question(window)).toHaveCount(0);
  await expect(inCard).toBeFocused();
  await expect(ajustes(window)).toBeVisible();
  await window.keyboard.press("Escape");
  await expect(ajustes(window)).toHaveCount(0);

  // Desde la franja.
  await restart(window).click();
  await question(window).getByRole("button", { name: "Ahora no" }).click();
  await expect(restart(window)).toBeFocused();
  expect(await requests(app)).toEqual([]);
  await restart(window).click();
  await question(window).getByRole("button", { name: "Reiniciar ahora" }).click();
  await expect.poll(() => requests(app)).toEqual(["restartToUpdate"]);
  await expect(question(window)).toHaveCount(0);
});

test("si se instala a mano, abre siempre la misma página, sin que la ventana elija cuál", async ({
  openApp,
  startApi,
}) => {
  const app = await openApp(await startApi(fakeApi().listener), { sessionToken: "t" });
  const window = await app.firstWindow();
  await expect(home(window)).toBeVisible();
  await app.evaluate(({ shell }) => {
    const urls: string[] = [];
    Object.assign(globalThis, { urls });
    shell.openExternal = async (url) => {
      urls.push(url);
    };
  });

  await tell(app, { name: "available", version: "1.4.0", install: "deb" });
  await expect(window.getByText("Hay una versión nueva: 1.4.0")).toBeVisible();
  await window.getByRole("button", { name: "Abrir página de descarga" }).click();
  // Lo que podría pedir una página comprometida.
  await window.evaluate(() =>
    (
      globalThis as unknown as { riceAnime: { openReleasePage(url: string): Promise<void> } }
    ).riceAnime.openReleasePage("https://example.com"),
  );

  const page = "https://github.com/mickel-arroz/rice-anime/releases/latest";
  expect(await app.evaluate(() => (globalThis as unknown as { urls: string[] }).urls)).toEqual([
    page,
    page,
  ]);
});

test("en una ventana estrecha, el menú del avatar y la tarjeta caben enteros", async ({
  openApp,
  startApi,
}) => {
  const app = await openApp(await startApi(fakeApi().listener), { sessionToken: "t" });
  const window = await app.firstWindow();
  await expect(home(window)).toBeVisible();

  for (const width of [700, 520]) {
    await (await mainWindow(app)).evaluate((own, width) => own.setContentSize(width, 600), width);
    // Windows cuenta también el borde.
    await expect.poll(() => window.evaluate(() => innerWidth)).toBeLessThan(width + 30);
    await openAccountMenu(window);
    const box = await window.getByRole("menu").locator("..").boundingBox();
    expect(box?.x).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(
      await window.evaluate(() => innerWidth),
    );
    await window.keyboard.press("Escape");
  }

  await openAjustes(window);
  const [version, button] = [
    await card(window).getByText("Versión de desarrollo").boundingBox(),
    await search(window).boundingBox(),
  ];
  expect(button?.y).toBeGreaterThan(version?.y ?? 0);
  expect((button?.x ?? 0) + (button?.width ?? 0)).toBeLessThanOrEqual(
    await window.evaluate(() => innerWidth),
  );
});
