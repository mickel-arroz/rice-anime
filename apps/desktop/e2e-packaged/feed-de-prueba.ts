import { createReadStream, existsSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { basename, join } from "node:path";
import { type ElectronApplication, expect } from "@playwright/test";
import { testFeedPort, testFeedUrl, testVersionDir } from "../scripts/actualizacion-de-prueba.ts";
import type { ActualizacionesState } from "../src/shared/actualizaciones.ts";

/** Si se empaquetó otra versión a la que actualizarse (`scripts/empaquetar-actualizacion.ts`). */
export const canUpdate = process.env.CON_ACTUALIZACION === "true";

/** Hace que una copia ya instalada busque versiones en esta máquina, y no en GitHub. */
export const searchInTestFeed = (resources: string) =>
  writeFileSync(
    join(resources, "app-update.yml"),
    `provider: generic\nurl: ${testFeedUrl}\nupdaterCacheDirName: rice-anime-updater\n`,
  );

/** Publica esa versión en esta máquina. Devuelve cómo dejar de hacerlo. */
export async function publishTestVersion(version: string) {
  const dir = testVersionDir(version);
  const server = createServer((request, response) => {
    const file = join(dir, basename(new URL(request.url ?? "", testFeedUrl).pathname));
    // Solo archivos enteros: si se pide un trozo, electron-updater tiene que bajarlo todo.
    if (request.headers.range) response.writeHead(416).end();
    else if (!existsSync(file)) response.writeHead(404).end();
    else createReadStream(file).pipe(response);
  });
  await new Promise<void>((resolve) => server.listen(testFeedPort, "127.0.0.1", resolve));
  return () => {
    server.closeAllConnections();
    server.close();
  };
}

type Api = { riceAnime: Record<string, () => Promise<unknown>> };

export const actualizaciones = async (app: ElectronApplication) =>
  (await app.firstWindow()).evaluate(() =>
    (globalThis as unknown as Api).riceAnime.getActualizaciones?.(),
  ) as Promise<ActualizacionesState>;

/** Espera a que la app haya bajado sola esa versión, y a que siga en la suya. */
export async function expectReady(app: ElectronApplication, version: string) {
  await expect
    .poll(async () => (await actualizaciones(app)).status, { timeout: 120_000 })
    .toEqual({ name: "ready", version });
  expect(await app.evaluate(({ app }) => app.getVersion())).not.toBe(version);
}

/**
 * Pulsa "Reiniciar para actualizar", que está también en el login, y espera a que la app se cierre.
 */
export async function restartToUpdate(app: ElectronApplication) {
  const closed = new Promise((resolve) => app.process().once("exit", resolve));
  const window = await app.firstWindow();
  const button = window.getByRole("button", { name: "Reiniciar para actualizar" });
  await expect(button).toBeVisible();
  // La ventana puede cerrarse antes de responder.
  await button.click().catch(() => {});
  await closed;
}
