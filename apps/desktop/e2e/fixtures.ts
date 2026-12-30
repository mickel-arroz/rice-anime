import { type ChildProcess, spawn } from "node:child_process";
import { type EventEmitter, once } from "node:events";
import { existsSync, readFileSync } from "node:fs";
import { createServer, type RequestListener } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import { text } from "node:stream/consumers";
import { pathToFileURL } from "node:url";
import {
  _electron,
  test as base,
  type ElectronApplication,
  expect,
  type Page,
  type TestInfo,
} from "@playwright/test";
import { quitTimeoutMs, type SitioId } from "@rice-anime/shared";
import type { DesktopApi, Theme } from "../src/shared/ipc.ts";

// Sin barra final: en Windows, `\"` escaparía la comilla y Electron mezclaría la ruta con el
// argumento siguiente.
const appDir = resolve(import.meta.dirname, "..");

// En Node, el paquete `electron` exporta la ruta de su ejecutable.
const electronPath = createRequire(import.meta.url)("electron") as string;

/** En la PC de quien corre los tests, las ventanas no salen a la vista. En CI nadie las mira, pero se tapan. */
const windows = process.env.CI ? "real-mouse.cjs" : "offscreen.cjs";

const preloaded = [
  ...["uncaught.cjs", "quit.cjs", "tray.cjs"],
  ...["login-items.cjs", "disk-space.cjs", "no-page.cjs", windows],
].flatMap((file) => ["-r", resolve(import.meta.dirname, file)]);
const uncaughtFile = (testInfo: TestInfo) => testInfo.outputPath("excepciones.txt");

/** Puerto 1: reservado, nadie escucha ahí. */
const nowhere = "http://127.0.0.1:1/";

const testEnv = (testInfo: TestInfo) => ({
  ...(process.env as Record<string, string>),
  RICE_ANIME_UNCAUGHT_FILE: uncaughtFile(testInfo),
  RICE_ANIME_ANIMEAV1_URL: nowhere,
  RICE_ANIME_ANIMEFLV_URL: nowhere,
  RICE_ANIME_JKANIME_URL: nowhere,
  // Responde siempre, sin salir a internet.
  RICE_ANIME_ONLINE_URL: "data:,",
  // Registrar el protocolo cambiaría el sistema de quien corre los tests.
  RICE_ANIME_SKIP_PROTOCOL: "1",
  // El Linux de la CI no tiene bandeja.
  RICE_ANIME_TRAY: "supported",
  // En Linux, ahí se anota que la app arranca con el sistema.
  XDG_CONFIG_HOME: testInfo.outputPath("config"),
});

const appArgs = (testInfo: TestInfo) => [
  appDir,
  `--user-data-dir=${testInfo.outputPath("user-data")}`,
  // Ninguna ventana sale a internet: ni a los Sitios, ni a lo que enlazan sus páginas.
  "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
  // Con las animaciones de Windows apagadas, como en la CI, Chromium mueve de golpe lo que el CSS pide suave.
  "--enable-smooth-scrolling",
  // Las medidas no dependen de la escala de la pantalla de quien corre los tests: ampliada, salen decimales.
  "--force-device-scale-factor=1",
];

const apiDir = resolve(import.meta.dirname, "../../api/src");
const googleStub = pathToFileURL(resolve(import.meta.dirname, "google-stub.ts")).href;

/** Espera a que la API local diga su dirección. Si termina antes, el test falla ahí y no más tarde. */
async function apiUrlFrom(output: AsyncIterable<unknown>) {
  let text = "";
  for await (const chunk of output) {
    text += String(chunk);
    const url = /API local en (\S+)\s/.exec(text)?.[1];
    if (url) return url;
  }
  throw new Error(`La API local terminó sin escuchar:\n${text}`);
}

const localDb = (testInfo: TestInfo) => ({ LOCAL_DB_PATH: testInfo.outputPath("api.db") });

/** La ventana de la app, y no una de jkanime. */
async function ownWindow(app: ElectronApplication) {
  let own: Page | undefined;
  await expect
    .poll(() => {
      own = app.windows().find((page) => page.url().startsWith("file:"));
      return own !== undefined;
    })
    .toBe(true);
  return own as Page;
}

/** Esa ventana en Electron. `getAllWindows()` no las da en orden, y puede haber ocultas de jkanime. */
export const mainWindow = async (app: ElectronApplication) =>
  app.browserWindow(await app.firstWindow());

/** Lo que hace el Usuario con la "X". `page.close()` la quitaría sin preguntarle a la app. */
export const closeWindow = async (app: ElectronApplication) =>
  (await mainWindow(app)).evaluate((own) => own.close());

/** Cambia el espacio libre que ve la app. */
export const setFreeBytes = (app: ElectronApplication, freeBytes: number) =>
  app.evaluate((_electron, freeBytes) => {
    Object.assign((globalThis as unknown as { disk: object }).disk, { freeBytes });
  }, freeBytes);

/** Las veces que la app miró el espacio libre. */
export const freeBytesReads = (app: ElectronApplication) =>
  app.evaluate(() => (globalThis as unknown as { disk: { reads: number } }).disk.reads);

type FakeTray = EventEmitter & { text: string; menu: Electron.Menu; image: Electron.NativeImage };
type Trays = { trays: FakeTray[] };

/** Lo que dice el icono de la bandeja, o `null` si no está. */
export const trayText = (app: ElectronApplication) =>
  app.evaluate(() => (globalThis as unknown as Trays).trays[0]?.text ?? null);

/** El dibujo del icono, para compararlo con otro. */
export const trayImage = (app: ElectronApplication) =>
  app.evaluate(() => (globalThis as unknown as Trays).trays[0]?.image.toDataURL());

/** Lo que trae su menú, con las líneas que se pueden pulsar. */
export const trayMenu = (app: ElectronApplication) =>
  app.evaluate(() =>
    (globalThis as unknown as Trays).trays[0]?.menu.items
      .filter(({ type }) => type !== "separator")
      .map(({ label, enabled }) => ({ label, enabled })),
  );

/** Pulsa el icono. Cuando a la app le toque atenderlo, como un clic de verdad: ver `quit.cjs`. */
export const clickTray = (app: ElectronApplication) =>
  app.evaluate(() => {
    const [icon] = (globalThis as unknown as Trays).trays;
    setImmediate(() => icon?.emit("click"));
  });

/** Pulsa una línea de su menú, igual. */
export const chooseInTray = (app: ElectronApplication, label: string) =>
  app.evaluate((_electron, label) => {
    const items = (globalThis as unknown as Trays).trays[0]?.menu.items;
    const item = items?.find((item) => item.label === label);
    setImmediate(() => item?.click());
  }, label);

/** Lo que se le da a la app para terminar lo suyo: lo que ella misma se da, y algo más. */
const ownEndMs = quitTimeoutMs + 5_000;
/**
 * Lo que se le da después al sistema para cerrar el proceso. Con la CPU ocupada del todo, Windows ha tardado
 * más de un minuto en cerrar un Electron que ya no tenía nada que hacer, hasta con una app vacía.
 */
const processEndMs = 120_000;

interface Ending {
  /** Terminó lo suyo: ver `quit.cjs`. */
  own: Promise<unknown>;
  /** Terminó el proceso. */
  process: Promise<unknown>;
}

const endings = new WeakMap<ElectronApplication, Ending>();

/** Cuando ese proceso dice que terminó lo suyo. */
const ownEnd = ({ stderr }: ChildProcess) =>
  new Promise<void>((resolve) => {
    let said = "";
    stderr?.on("data", (chunk) => {
      said += String(chunk);
      if (said.includes("La app terminó lo suyo")) resolve();
    });
  });

async function within(promise: Promise<unknown>, ms: number, problem: string) {
  const { promise: tooLate, reject } = Promise.withResolvers<never>();
  const timer = setTimeout(() => reject(new Error(`${problem} en ${ms / 1000} s`)), ms);
  await Promise.race([promise, tooLate]).finally(() => clearTimeout(timer));
}

/** Espera a que termine lo suyo, y después el proceso. */
async function waitForEnd(ending: Ending) {
  await within(ending.own, ownEndMs, "La app no terminó lo suyo");
  await waitForProcess(ending);
}

/** Lo que tarde el sistema en cerrar el proceso no le cuenta al test. */
async function waitForProcess(ending: Ending) {
  const info = base.info();
  // Se lee una vez: al terminar el test, Playwright cuenta el tiempo aparte, y `timeout` no refleja los cambios.
  const { timeout } = info;
  const startedAt = Date.now();
  info.setTimeout(timeout + processEndMs);
  await within(ending.process, processEndMs, "El proceso de la app no se cerró");
  info.setTimeout(timeout + Date.now() - startedAt);
}

/** Le pide a la app que salga, y espera a que termine. */
export async function quitWith(app: ElectronApplication, ask: () => Promise<unknown>) {
  // Puede cerrarse antes de responder.
  ask().catch(() => {});
  await waitForEnd(endings.get(app) as Ending);
}

/** Sale desde la bandeja, y espera a que la app termine. */
export const quitFromTray = (app: ElectronApplication) =>
  quitWith(app, () => chooseInTray(app, "Salir"));

/** Termina su proceso de golpe, como el Administrador de tareas: la app no se entera. */
export async function killApp(app: ElectronApplication) {
  // Desde dentro: en Windows, `app.process()` es la consola que lo abrió. No llega a responder.
  app.evaluate(() => process.kill(process.pid, "SIGKILL")).catch(() => {});
  await waitForProcess(endings.get(app) as Ending);
}

/**
 * La lista de Sitios activos, para la API local o para la app. Sin decirla es siempre esta, y no la de verdad: apagar
 * un Sitio, o añadir otro, no hace fallar a ninguna prueba.
 */
const activosEnv = (activos: readonly SitioId[] = ["animeav1", "jkanime"]) => ({
  RICE_ANIME_SITIOS_ACTIVOS: activos.join(","),
});

interface Fixtures {
  /**
   * Abre la app compilada apuntando a `apiUrl`. Los datos son propios de cada test y empiezan
   * vacíos; volver a abrirla en el mismo test los conserva. Con `sessionToken` entra con esa
   * sesión, como en desarrollo; con `link`, como si el sistema la abriera por ese enlace. Con
   * `deliversLinks: false`, el test no se encarga de los enlaces: en Windows cambiaría el sistema.
   */
  openApp: (
    apiUrl: string,
    options?: {
      sessionToken?: string;
      link?: string;
      deliversLinks?: boolean;
      /** Dirección del AnimeAV1 falso, con la barra final. Sin ella, nada responde. */
      animeav1Url?: string;
      /** La del AnimeFLV falso, igual. */
      animeflvUrl?: string;
      /** La del jkanime falso, igual. */
      jkanimeUrl?: string;
      /** Los Sitios activos que trae la app, por prioridad. Después manda la API: los suyos van en `startRealApi`. */
      activos?: readonly SitioId[] | undefined;
      /** Lo que la app pide para saber si hay internet. Sin ella, siempre hay. */
      onlineUrl?: string | undefined;
      /** Como en un Linux que no muestra iconos de bandeja. */
      hasTray?: boolean;
      /** Como la arranca el sistema al iniciar la sesión. */
      isHiddenStart?: boolean;
      /** Con `false`, la ventana se abre sin su página y no le pide nada a la app; `firstWindow` no responde. */
      hasPage?: boolean;
    },
  ) => Promise<ElectronApplication>;
  /**
   * Hace lo que el sistema al abrir la app otra vez: con un enlace, con `--hidden` o sin nada. Espera
   * a que la segunda termine.
   */
  openAgain: (arg?: string) => Promise<void>;
  /** Levanta una API falsa en un puerto libre y devuelve su URL. */
  startApi: (listener: RequestListener) => Promise<string>;
  /** Levanta la API local de verdad, con una base nueva y un Google falso. */
  startRealApi: (options?: {
    google?: boolean;
    /** Los Sitios activos de la API, por prioridad. */
    activos?: readonly SitioId[] | undefined;
  }) => Promise<string>;
  /** Siembra en esa base una sesión y devuelve su token. */
  seedSession: () => Promise<string>;
}

export const test = base.extend<Fixtures>({
  openApp: async ({}, use, testInfo) => {
    const opened: ElectronApplication[] = [];
    await use(async (apiUrl, options = {}) => {
      const {
        sessionToken = "",
        link,
        deliversLinks = true,
        animeav1Url = nowhere,
        animeflvUrl = nowhere,
        jkanimeUrl = nowhere,
        activos,
        onlineUrl,
        hasTray = true,
        isHiddenStart = false,
        hasPage = true,
      } = options;
      const app = await _electron.launch({
        args: [
          ...preloaded,
          ...appArgs(testInfo),
          ...(isHiddenStart ? ["--hidden"] : []),
          ...(link ? [link] : []),
        ],
        env: {
          ...testEnv(testInfo),
          RICE_ANIME_SKIP_PROTOCOL: deliversLinks ? "1" : "",
          RICE_ANIME_API_URL: apiUrl,
          RICE_ANIME_SESSION_TOKEN: sessionToken,
          RICE_ANIME_ANIMEAV1_URL: animeav1Url,
          RICE_ANIME_ANIMEFLV_URL: animeflvUrl,
          RICE_ANIME_JKANIME_URL: jkanimeUrl,
          RICE_ANIME_TRAY: hasTray ? "supported" : "missing",
          ...(onlineUrl && { RICE_ANIME_ONLINE_URL: onlineUrl }),
          ...activosEnv(activos),
          ...(!hasPage && { RICE_ANIME_NO_PAGE: "1" }),
        },
        // Playwright simula el tema claro si no se le dice que respete el de la app.
        colorScheme: null,
        // Menor que el límite del test, para que Playwright cierre una app que no arrancó.
        timeout: 15_000,
      });
      opened.push(app);
      let hasEnded = false;
      const ended = new Promise<void>((resolve) => {
        app.once("close", () => {
          hasEnded = true;
          resolve();
        });
      });
      endings.set(app, { own: ownEnd(app.process()), process: ended });
      const close = app.close.bind(app);
      app.close = async () => {
        if (!hasEnded) await quitWith(app, close);
      };
      // La primera puede ser una oculta de un Sitio, si la Revisión empieza al abrir.
      app.firstWindow = () => ownWindow(app);
      return app;
    });
    await Promise.all(opened.map((app) => app.close()));
    const file = uncaughtFile(testInfo);
    if (!existsSync(file)) return;
    throw new Error(
      `Excepciones sin capturar en el proceso principal:\n${readFileSync(file, "utf8")}`,
    );
  },
  openAgain: async ({}, use, testInfo) => {
    await use(async (arg) => {
      const second = spawn(
        electronPath,
        [...preloaded, ...appArgs(testInfo), ...(arg ? [arg] : [])],
        {
          env: testEnv(testInfo),
        },
      );
      await waitForEnd({ own: ownEnd(second), process: once(second, "exit") });
    });
  },
  startApi: async ({}, use) => {
    const servers: ReturnType<typeof createServer>[] = [];
    await use(async (listener) => {
      const server = createServer(listener);
      servers.push(server);
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    });
    for (const server of servers) {
      server.closeAllConnections();
      server.close();
    }
  },
  startRealApi: async ({ openApp: _ }, use, testInfo) => {
    const started: ReturnType<typeof spawn>[] = [];
    await use(async ({ google = true, activos } = {}) => {
      const api = spawn(process.execPath, ["--import", googleStub, resolve(apiDir, "local.ts")], {
        env: {
          ...process.env,
          ...localDb(testInfo),
          ...activosEnv(activos),
          // Lo elige el sistema al escuchar. Buscar antes uno libre deja que otro test se lo quede.
          PORT: "0",
          GOOGLE_CLIENT_ID: google ? "cliente-de-prueba" : "",
          GOOGLE_CLIENT_SECRET: google ? "secreto-de-prueba" : "",
        },
        stdio: ["ignore", "pipe", "inherit"],
      });
      started.push(api);
      return await apiUrlFrom(api.stdout);
    });
    for (const api of started) {
      if (api.exitCode !== null) continue;
      api.kill();
      await once(api, "exit");
    }
  },
  seedSession: async ({}, use, testInfo) => {
    await use(async () => {
      const seed = spawn(process.execPath, [resolve(apiDir, "seed-local.ts")], {
        env: { ...process.env, ...localDb(testInfo) },
        stdio: ["ignore", "pipe", "pipe"],
      });
      const [stdout, stderr, [code, signal]] = await Promise.all([
        text(seed.stdout),
        text(seed.stderr),
        once(seed, "close"),
      ]);
      // El token sale cuando la sesión ya está guardada. En Windows, libSQL a veces revienta después, al
      // terminar el proceso (0xC0000005, sin decir nada): https://github.com/tursodatabase/libsql-js/issues/231
      const token = /RICE_ANIME_SESSION_TOKEN=(\S+)/.exec(stdout)?.[1];
      if (token) return token;
      throw new Error(`La siembra no dio un token (${signal ?? code}):\n${stdout}${stderr}`);
    });
  },
});

/** La pantalla con una sesión iniciada. */
export const home = (window: Page) => window.getByRole("region", { name: "Estoy viendo" });

/** Abre el menú del avatar. */
export const openAccountMenu = (window: Page) =>
  window.getByRole("button", { name: "Tu cuenta y este Dispositivo" }).click();
/** Las filas que hacen algo, con ese menú abierto. */
export const accountItem = (window: Page, name: string | RegExp) =>
  window.getByRole("menuitem", { name, exact: true });

export const loginButton = (window: Page) =>
  window.getByRole("button", { name: "Iniciar sesión con Google" });

export const setTheme = (window: Page, theme: Theme) =>
  window.evaluate(
    (theme) => (globalThis as unknown as { riceAnime: DesktopApi }).riceAnime.setTheme(theme),
    theme,
  );

/** Vuelve a la ventana dos minutos después, cuando ya toca comprobar la sesión otra vez. */
export const focusLater = (app: ElectronApplication) =>
  app.evaluate(({ app }) => {
    const now = Date.now;
    Date.now = () => now() + 120_000;
    app.emit("browser-window-focus");
  });

/** Responde las imágenes de los Sitios sin salir a internet. */
export const answerImages = (window: Page) =>
  window.route(
    /^https:\/\/(cdn\.jkdesa\.com|cdn\.animeav1\.com|animeflv\.at\/wp-content\/uploads)\//,
    (route) =>
      route.fulfill({
        contentType: "image/gif",
        body: Buffer.from("R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==", "base64"),
      }),
  );

/**
 * Quién tiene el foco lo decide el sistema, y varía al correr los tests: aquí se fija. Desde entonces, la app
 * tampoco se entera si el sistema se lo da a otra; por ejemplo, al cerrarse la ventana de otro test.
 */
export const setFocused = async (app: ElectronApplication, focused: boolean) =>
  app.evaluate(
    ({ app, BrowserWindow }, window) => {
      BrowserWindow.getFocusedWindow = () => window;
      const { emit } = Object.getPrototypeOf(app) as typeof app;
      app.emit = (event: string, ...args: unknown[]) => {
        const isOther = event === "browser-window-focus" && args.length > 1 && args[1] !== window;
        return !isOther && Reflect.apply(emit, app, [event, ...args]);
      };
    },
    focused ? await mainWindow(app) : null,
  );

export const visibleWindows = (app: ElectronApplication) =>
  app.evaluate(
    ({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w.isVisible()).length,
  );

/** La página de la ventana de verificación de un Sitio falso, que es la única visible de él. */
export async function verificationPage(app: ElectronApplication, siteUrl: string) {
  let found: Page | undefined;
  await expect
    .poll(async () => {
      for (const page of app.windows()) {
        if (!page.url().startsWith(siteUrl)) continue;
        // La oculta que encontró el reto puede seguir en la lista mientras se cierra.
        const isVisible = await app
          .browserWindow(page)
          .then((window) => window.evaluate((w: Electron.BrowserWindow) => w.isVisible()))
          .catch(() => false);
        if (isVisible) found = page;
      }
      return found !== undefined;
    })
    .toBe(true);
  return found as Page;
}

/** Guarda las notificaciones que habrían salido en la pantalla. */
export const catchNotifications = (app: ElectronApplication) =>
  app.evaluate(({ Notification }) => {
    const shown: Electron.Notification[] = [];
    Object.assign(globalThis, { shownNotifications: shown });
    Notification.prototype.show = function () {
      shown.push(this);
    };
  });
type Shown = { shownNotifications: Electron.Notification[] };
export const notifications = (app: ElectronApplication) =>
  app.evaluate(() =>
    (globalThis as unknown as Shown).shownNotifications.map(({ title, body }) => [title, body]),
  );

/** Pulsa la que lleva ese título. */
export const clickNotification = (app: ElectronApplication, title: string) =>
  app.evaluate((_electron, title) => {
    const { shownNotifications } = globalThis as unknown as Shown;
    shownNotifications.find((one) => one.title === title)?.emit("click");
  }, title);

/** Lo que se abriría en el navegador, que en las pruebas no se abre. Devuelve cómo leerlo. */
export async function catchLinks(app: ElectronApplication) {
  await app.evaluate(({ shell }) => {
    const urls: string[] = [];
    Object.assign(globalThis, { urls });
    shell.openExternal = async (url) => {
      urls.push(url);
    };
  });
  return () => app.evaluate(() => (globalThis as unknown as { urls: string[] }).urls);
}
