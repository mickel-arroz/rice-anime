import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { RequestListener } from "node:http";
import { join } from "node:path";
import { type ElectronApplication, expect, type Page } from "@playwright/test";
import { test as animeTest } from "./anime-fixtures.ts";
import { verificationPage, visibleWindows } from "./fake-jkanime.ts";
import { closeWindow, home, mainWindow, openAccountMenu, test, trayText } from "./fixtures.ts";

const isLinux = process.platform === "linux";

/** API falsa con una sesión y nada que descargar. Cuenta las Sincronizaciones. */
function fakeApi() {
  const api = { syncs: 0 };
  const listener: RequestListener = (request, response) => {
    const now = new Date().toISOString();
    const answers: Record<string, unknown> = {
      "/dispositivo": {
        id: "0b7e6a52-3c1d-4f0a-9a55-5d1c3f1f2a10",
        name: "PC-DE-ANA",
        os: isLinux ? "Linux" : "Windows 11",
        linkedAt: now,
        lastSeenAt: now,
        downloadsSince: now,
      },
      "/descargas": [],
    };
    if (request.url === "/descargas") api.syncs++;
    const usuario = { id: "u1", name: "Ana Pérez", email: "ana@example.com", photoUrl: null };
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify(answers[request.url ?? ""] ?? usuario));
  };
  return { api, listener };
}

test("arrancada por el sistema trabaja sin ventana a la vista, y al abrirla se ve", async ({
  openApp,
  openAgain,
  startApi,
}) => {
  const { api, listener } = fakeApi();
  const app = await openApp(await startApi(listener), { sessionToken: "t", isHiddenStart: true });

  await expect.poll(() => trayText(app)).toBe("rice-anime");
  await expect.poll(() => api.syncs).toBeGreaterThan(0);
  expect(await visibleWindows(app)).toBe(0);

  // El sistema la vuelve a arrancar: nadie pidió verla.
  await openAgain("--hidden");
  expect(await visibleWindows(app)).toBe(0);

  await openAgain();
  await expect.poll(() => visibleWindows(app)).toBe(1);
  await expect(home(await app.firstWindow())).toBeVisible();
});

test("arrancada por el sistema sin bandeja, queda minimizada y a mano", async ({
  openApp,
  startApi,
}) => {
  const app = await openApp(await startApi(fakeApi().listener), {
    sessionToken: "t",
    hasTray: false,
    isHiddenStart: true,
  });
  const isMinimized = async () => (await mainWindow(app)).evaluate((own) => own.isMinimized());
  expect(await isMinimized()).toBe(false);
  expect(await visibleWindows(app)).toBe(0);
  // Cada segundo de espera a la bandeja, en un instante.
  await app.evaluate(() => {
    const { setTimeout } = globalThis;
    Object.assign(globalThis, {
      setTimeout: (run: () => void, ms?: number, ...args: []) =>
        setTimeout(run, ms === 1000 ? 1 : ms, ...args),
    });
  });

  await expect.poll(isMinimized).toBe(true);
  await expect(home(await app.firstWindow())).toBeVisible();
});

type Notified = { notification?: Electron.Notification };

animeTest.describe("con una verificación pendiente", () => {
  animeTest.use({ failingAtOpen: "POST /revision/lock" });

  animeTest(
    "arrancada por el sistema la notifica, y al pulsarla solo se abre esa ventana",
    async ({ opened: { site, api, reopenApp, jkanimeUrl } }) => {
      site.protected = true;
      api.failing = null;
      const app = await reopenApp({ isHiddenStart: true });
      await app.evaluate(({ Notification }) => {
        Notification.prototype.show = function () {
          Object.assign(globalThis, { notification: this });
        };
      });
      const title = () =>
        app.evaluate(() => (globalThis as unknown as Notified).notification?.title);
      await expect.poll(title).toBe("Hay que pasar la verificación de jkanime");
      expect(await trayText(app)).toBe("jkanime pide una verificación");
      expect(await visibleWindows(app)).toBe(0);

      await app.evaluate(() => {
        (globalThis as unknown as Notified).notification?.emit("click");
      });
      await verificationPage(app, jkanimeUrl);
      expect(await visibleWindows(app)).toBe(1);
    },
  );
});

type LoginItem = { name: string; path: string; args: string[]; enabled: boolean };
type Double = { loginItems: { entries: LoginItem[]; isRefusing: boolean } };

/** Cómo arrancaría la app con el sistema, o `null` si no lo hace. */
async function launchCommand(app: ElectronApplication, config: string) {
  if (!isLinux) {
    return app.evaluate(() => {
      const [entry] = (globalThis as unknown as Double).loginItems.entries;
      return entry ? [entry.path, ...entry.args].join(" ") : null;
    });
  }
  try {
    const file = join(config, "autostart", "rice-anime-dev.desktop");
    return /^Exec=(.*)$/m.exec(readFileSync(file, "utf8"))?.[1]?.replaceAll('"', "") ?? null;
  } catch {
    return null;
  }
}

/** El Usuario lo desactiva fuera de la app: en el Administrador de tareas o en su escritorio. */
async function disableOutside(app: ElectronApplication, config: string) {
  if (isLinux) {
    const file = join(config, "autostart", "rice-anime-dev.desktop");
    writeFileSync(file, `${readFileSync(file, "utf8")}Hidden=true\n`);
  } else {
    await app.evaluate(() => {
      for (const entry of (globalThis as unknown as Double).loginItems.entries) {
        entry.enabled = false;
      }
    });
  }
}

/** El sistema no acepta cambios. */
async function refuseChanges(app: ElectronApplication, config: string) {
  if (isLinux) {
    rmSync(join(config, "autostart"), { recursive: true, force: true });
    mkdirSync(config, { recursive: true });
    writeFileSync(join(config, "autostart"), "");
  } else {
    await app.evaluate(() => {
      (globalThis as unknown as Double).loginItems.isRefusing = true;
    });
  }
}

test("el interruptor viene apagado, y dice siempre lo que hay en el sistema", async ({
  openApp,
  startApi,
}, testInfo) => {
  test.skip(process.platform === "darwin", "macOS solo lo admite con la app instalada");
  const config = testInfo.outputPath("config");
  const app = await openApp(await startApi(fakeApi().listener), { sessionToken: "t" });
  const window = await app.firstWindow();
  const autostart = window.getByRole("switch", { name: "Iniciar con el sistema" });
  await openAjustes(window);
  await expect(autostart).not.toBeChecked();
  await expect(
    window.getByText(
      "rice-anime arranca sola al encender la computadora, sin abrir la ventana. La encuentras en la bandeja del sistema.",
    ),
  ).toBeVisible();
  expect(await launchCommand(app, config)).toBeNull();

  await autostart.click();
  await expect(autostart).toBeChecked();
  await expect(autostart).toBeFocused();
  expect(await launchCommand(app, config)).toMatch(/electron\S* .*desktop --hidden$/i);

  await disableOutside(app, config);
  await window.getByRole("button", { name: "Cerrar", exact: true }).click();
  await openAjustes(window);
  await expect(autostart).not.toBeChecked();
  await autostart.click();
  await expect(autostart).toBeChecked();
  await autostart.click();
  await expect(autostart).not.toBeChecked();
  expect(await launchCommand(app, config)).toBeNull();

  await refuseChanges(app, config);
  await autostart.click();
  await expect(window.getByRole("dialog").getByRole("alert")).toHaveText(
    `No pudimos cambiar el inicio con el sistema ${isLinux ? "Linux" : "Windows"} no aceptó el cambio. Inténtalo de nuevo.`,
  );
  await expect(autostart).not.toBeChecked();
  await closeWindow(app);
});

async function openAjustes(window: Page) {
  await openAccountMenu(window);
  await window.getByRole("button", { name: "Ajustes" }).click();
}
