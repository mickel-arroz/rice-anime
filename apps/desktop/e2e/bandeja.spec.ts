import { readFileSync } from "node:fs";
import { type ElectronApplication, expect } from "@playwright/test";
import { fakeApi } from "./fake-api.ts";
import { visibleWindows } from "./fake-jkanime.ts";
import {
  chooseInTray,
  clickTray,
  closeWindow,
  home,
  mainWindow,
  openAccountMenu,
  quitFromTray,
  test,
  trayMenu,
  trayText,
} from "./fixtures.ts";

/** Guarda las notificaciones que habrían salido en la pantalla. */
const catchNotifications = (app: ElectronApplication) =>
  app.evaluate(({ Notification }) => {
    const shown: string[] = [];
    Object.assign(globalThis, { shown });
    Notification.prototype.show = function () {
      shown.push(this.title);
    };
  });
const notifications = (app: ElectronApplication) =>
  app.evaluate(() => (globalThis as unknown as { shown: string[] }).shown);

test("al cerrar la ventana sigue en la bandeja, y desde ahí se abre, se actualiza y se sale", async ({
  openApp,
  openAgain,
  startApi,
}) => {
  const { api, listener } = fakeApi();
  const app = await openApp(await startApi(listener), { sessionToken: "t" });
  const window = await app.firstWindow();
  await expect(home(window)).toBeVisible();
  await catchNotifications(app);
  expect(await trayText(app)).toBe("rice-anime");
  expect(await trayMenu(app)).toEqual([
    { label: "rice-anime", enabled: false },
    { label: "Abrir rice-anime", enabled: true },
    { label: "Actualizar", enabled: true },
    { label: "Salir", enabled: true },
  ]);

  await closeWindow(app);
  await expect.poll(() => visibleWindows(app)).toBe(0);
  expect(await notifications(app)).toEqual(["rice-anime sigue abierta"]);

  const { syncs } = api;
  await chooseInTray(app, "Actualizar");
  await expect.poll(() => api.syncs).toBeGreaterThan(syncs);
  expect(await visibleWindows(app)).toBe(0);

  await chooseInTray(app, "Abrir rice-anime");
  await expect.poll(() => visibleWindows(app)).toBe(1);
  // Es la misma ventana, como estaba.
  await expect(home(window)).toBeVisible();

  await closeWindow(app);
  await expect.poll(() => visibleWindows(app)).toBe(0);
  if (process.platform !== "darwin") {
    await clickTray(app);
    await expect.poll(() => visibleWindows(app)).toBe(1);
    await closeWindow(app);
    await expect.poll(() => visibleWindows(app)).toBe(0);
  }

  await openAgain();
  await expect.poll(() => visibleWindows(app)).toBe(1);
  expect(await notifications(app)).toHaveLength(1);

  await quitFromTray(app);
});

test("si se abre mientras se cierra, se cierra y se vuelve a abrir a la vista", async ({
  openApp,
  startApi,
}, testInfo) => {
  const app = await openApp(await startApi(fakeApi().listener), {
    sessionToken: "t",
    isHiddenStart: true,
  });
  await expect.poll(() => trayText(app)).toBe("rice-anime");
  const file = testInfo.outputPath("relaunch.json");
  const closed = app.waitForEvent("close");

  await app
    .evaluate(({ app }, file) => {
      // De verdad, saldría en las pantallas de quien corre los tests.
      app.relaunch = (options) => {
        process.getBuiltinModule("node:fs").writeFileSync(file, JSON.stringify(options));
      };
      const { trays } = globalThis as unknown as { trays: { menu: Electron.Menu }[] };
      trays[0]?.menu.items.find(({ label }) => label === "Salir")?.click();
      app.emit("second-instance", {}, [process.execPath]);
    }, file)
    .catch(() => {});
  await closed;

  const { execPath, args } = JSON.parse(readFileSync(file, "utf8"));
  expect(execPath).toMatch(/electron/i);
  expect(args.length).toBeGreaterThan(0);
  expect(args).not.toContain("--hidden");
});

test("al apagar la computadora, la app se detiene y termina sola", async ({
  openApp,
  startApi,
}) => {
  const app = await openApp(await startApi(fakeApi().listener), { sessionToken: "t" });
  await expect(home(await app.firstWindow())).toBeVisible();
  await closeWindow(app);

  // Lo que emite Electron: en Windows, la ventana; en macOS y Linux, el monitor de energía.
  const closed = app.waitForEvent("close");
  const event = "session-end" as "closed";
  await (await mainWindow(app))
    .evaluate((own, event) => own.emit(event, { preventDefault() {} }), event)
    .catch(() => {});
  await closed;
});

test("sin bandeja la ventana se minimiza al cerrarla, y Ajustes lo dice una vez", async ({
  openApp,
  startApi,
}) => {
  const apiUrl = await startApi(fakeApi().listener);
  const app = await openApp(apiUrl, { sessionToken: "t", hasTray: false });
  const window = await app.firstWindow();
  await expect(home(window)).toBeVisible();
  await catchNotifications(app);
  expect(await trayText(app)).toBeNull();

  await openAccountMenu(window);
  await window.getByRole("button", { name: "Ajustes" }).click();
  const ajustes = window.getByRole("dialog", { name: "Ajustes" });
  const notice = ajustes.getByText("Tu escritorio no muestra iconos de bandeja");
  await expect(notice).toBeVisible();
  await ajustes.getByRole("button", { name: "Entendido" }).click();
  await expect(notice).toHaveCount(0);
  await expect(ajustes.getByRole("switch", { name: "Esta PC descarga episodios" })).toBeFocused();

  await closeWindow(app);
  await expect
    .poll(async () => (await mainWindow(app)).evaluate((own) => own.isMinimized()))
    .toBe(true);
  expect(await notifications(app)).toEqual([]);
  await app.close();

  const reopened = await openApp(apiUrl, { hasTray: false });
  const newWindow = await reopened.firstWindow();
  await openAccountMenu(newWindow);
  await newWindow.getByRole("button", { name: "Ajustes" }).click();
  await expect(
    newWindow.getByText("rice-anime arranca con la ventana minimizada al encender la computadora."),
  ).toBeVisible();
  await expect(newWindow.getByText("Tu escritorio no muestra iconos de bandeja")).toHaveCount(0);
});
