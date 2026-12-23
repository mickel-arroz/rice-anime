import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import { _electron, test as base, type ElectronApplication } from "@playwright/test";

// Sin barra final: en Windows, `\"` escaparía la comilla y Electron mezclaría la ruta con el
// argumento siguiente.
const appDir = resolve(import.meta.dirname, "..");

interface Fixtures {
  /**
   * Abre la app compilada apuntando a `apiUrl`. Los datos son propios de cada test y empiezan
   * vacíos; volver a abrirla en el mismo test los conserva. Con `sessionToken` entra con esa
   * sesión, como en desarrollo.
   */
  openApp: (apiUrl: string, sessionToken?: string) => Promise<ElectronApplication>;
  /** Levanta una API falsa en un puerto libre y devuelve su URL. */
  startApi: (listener: RequestListener) => Promise<string>;
}

export const test = base.extend<Fixtures>({
  openApp: async ({}, use, testInfo) => {
    const opened: ElectronApplication[] = [];
    await use(async (apiUrl, sessionToken = "") => {
      const app = await _electron.launch({
        args: [appDir, `--user-data-dir=${testInfo.outputPath("user-data")}`],
        env: {
          ...(process.env as Record<string, string>),
          RICE_ANIME_API_URL: apiUrl,
          RICE_ANIME_SESSION_TOKEN: sessionToken,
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
