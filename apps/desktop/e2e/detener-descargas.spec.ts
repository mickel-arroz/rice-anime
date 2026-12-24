import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import type { RequestListener } from "node:http";
import { type ElectronApplication, expect, type Page } from "@playwright/test";
import { sampleHls } from "../src/main/descargas/testing.ts";
import { activateDownloads, card, panel, test } from "./anime-fixtures.ts";
import { episodioPage } from "./fake-jkanime.ts";
import { openAccountMenu } from "./fixtures.ts";

type Way = (app: ElectronApplication, window: Page) => Promise<void>;
const ways: Record<string, Way> = {
  "desactivar la descarga": async (_app, window) => {
    await window.getByRole("button", { name: "Ver Descargas" }).click();
    await window.getByRole("button", { name: "Ajustes", exact: true }).click();
    await window.getByRole("switch", { name: "Esta PC descarga episodios" }).click();
  },
  "salir el Usuario": async (_app, window) => {
    await openAccountMenu(window);
    await window.getByRole("button", { name: "Cerrar sesión" }).click();
  },
  "cerrar la ventana": async (app, window) => {
    const closed = app.waitForEvent("close");
    await window.close();
    await closed;
  },
};

/** Los programas que tiene abiertos la app. */
const programs = (app: ElectronApplication) =>
  app.evaluate(() => {
    type Handle = { pid?: number; spawnfile?: string };
    const { _getActiveHandles } = process as unknown as { _getActiveHandles(): Handle[] };
    return _getActiveHandles.call(process).flatMap(({ pid, spawnfile }) => {
      return pid && spawnfile ? [{ pid, name: spawnfile }] : [];
    });
  });
const isAlive = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};
const countWindows = (app: ElectronApplication) =>
  app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);

for (const [name, stop] of Object.entries(ways)) {
  test.describe(`al ${name}`, () => {
    test.skip(
      name === "cerrar la ventana" && process.platform === "darwin",
      "En macOS la app sigue abierta y la Descarga continúa",
    );

    test("no queda ffmpeg trabajando, ni la Descarga cuenta como fallida", async ({
      opened: { site, app, window },
      startApi,
    }, testInfo) => {
      const dir = testInfo.outputPath("videos");
      mkdirSync(dir);
      const files = sampleHls(dir, "video");
      const origin = await startApi((({ url = "" }, response) => {
        if (url === "/ver") {
          response.setHeader("content-type", "text/html");
          return response.end('<script>fetch("/video.m3u8")</script>');
        }
        // El último segmento no llega nunca.
        if (url === "/video-3.ts") return;
        response.writeHead(files[url] ? 200 : 404).end(files[url]);
      }) as RequestListener);
      site.episodio = episodioPage({ VOE: `${origin}/ver` }, "0.01 MB");
      await activateDownloads(app, window);
      await follow(window);
      const isFfmpeg = ({ name }: { name: string }) => /ffmpeg(\.exe)?$/.test(name);
      await expect
        .poll(async () => (await programs(app)).filter(isFfmpeg).length, { timeout: 20_000 })
        .toBe(1);
      const [ffmpeg] = (await programs(app)).filter(isFfmpeg);

      await stop(app, window);
      await expect.poll(() => isAlive(ffmpeg?.pid ?? 0)).toBe(false);
      expect(failed(testInfo.outputPath("user-data"))).toEqual([]);
    });

    test("con la lista HLS en pausa por un corte, no quedan ffmpeg ni ventanas", async ({
      opened: { site, app, window, internet },
      startApi,
    }, testInfo) => {
      const dir = testInfo.outputPath("videos");
      mkdirSync(dir);
      const files = sampleHls(dir, "video");
      const origin = await startApi((({ url = "", socket }, response) => {
        if (url === "/ver") {
          response.setHeader("content-type", "text/html");
          return response.end('<script>fetch("/video.m3u8")</script>');
        }
        if (url === "/video-3.ts") {
          internet.isDown = true;
          return socket.destroy();
        }
        response.writeHead(files[url] ? 200 : 404).end(files[url]);
      }) as RequestListener);
      site.episodio = episodioPage({ VOE: `${origin}/ver` }, "0.01 MB");
      await activateDownloads(app, window);
      await follow(window);
      await expect(window.getByText("No hay conexión a internet").first()).toBeVisible({
        timeout: 20_000,
      });
      const isFfmpeg = ({ name }: { name: string }) => /ffmpeg(\.exe)?$/.test(name);
      // Sigue abierto, esperando el segmento: es la pausa, y no la cola entre intentos.
      const running = (await programs(app)).filter(isFfmpeg);
      expect(running).toHaveLength(1);

      await stop(app, window);
      await expect.poll(() => isAlive(running[0]?.pid ?? 0)).toBe(false);
      if (name !== "cerrar la ventana") await expect.poll(() => countWindows(app)).toBe(1);
      expect(failed(testInfo.outputPath("user-data"))).toEqual([]);
    });

    test("no queda ninguna ventana de los reproductores", async ({
      opened: { site, app, window },
      startApi,
    }, testInfo) => {
      const asked = Promise.withResolvers<void>();
      // El reproductor no contesta nunca.
      const origin = await startApi(() => asked.resolve());
      site.episodio = episodioPage({ VOE: `${origin}/ver` });
      await activateDownloads(app, window);
      await follow(window);
      await asked.promise;
      expect(await countWindows(app)).toBeGreaterThan(1);

      await stop(app, window);
      // Al cerrar la ventana, que la app termine ya dice que no quedó ninguna.
      if (name !== "cerrar la ventana") await expect.poll(() => countWindows(app)).toBe(1);
      expect(failed(testInfo.outputPath("user-data"))).toEqual([]);
    });
  });
}

/** Lo que el registro de esta PC da por fallido. */
function failed(userData: string) {
  const file = readdirSync(userData).find((name) => name.startsWith("descargas-"));
  if (!file) return [];
  const registro = JSON.parse(readFileSync(`${userData}/${file}`, "utf8")) as { status: string }[];
  return registro.filter(({ status }) => status === "failed");
}

async function follow(window: Page) {
  await card(window).click();
  await panel(window).getByRole("button", { name: "Estoy viendo" }).click();
  await panel(window).getByRole("radio", { name: "Episodio 12", exact: true }).click();
  await panel(window).getByRole("button", { name: "Seguir desde el 12" }).click();
  await expect(panel(window).getByRole("button", { name: "Dejar de ver" })).toBeVisible();
  await panel(window).getByRole("button", { name: "Cerrar" }).click();
}
