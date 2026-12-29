import { type ElectronApplication, expect, type Page } from "@playwright/test";
import type { DescargasState } from "../src/shared/descargas.ts";
import type { DesktopApi } from "../src/shared/ipc.ts";
import {
  followElsewhere,
  newFolder,
  type Opened,
  pickFolder,
  putVideos,
} from "./anime-fixtures.ts";
import { coverUrl, paginaDe } from "./fake-animeav1.ts";
import { focusLater } from "./fixtures.ts";
import { cards } from "./pantalla.ts";

/** Cuánto gasta la app: sus operaciones de archivos y su CPU. */

/** Lo que `disk-space.cjs` deja en el proceso principal. */
interface Disk {
  freeBytes: number;
  next: { freeBytes: number; delayMs: number }[];
  ops: Record<string, number>;
}
type WithDisk = { disk: Disk; varying: NodeJS.Timeout | undefined };

/** Lo que la app sabe de las Descargas, aunque no esté a la vista. */
export const descargasOf = (window: Page): Promise<DescargasState> =>
  window.evaluate(() =>
    (globalThis as unknown as { riceAnime: DesktopApi }).riceAnime.getDescargas(),
  );

/** Hace que la app mire la Carpeta raíz. Devuelve su problema, o `null` si está bien. */
export const lookAtFolder = (window: Page) =>
  window.evaluate(async () => {
    const { riceAnime } = globalThis as unknown as { riceAnime: DesktopApi };
    return (await riceAnime.getCarpetaRaiz())?.problem;
  });

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Las operaciones de archivos de la app mientras se hace eso y durante `ms` más, por su nombre y en total. */
export async function opsDuring(app: ElectronApplication, ms: number, act: () => Promise<unknown>) {
  await app.evaluate(() => {
    (globalThis as unknown as WithDisk).disk.ops = {};
  });
  await act();
  await sleep(ms);
  const ops = await app.evaluate(() => (globalThis as unknown as WithDisk).disk.ops);
  return { ...ops, total: Object.values(ops).reduce((sum, count) => sum + count, 0) };
}

/** La CPU del proceso principal durante `ms`, en % de un núcleo: 100 es un hilo al máximo. */
export async function cpuDuring(app: ElectronApplication, ms: number) {
  const read = () =>
    app.evaluate(({ app }) => {
      const main = app.getAppMetrics().find(({ type }) => type === "Browser");
      return { seconds: main?.cpu.cumulativeCPUUsage ?? 0, at: performance.now() };
    });
  const before = await read();
  await sleep(ms);
  const after = await read();
  return Math.round(((after.seconds - before.seconds) / (after.at - before.at)) * 100_000);
}

/** El espacio libre cambia cada `everyMs`, hasta que se llame a lo que devuelve. */
export async function varyFreeBytes(app: ElectronApplication, everyMs: number) {
  const stop = () => app.evaluate(() => clearInterval((globalThis as unknown as WithDisk).varying));
  await stop();
  await app.evaluate((_electron, everyMs) => {
    const main = globalThis as unknown as WithDisk;
    main.varying = setInterval(() => {
      main.disk.freeBytes -= 4096;
    }, everyMs);
  }, everyMs);
  return stop;
}

/** El espacio libre cambia una sola vez, pero las `late` primeras lecturas dicen el de antes y llegan tarde. */
export const changeFreeBytesOnce = (app: ElectronApplication, late: number) =>
  app.evaluate((_electron, late) => {
    const { disk } = globalThis as unknown as WithDisk;
    const { freeBytes } = disk;
    disk.next = Array.from({ length: late }, (_, index) => ({
      freeBytes,
      delayMs: 200 + index * 20,
    }));
    disk.freeBytes = freeBytes - 4096;
  }, late);

/**
 * Sigue esos Animes, el primero con `episodios` y los demás con 8, todos con sus videos en la Carpeta raíz que
 * elige, y espera a que queden Validados. La app se abre con `failingAtOpen: "POST /revision/lock"`.
 */
export async function followWithVideos(opened: Opened, count: number, episodios: number) {
  const { animeav1, app, window } = opened;
  const folder = newFolder("Anime");
  const animes = Array.from({ length: count }, (_, index) => ({
    ...{ id: 5000 + index, slug: `medir-${index}`, title: `Anime de medir número ${index}` },
    ...{ daysAgo: 60, last: index === 0 ? episodios : 8 },
  }));
  for (const { last, ...anime } of animes) {
    const { id, slug, title } = anime;
    const numbers = Array.from({ length: last }, (_, index) => index + 1);
    animeav1.otherAnimes[slug] = paginaDe(anime, last);
    putVideos(folder, title, ...numbers);
    await followElsewhere(opened, {
      ...{ sitio: "animeav1", slug, title, imageUrl: coverUrl(id), tipo: "series" },
      ...{ estado: "airing", episodios: numbers.map((number) => ({ number })), start: 1 },
    });
  }
  await focusLater(app);
  await expect(cards(window)).toHaveCount(count);
  await pickFolder(app, folder);
  await window.getByRole("button", { name: "Activar", exact: true }).click();
  const ajustes = window.getByRole("dialog", { name: "Ajustes" });
  await ajustes.getByRole("button", { name: "Elegir carpeta" }).click();
  const videos = animes.reduce((sum, { last }) => sum + last, 0);
  await expect.poll(async () => (await descargasOf(window)).terminadas.length).toBe(videos);
  await ajustes.getByRole("switch", { name: "Esta PC descarga episodios" }).click();
  await ajustes.getByRole("button", { name: "Cerrar" }).click();
  await quiet(app);
  return { folder, titles: animes.map(({ title }) => title) };
}

/** Espera a que la app deje de tocar el disco. */
export const quiet = (app: ElectronApplication) =>
  expect.poll(async () => (await opsDuring(app, 1000, async () => {})).total).toBe(0);
