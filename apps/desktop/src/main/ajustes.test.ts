import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { CarpetaRaiz } from "../shared/ajustes.ts";
import { createAjustes } from "./ajustes.ts";
import type { Root, RootCheck } from "./file-guard.ts";

let dir: string;
let file: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "rice-anime-ajustes-"));
  file = join(dir, "carpeta-raiz.json");
});
afterEach(() => rm(dir, { recursive: true, force: true }));

/** Abre la app con un FileGuard falso, que solo acepta las carpetas de `valid`. */
function openAjustes({ valid = ["/anime"] }: { valid?: string[] } = {}) {
  const opened = {
    valid: new Set(valid),
    /** Lo que se elige en el selector; `null` si se cancela. */
    picked: null as string | null,
    /** La carpeta en la que se abrió el selector cada vez. */
    openedAt: [] as (string | undefined)[],
    apiWorks: true,
    /** Lo que se pidió guardar en la API. */
    saved: [] as boolean[],
    changes: [] as (CarpetaRaiz | null)[],
    /** Las veces que quedó elegida una carpeta. */
    chosen: 0,
    /** Las veces que la Carpeta raíz es otra, o deja de tener un problema. */
    available: 0,
    /** Las veces que se comprobó una en el disco. */
    checks: 0,
    freeBytes: 1000,
    /** Lo que espera el disco antes de responder lo que ya leyó. */
    held: Promise.resolve(),
  };
  const checkRoot = async (path: string): Promise<RootCheck> => {
    opened.checks++;
    const { freeBytes, held } = opened;
    if (opened.valid.has(path)) {
      await held;
      return { ok: true, path, freeBytes };
    }
    return { ok: false, problem: path === "/" ? "drive-root" : "missing" };
  };
  const ajustes = createAjustes({
    file,
    guard: {
      checkRoot,
      openRoot: async (folder) => {
        const check = await checkRoot(folder);
        return check.ok ? { ok: true, root: check as Partial<Root> as Root } : check;
      },
    },
    pickFolder: async (current) => {
      opened.openedAt.push(current);
      return opened.picked;
    },
    saveDownloads: async (enabled) => {
      opened.saved.push(enabled);
      return opened.apiWorks;
    },
    onChange: (carpeta) => opened.changes.push(carpeta),
    onAvailable: () => opened.available++,
    onChosen: () => opened.chosen++,
  });
  return { ...ajustes, opened };
}

const anime: CarpetaRaiz = { path: "/anime", problem: null, freeBytes: 1000 };

test("recuerda entre reinicios la Carpeta raíz elegida", async () => {
  const { getCarpetaRaiz, chooseCarpetaRaiz, opened } = openAjustes();
  expect(await getCarpetaRaiz()).toBeNull();
  opened.picked = "/anime";

  expect(await chooseCarpetaRaiz()).toEqual({ status: "chosen", previous: null });

  expect(opened.changes).toEqual([anime]);
  expect(await getCarpetaRaiz()).toEqual(anime);
  expect(await openAjustes().getCarpetaRaiz()).toEqual(anime);
});

test("al cambiarla dice cuál había, y abre el selector en ella", async () => {
  const { chooseCarpetaRaiz, opened } = openAjustes({ valid: ["/anime", "/series"] });
  opened.picked = "/anime";
  await chooseCarpetaRaiz();
  opened.picked = "/series";

  expect(await chooseCarpetaRaiz()).toEqual({ status: "chosen", previous: "/anime" });
  // Elegir la misma no es cambiarla.
  expect(await chooseCarpetaRaiz()).toEqual({ status: "chosen", previous: null });

  expect(opened.openedAt).toEqual([undefined, "/anime", "/series"]);
});

test("una carpeta rechazada, o cancelar, no quita la que había", async () => {
  const { getCarpetaRaiz, chooseCarpetaRaiz, opened } = openAjustes();
  opened.picked = "/anime";
  await chooseCarpetaRaiz();

  opened.picked = "/";
  expect(await chooseCarpetaRaiz()).toEqual({
    status: "rejected",
    path: "/",
    problem: "drive-root",
  });
  opened.picked = null;
  expect(await chooseCarpetaRaiz()).toEqual({ status: "cancelled" });

  expect(await getCarpetaRaiz()).toEqual(anime);
  expect(await openAjustes().getCarpetaRaiz()).toEqual(anime);
});

test("dice que quedó elegida una carpeta, también la misma; no si se cancela, se rechaza o cambia su espacio", async () => {
  const { getCarpetaRaiz, chooseCarpetaRaiz, opened } = openAjustes();
  opened.picked = "/anime";
  await chooseCarpetaRaiz();
  expect(opened.chosen).toBe(1);
  await chooseCarpetaRaiz();
  expect(opened.chosen).toBe(2);

  opened.picked = "/";
  await chooseCarpetaRaiz();
  opened.picked = null;
  await chooseCarpetaRaiz();
  opened.freeBytes = 500;
  expect(await getCarpetaRaiz()).toMatchObject({ freeBytes: 500 });
  expect(opened.chosen).toBe(2);
});

test("solo avisa de que se puede usar si es otra o deja de tener un problema, no si cambia su espacio", async () => {
  const { getCarpetaRaiz, chooseCarpetaRaiz, opened } = openAjustes({
    valid: ["/anime", "/series"],
  });
  opened.picked = "/anime";
  await chooseCarpetaRaiz();
  expect(opened.available).toBe(1);

  opened.freeBytes = 500;
  await getCarpetaRaiz();
  expect(opened.changes.at(-1)).toEqual({ ...anime, freeBytes: 500 });
  await chooseCarpetaRaiz();
  expect(opened.available).toBe(1);

  // El disco se desconecta y vuelve.
  opened.valid.delete("/anime");
  await getCarpetaRaiz();
  expect(opened.available).toBe(1);
  opened.valid.add("/anime");
  await getCarpetaRaiz();
  expect(opened.available).toBe(2);

  opened.picked = "/series";
  await chooseCarpetaRaiz();
  expect(opened.available).toBe(3);
});

test("una lectura vieja que llega tarde no sustituye a una más nueva", async () => {
  const { getCarpetaRaiz, chooseCarpetaRaiz, opened } = openAjustes();
  opened.picked = "/anime";
  await chooseCarpetaRaiz();
  const { promise, resolve } = Promise.withResolvers<void>();
  opened.held = promise;
  const old = getCarpetaRaiz();
  opened.held = Promise.resolve();
  opened.freeBytes = 500;
  await getCarpetaRaiz();
  const newest = { ...anime, freeBytes: 500 };
  expect(opened.changes).toEqual([anime, newest]);

  resolve();

  expect(await old).toEqual(newest);
  expect(opened.changes).toEqual([anime, newest]);
});

test("no se puede activar la descarga sin una Carpeta raíz válida", async () => {
  const { chooseCarpetaRaiz, setDownloads, opened } = openAjustes();
  expect(await setDownloads(true)).toBe("no-folder");
  opened.picked = "/anime";
  await chooseCarpetaRaiz();
  // El disco externo se desconectó.
  opened.valid.clear();
  expect(await setDownloads(true)).toBe("no-folder");
  expect(opened.changes.at(-1)).toEqual({ path: "/anime", problem: "missing", freeBytes: null });
  expect(opened.saved).toEqual([]);

  opened.valid.add("/anime");
  expect(await setDownloads(true)).toBe("saved");

  expect(opened.saved).toEqual([true]);
  expect(opened.changes.at(-1)).toEqual(anime);
});

test("desactivarla no necesita la carpeta, y si la API falla lo dice", async () => {
  const { setDownloads, opened } = openAjustes();

  expect(await setDownloads(false)).toBe("saved");
  opened.apiWorks = false;
  expect(await setDownloads(false)).toBe("failed");

  expect(opened.saved).toEqual([false, false]);
});

test("un archivo dañado cuenta como no haber elegido ninguna", async () => {
  for (const content of ["{", "null", '{"path":3}']) {
    await writeFile(file, content);
    expect(await openAjustes().getCarpetaRaiz()).toBeNull();
  }
});

test("abrirla la comprueba una sola vez, y dice cómo está; saber cuál es no mira el disco", async () => {
  const { openCarpetaRaiz, chooseCarpetaRaiz, getPath, opened } = openAjustes();
  expect(await openCarpetaRaiz()).toEqual({ ok: false, path: null, problem: "missing" });
  opened.picked = "/anime";
  await chooseCarpetaRaiz();
  opened.checks = 0;
  opened.freeBytes = 500;

  expect(getPath()).toBe("/anime");
  expect(opened.checks).toBe(0);
  expect(await openCarpetaRaiz()).toMatchObject({ ok: true, root: { path: "/anime" } });
  expect(opened.checks).toBe(1);
  expect(opened.changes.at(-1)).toEqual({ ...anime, freeBytes: 500 });

  opened.valid.clear();
  expect(await openCarpetaRaiz()).toEqual({ ok: false, path: "/anime", problem: "missing" });
  expect(opened.changes.at(-1)).toEqual({ path: "/anime", problem: "missing", freeBytes: null });
});
