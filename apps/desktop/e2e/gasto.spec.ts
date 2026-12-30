import { renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";
import { colaRecheckMs } from "@rice-anime/shared";
import type { DesktopApi } from "../src/shared/ipc.ts";
import { activateDownloads, follow, test } from "./anime-fixtures.ts";
import { episodioPage } from "./fake-jkanime.ts";
import { fakeServidor } from "./fake-servidor.ts";
import { setFreeBytes } from "./fixtures.ts";
import {
  changeFreeBytesOnce,
  cpuDuring,
  descargasOf,
  followWithVideos,
  lookAtFolder,
  opsDuring,
  quiet,
  varyFreeBytes,
} from "./gasto.ts";
import { cardOf, dock } from "./pantalla.ts";

/* Lo que gasta la app con muchos videos ya descargados, aunque cambie el espacio libre del disco. */

// Sin una Revisión que lea los Sitios a la vez.
test.use({ failingAtOpen: "POST /revision/lock", searchedAtOpen: false });

const detalle = (window: Page, title: string) => window.getByRole("dialog", { name: title });
const openDetalle = async (window: Page, title: string) => {
  await cardOf(window, title).click();
  await expect(detalle(window, title)).toBeVisible();
};
const closeDetalle = (window: Page, title: string) =>
  detalle(window, title).getByRole("button", { name: "Cerrar", exact: true }).click();

test("abrir un Detalle cuesta las mismas operaciones de archivos, cambie o no el espacio libre", async ({
  opened,
}) => {
  const { app, window } = opened;
  const [title = ""] = (await followWithVideos(opened, 12, 24)).titles;
  const cost = async () => {
    const { total } = await opsDuring(app, 2500, () => openDetalle(window, title));
    await closeDetalle(window, title);
    return total;
  };
  // La primera vez, además, se completa con lo que registró la API.
  await cost();
  const fixed = await cost();
  expect(fixed).toBeGreaterThan(24);

  await changeFreeBytesOnce(app, 1);
  const once = await cost();
  await quiet(app);
  const stop = await varyFreeBytes(app, 50);
  const always = await cost();
  await stop();

  expect({ once, always }).toEqual({ once: fixed, always: fixed });
});

test("abrir un Detalle, Validar y comprobar todos los videos miran la Carpeta raíz una sola vez cada uno", async ({
  opened,
}) => {
  const { app, window } = opened;
  const [title = ""] = (await followWithVideos(opened, 3, 8)).titles;
  /** El espacio libre se lee una vez por comprobación. */
  const checks = async (act: () => Promise<unknown>) => {
    const ops: Record<string, number> = await opsDuring(app, 1500, act);
    return ops.statfs;
  };
  const riceAnime = (act: "validar" | "todos") =>
    window.evaluate(async (act) => {
      const { riceAnime } = globalThis as unknown as { riceAnime: DesktopApi };
      if (act === "todos") return riceAnime.resumeDescargas();
      await riceAnime.validarAnime({ sitio: "animeav1", slug: "medir-0" });
    }, act);

  expect(await checks(() => openDetalle(window, title))).toBe(1);
  await closeDetalle(window, title);
  expect(await checks(() => riceAnime("validar"))).toBe(1);
  expect(await checks(() => riceAnime("todos"))).toBe(1);
});

test("por muchas veces que se pida, los videos se comprueban en una pasada y como mucho otra", async ({
  opened,
}) => {
  const { app, window } = opened;
  await followWithVideos(opened, 12, 8);
  const resume = (times: number) =>
    window.evaluate(async (times) => {
      const { riceAnime } = globalThis as unknown as { riceAnime: DesktopApi };
      for (let n = 0; n < times; n++) await riceAnime.resumeDescargas();
    }, times);
  const one = (await opsDuring(app, 1500, () => resume(1))).total;
  expect(one).toBeGreaterThan(12 * 8);

  // Un solo cambio del espacio libre, con lecturas de antes que llegan después.
  await changeFreeBytesOnce(app, 6);
  const many = (await opsDuring(app, 5000, () => resume(6))).total;

  expect(many).toBeLessThanOrEqual(2 * one);
});

test("al volver a conectar el disco se comprueban los videos, sin pedirlo", async ({ opened }) => {
  const { app, window } = opened;
  const { folder, titles } = await followWithVideos(opened, 2, 8);
  const missing = async () =>
    (await descargasOf(window)).terminadas.filter(({ exitosa }) => exitosa?.problem === "missing")
      .length;
  renameSync(folder, `${folder} desconectada`);
  expect(await lookAtFolder(window)).toBe("missing");
  rmSync(join(`${folder} desconectada`, titles[1] ?? "", "03.mp4"));
  await quiet(app);
  expect(await missing()).toBe(0);

  renameSync(`${folder} desconectada`, folder);
  expect(await lookAtFolder(window)).toBeNull();

  await expect.poll(missing).toBe(1);
});

test("la app no pasa del 50 % de un núcleo en reposo ni con un Detalle abierto, aunque cambie el espacio libre", async ({
  opened,
}) => {
  // En la CI la CPU no es comparable: allí lo vigilan las que cuentan operaciones.
  test.skip(Boolean(process.env.CI), "Mide la CPU");
  const { app, window } = opened;
  const [title = ""] = (await followWithVideos(opened, 26, 93)).titles;
  const stop = await varyFreeBytes(app, 50);
  const idle = await cpuDuring(app, 5000);
  await openDetalle(window, title);
  const opening = await cpuDuring(app, 5000);
  await stop();

  expect(idle).toBeLessThan(50);
  expect(opening).toBeLessThan(50);
});

test.describe("con una Descarga", () => {
  test.use({ searchedAtOpen: true });

  test("su casilla no se dibuja más de 30 veces por segundo", async ({ opened }) => {
    const { site, app, window } = opened;
    // Sin saber cuánto lleva, late.
    site.heldEpisodio = new Promise(() => {});
    await activateDownloads(app, window);
    await follow(window, 9);
    const casilla = dock(window).locator("[style*='--percent']");
    await expect(casilla).toBeVisible();
    /** Los aspectos distintos que tiene durante `ms`, y si llegó a moverse. */
    const looks = await casilla.evaluate(async (cell: HTMLElement) => {
      const during = async (ms: number, look: () => string) => {
        const seen = new Set<string>();
        for (const from = performance.now(); performance.now() - from < ms; ) {
          seen.add(look());
          await new Promise(requestAnimationFrame);
        }
        return seen.size;
      };
      const beat = await during(1200, () => getComputedStyle(cell).opacity);
      cell.style.setProperty("--percent", "100%");
      const line = await during(500, () => getComputedStyle(cell, "::after").backgroundSize);
      return { beat, line };
    });

    // En 1,2 s, y en los 0,3 s que tarda la línea.
    expect(looks.beat).toBeGreaterThan(10);
    expect(looks.beat).toBeLessThanOrEqual(38);
    expect(looks.line).toBeGreaterThan(3);
    expect(looks.line).toBeLessThanOrEqual(11);
  });

  test("una Descarga que esperaba espacio sigue en cuanto la app ve que ya lo hay", async ({
    opened,
    startApi,
  }) => {
    const { site, app, window } = opened;
    const servidor = fakeServidor();
    site.episodio = episodioPage({ Mp4upload: `${await startApi(servidor.listener)}/directo` });
    await setFreeBytes(app, 5 * 1024 ** 3);
    await activateDownloads(app, window);
    await follow(window, 12);
    const stage = async () => (await descargasOf(window)).current?.stage;
    await expect.poll(stage).toMatchObject({ name: "waiting", cause: { name: "no-space" } });

    await setFreeBytes(app, 100 * 1024 ** 3);
    await lookAtFolder(window);

    // Mucho antes de lo que tarda en volver a mirarlo sola.
    await expect
      .poll(async () => (await descargasOf(window)).terminadas, { timeout: colaRecheckMs / 2 })
      .toMatchObject([{ number: 12, exitosa: { problem: null } }]);
  });
});
