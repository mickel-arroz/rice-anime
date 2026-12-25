import { EventEmitter } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createSelfUpdater } from "./actualizador.ts";

let dir: string;
let installer: string;
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  dir = await mkdtemp(join(tmpdir(), "rice-anime-actualizador-"));
  installer = join(dir, "rice-anime-1.4.0-win-x64.exe");
  await writeFile(installer, "instalador");
});
afterEach(async () => {
  vi.restoreAllMocks();
  await rm(dir, { recursive: true, force: true });
});

const program = "C:\\rice-anime\\rice-anime.exe";
const { signal } = new AbortController();

/** Lo que hace electron-updater 6.8 en Windows, según su código. */
class FakeNsisUpdater extends EventEmitter {
  spawnError: Error | null = null;
  installs = 0;
  readonly cancellationToken = { cancel: vi.fn() };

  checkForUpdates = async () => {
    const { cancellationToken } = this;
    return { isUpdateAvailable: true, updateInfo: { version: "1.4.0" }, cancellationToken };
  };
  downloadUpdate = async () => {
    this.emit("download-progress", { percent: 46.7, total: 112 });
    return [installer];
  };
  install = () => {
    this.installs++;
    // Dice que sí antes de saberlo. Si el archivo no está, no avisa nunca.
    if (this.spawnError) process.nextTick(() => this.emit("error", this.spawnError));
    return true;
  };
}

function openUpdater() {
  const created: FakeNsisUpdater[] = [];
  const create = () => {
    const one = new FakeNsisUpdater();
    created.push(one);
    return one as never;
  };
  return { updater: createSelfUpdater({ appImage: null, program, create }), created };
}

async function openDownloaded() {
  const { updater, created } = openUpdater();
  expect(await updater.check(signal)).toBe("1.4.0");
  const onProgress = vi.fn();
  await updater.download(onProgress, signal);
  expect(onProgress).toHaveBeenCalledWith({ percent: 46, totalBytes: 112 });
  return { updater, electronUpdater: created[0] as FakeNsisUpdater, created };
}

test("instala la que bajó, y es el instalador el que vuelve a abrir la app", async () => {
  const { updater, electronUpdater } = await openDownloaded();

  expect(await updater.installReady()).toBeNull();
  expect(electronUpdater.installs).toBe(1);
});

test("si algo borró el instalador, vuelve a abrir la app que había", async () => {
  const { updater, electronUpdater } = await openDownloaded();
  await rm(installer);

  expect(await updater.installReady()).toBe(program);
  expect(electronUpdater.installs).toBe(0);
});

test("si el instalador no arranca, también", async () => {
  const { updater, electronUpdater } = await openDownloaded();
  electronUpdater.spawnError = new Error("spawn EACCES");

  expect(await updater.installReady()).toBe(program);
});

test("una búsqueda colgada no estorba a la siguiente, ni a la versión que ya estaba lista", async () => {
  const { updater, created } = await openDownloaded();
  // Mientras una no termina, electron-updater devuelve siempre la misma.
  const [first] = created as [FakeNsisUpdater];
  first.checkForUpdates = () => new Promise<never>(() => {});

  expect(await updater.check(signal)).toBe("1.4.0");
  expect(await updater.installReady()).toBeNull();
  expect(first.installs).toBe(1);
});

test("lo que responde una búsqueda que ya no se espera no se puede descargar", async () => {
  const { updater } = openUpdater();
  const controller = new AbortController();
  const slow = updater.check(controller.signal);
  controller.abort();
  await expect(slow).rejects.toThrow();
  await expect(updater.download(() => {}, signal)).rejects.toThrow("No se ha encontrado");
});

test("al cortar la descarga, electron-updater deja de bajarla y no queda lista", async () => {
  const { updater, created } = openUpdater();
  await updater.check(signal);
  const electronUpdater = created[0] as FakeNsisUpdater;
  const stopped = Promise.withResolvers<string[]>();
  electronUpdater.downloadUpdate = () => stopped.promise;
  const controller = new AbortController();
  const downloading = updater.download(() => {}, controller.signal);

  controller.abort();
  expect(electronUpdater.cancellationToken.cancel).toHaveBeenCalled();
  // La parte por diferencias no siempre hace caso, y puede terminar más tarde.
  stopped.resolve([installer]);
  await expect(downloading).rejects.toThrow();
  expect(await updater.installReady()).toBe(program);
});
