import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer, type RequestListener } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import {
  _electron,
  test as base,
  type ElectronApplication,
  type Page,
  type TestInfo,
} from "@playwright/test";

// Sin barra final: en Windows, `\"` escaparía la comilla y Electron mezclaría la ruta con el
// argumento siguiente.
const appDir = resolve(import.meta.dirname, "..");

// En Node, el paquete `electron` exporta la ruta de su ejecutable.
const electronPath = createRequire(import.meta.url)("electron") as string;

/** Puerto 1: reservado, nadie escucha ahí. */
const nowhere = "http://127.0.0.1:1/";

const testEnv = {
  ...(process.env as Record<string, string>),
  RICE_ANIME_JKANIME_URL: nowhere,
  // Registrar el protocolo cambiaría el sistema de quien corre los tests.
  RICE_ANIME_SKIP_PROTOCOL: "1",
};

const appArgs = (testInfo: TestInfo) => [
  appDir,
  `--user-data-dir=${testInfo.outputPath("user-data")}`,
  // Ninguna ventana sale a internet: ni a jkanime, ni a los sitios que enlazan sus páginas.
  "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
];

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
      /** Dirección del jkanime falso. Sin ella, nada responde. */
      jkanimeUrl?: string;
    },
  ) => Promise<ElectronApplication>;
  /** Hace lo que el sistema con un enlace y la app ya abierta. Espera a que la segunda termine. */
  openAgain: (link: string) => Promise<void>;
  /** Levanta una API falsa en un puerto libre y devuelve su URL. */
  startApi: (listener: RequestListener) => Promise<string>;
}

export const test = base.extend<Fixtures>({
  openApp: async ({}, use, testInfo) => {
    const opened: ElectronApplication[] = [];
    await use(async (apiUrl, options = {}) => {
      const { sessionToken = "", link, deliversLinks = true, jkanimeUrl = nowhere } = options;
      const app = await _electron.launch({
        args: [...appArgs(testInfo), ...(link ? [link] : [])],
        env: {
          ...testEnv,
          RICE_ANIME_SKIP_PROTOCOL: deliversLinks ? "1" : "",
          RICE_ANIME_API_URL: apiUrl,
          RICE_ANIME_SESSION_TOKEN: sessionToken,
          RICE_ANIME_JKANIME_URL: jkanimeUrl,
        },
        // Playwright simula el tema claro si no se le dice que respete el de la app.
        colorScheme: null,
        // Menor que el límite del test, para que Playwright cierre una app que no arrancó.
        timeout: 15_000,
      });
      opened.push(app);
      return app;
    });
    await Promise.all(opened.map((app) => app.close()));
  },
  openAgain: async ({}, use, testInfo) => {
    await use(async (link) => {
      const second = spawn(electronPath, [...appArgs(testInfo), link], { env: testEnv });
      await once(second, "exit");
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
});

/** La pantalla con una sesión iniciada. */
export const home = (window: Page) => window.getByRole("region", { name: "Estoy viendo" });

/** Abre el menú del avatar, con las tarjetas "Tu cuenta" y "Este Dispositivo". */
export const openAccountMenu = (window: Page) =>
  window.getByRole("button", { name: "Tu cuenta y este Dispositivo" }).click();

export const loginButton = (window: Page) =>
  window.getByRole("button", { name: "Iniciar sesión con Google" });
