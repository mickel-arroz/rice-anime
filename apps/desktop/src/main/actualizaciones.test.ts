import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  createActualizaciones,
  installMode,
  type UpdateProgress,
  type Updater,
} from "./actualizaciones.ts";
import { createReleasesFeed } from "./releases.ts";

const hour = 60 * 60_000;
const start = new Date("2026-12-24T20:39:00.000Z");

let dir: string;
let stops: (() => void)[];

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "rice-anime-actualizaciones-"));
  stops = [];
  vi.useFakeTimers({ now: start });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => {
  for (const stop of stops) stop();
  vi.useRealTimers();
  vi.restoreAllMocks();
  await rm(dir, { recursive: true, force: true });
});

/** Los Releases de GitHub: lo último publicado, si hay algo y hay red. */
const fakeGitHub = (latest: string | null = null) => ({
  latest,
  isDown: false,
  /** Acepta la conexión y no responde nunca. */
  isStalled: false,
  requests: 0,
});
type FakeGitHub = ReturnType<typeof fakeGitHub>;

/** Abre la app con esos Releases. En el mismo test, vuelve a abrirla con lo que recordaba. */
function openApp(
  github: FakeGitHub,
  install: Updater["install"] | null,
  { version = "1.3.0" } = {},
) {
  const opened = {
    isInFront: true,
    notifications: [] as { title: string; body: string; onClick(): void }[],
    /** Lo que se le pidió al resto de la app y al sistema, en orden. */
    log: [] as string[],
    /** La que se está bajando. */
    download: null as null | {
      onProgress(progress: UpdateProgress): void;
      resolve(): void;
      reject(error: Error): void;
      signal: AbortSignal;
    },
    downloads: 0,
    /** Lo que había en el disco cada vez que se instaló. */
    savedAtInstall: [] as unknown[],
  };
  const file = join(dir, "actualizaciones.json");
  const check = createReleasesFeed({
    version,
    fetch: async () => {
      github.requests++;
      if (github.isDown) throw new TypeError("fetch failed");
      if (github.isStalled) await new Promise(() => {});
      if (!github.latest) return new Response(null, { status: 404 });
      return Response.json({ tag_name: `v${github.latest}` });
    },
  });
  const download = (onProgress: (progress: UpdateProgress) => void, signal: AbortSignal) => {
    const { promise, resolve, reject } = Promise.withResolvers<void>();
    opened.download = { onProgress, resolve, reject, signal };
    opened.downloads++;
    return promise;
  };
  const installReady = async () => {
    opened.savedAtInstall.push(JSON.parse(readFileSync(file, "utf8")));
    return "/opt/rice-anime";
  };
  const actualizaciones = createActualizaciones({
    version,
    updater:
      install === "automatic"
        ? { install, check, download, installReady }
        : install && { install, check },
    file,
    isInFront: () => opened.isInFront,
    notify: (title, body, onClick) => opened.notifications.push({ title, body, onClick }),
    showWindow: () => opened.log.push("abre la ventana"),
    restart: () => opened.log.push("pide el cierre ordenado"),
    onChange: () => {},
  });
  actualizaciones.start();
  stops.push(actualizaciones.stop);
  return { ...actualizaciones, opened, status: () => actualizaciones.getState().status };
}
const settle = () => vi.advanceTimersByTimeAsync(0);

/** Abre la app, y deja bajada la 1.4.0. */
async function openReady(options: { isInFront?: boolean } = {}) {
  const github = fakeGitHub("1.4.0");
  const app = openApp(github, "automatic");
  Object.assign(app.opened, options);
  await settle();
  app.opened.download?.resolve();
  await settle();
  expect(app.status()).toEqual({ name: "ready", version: "1.4.0" });
  return { github, ...app };
}

test("en Windows y en la AppImage baja sola la versión nueva, y espera permiso para reiniciar", async () => {
  const { opened, status, restart } = openApp(fakeGitHub("1.4.0"), "automatic");
  expect(status()).toEqual({ name: "checking", known: null });

  await settle();
  const downloading = { name: "downloading", version: "1.4.0" };
  expect(status()).toEqual({ ...downloading, percent: 0, totalBytes: null });
  opened.download?.onProgress({ percent: 46, totalBytes: 112 });
  expect(status()).toEqual({ ...downloading, percent: 46, totalBytes: 112 });
  // Sin nada listo, no hay a qué reiniciar.
  restart();
  opened.download?.resolve();
  await settle();
  expect(status()).toEqual({ name: "ready", version: "1.4.0" });

  // Por mucho que pase, no reinicia sola.
  await vi.advanceTimersByTimeAsync(72 * hour);
  expect(status()).toEqual({ name: "ready", version: "1.4.0" });
  expect(opened.log).toEqual([]);

  restart();
  expect(status()).toEqual({ name: "restarting", version: "1.4.0" });
  expect(opened.log).toEqual(["pide el cierre ordenado"]);
});

test.each(["macos", "deb", "appimage"] as const)(
  "si se instala a mano (%s) solo avisa",
  async (install) => {
    const { opened, status, restart } = openApp(fakeGitHub("1.4.0"), install);
    await settle();

    expect(status()).toEqual({ name: "available", version: "1.4.0", install });
    restart();
    expect(opened.log).toEqual([]);
  },
);

test.each(["automatic", "macos", "deb"] as const)(
  "sin versión nueva, o sin ninguna publicada, está al día (%s)",
  async (install) => {
    const github = fakeGitHub("1.3.0");
    const { opened, getState, check } = openApp(github, install);
    await settle();
    const upToDate = {
      version: "1.3.0",
      checkedAt: start.toISOString(),
      status: { name: "up-to-date" },
    };
    expect(getState()).toEqual(upToDate);

    github.latest = null;
    await check();
    expect(getState()).toEqual(upToDate);
    expect(opened.downloads).toBe(0);
    expect(opened.notifications).toEqual([]);
  },
);

test.each(["automatic", "macos", "deb"] as const)(
  "sin red dice que no pudo buscar, y lo intenta otra vez en 24 horas (%s)",
  async (install) => {
    const github = fakeGitHub("1.3.0");
    github.isDown = true;
    const { getState, status } = openApp(github, install);
    await settle();
    expect(getState()).toMatchObject({ checkedAt: null, status: { name: "check-failed" } });

    github.isDown = false;
    await vi.advanceTimersByTimeAsync(23 * hour);
    expect(status()).toEqual({ name: "check-failed", known: null });
    await vi.advanceTimersByTimeAsync(2 * hour);
    expect(status()).toEqual({ name: "up-to-date" });
    expect(github.requests).toBe(2);
  },
);

test("si se corta la descarga lo dice, y la siguiente vez la baja", async () => {
  const { opened, status, check, restart } = openApp(fakeGitHub("1.4.0"), "automatic");
  await settle();
  opened.download?.reject(new Error("net::ERR_CONNECTION_RESET"));
  await settle();
  expect(status()).toEqual({ name: "download-failed", version: "1.4.0" });
  restart();
  expect(opened.log).toEqual([]);

  const checking = check();
  await settle();
  expect(status()).toMatchObject({ name: "downloading" });
  opened.download?.resolve();
  await checking;
  expect(status()).toEqual({ name: "ready", version: "1.4.0" });
});

test.each(["automatic", "macos"] as const)(
  "si GitHub no responde nunca deja de esperar, y se puede buscar otra vez (%s)",
  async (install) => {
    const github = fakeGitHub("1.3.0");
    github.isStalled = true;
    const { status, check } = openApp(github, install);
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    expect(status()).toEqual({ name: "check-failed", known: null });

    github.isStalled = false;
    await check();
    expect(status()).toEqual({ name: "up-to-date" });
  },
);

test("una descarga lenta sigue mientras llegue algo; si se queda parada, la corta", async () => {
  const { opened, status, check } = openApp(fakeGitHub("1.4.0"), "automatic");
  await settle();
  const first = opened.download;
  for (const percent of [10, 20, 30, 40]) {
    await vi.advanceTimersByTimeAsync(90_000);
    first?.onProgress({ percent, totalBytes: 112 });
  }
  expect(status()).toMatchObject({ name: "downloading", percent: 40 });
  expect(first?.signal.aborted).toBe(false);

  await vi.advanceTimersByTimeAsync(5 * 60_000);
  expect(status()).toEqual({ name: "download-failed", version: "1.4.0" });
  expect(first?.signal.aborted).toBe(true);

  const checking = check();
  await settle();
  opened.download?.resolve();
  await checking;
  expect(status()).toEqual({ name: "ready", version: "1.4.0" });
});

test("busca al abrir, cada 24 horas y con el botón, y nunca dos veces a la vez", async () => {
  const github = fakeGitHub("1.4.0");
  const { opened, check, stop } = openApp(github, "automatic");
  check();
  await settle();
  // Tampoco mientras baja.
  await check();
  expect(github.requests).toBe(1);
  opened.download?.resolve();
  await settle();

  await vi.advanceTimersByTimeAsync(12 * hour);
  await check();
  expect(github.requests).toBe(2);
  // Cuenta desde la última.
  await vi.advanceTimersByTimeAsync(23 * hour);
  expect(github.requests).toBe(2);
  await vi.advanceTimersByTimeAsync(2 * hour);
  expect(github.requests).toBe(3);

  stop();
  await vi.advanceTimersByTimeAsync(72 * hour);
  expect(github.requests).toBe(3);
});

test("la computadora pudo estar suspendida: cuenta el reloj, y no el tiempo encendida", async () => {
  const github = fakeGitHub("1.3.0");
  openApp(github, "deb");
  await settle();

  vi.setSystemTime(start.getTime() + 30 * hour);
  await vi.advanceTimersByTimeAsync(hour);

  expect(github.requests).toBe(2);
});

test("buscar otra vez no quita la que ya está lista ni la vuelve a bajar", async () => {
  const { github, opened, status, check, restart } = await openReady();
  const ready = { name: "ready", version: "1.4.0" };

  const checking = check();
  expect(status()).toEqual({ name: "checking", known: ready });
  await checking;
  expect(status()).toEqual(ready);
  expect(opened.downloads).toBe(1);

  // También se puede reiniciar mientras busca, y entonces ya no baja otra.
  github.latest = "1.5.0";
  const last = check();
  restart();
  await last;
  expect(status()).toEqual({ name: "restarting", version: "1.4.0" });
  expect(opened.downloads).toBe(1);
  expect(opened.log).toEqual(["pide el cierre ordenado"]);
});

test("si no se pudo buscar otra vez lo dice, y la que ya estaba lista se puede instalar", async () => {
  const { github, opened, status, check, restart } = await openReady();
  const ready = { name: "ready", version: "1.4.0" };
  github.isDown = true;
  await check();
  expect(status()).toEqual({ name: "check-failed", known: ready });

  // Al volver la red sigue lista, sin bajarla otra vez.
  github.isDown = false;
  await check();
  expect(status()).toEqual(ready);
  expect(opened.downloads).toBe(1);

  github.isDown = true;
  await check();
  restart();
  expect(status()).toEqual({ name: "restarting", version: "1.4.0" });
  expect(opened.log).toEqual(["pide el cierre ordenado"]);
});

test("si sale otra más nueva, baja esa; y si la que había se retira, ya no la ofrece", async () => {
  const { github, opened, status, check } = await openReady();
  github.latest = "1.5.0";
  const checking = check();
  await settle();
  expect(status()).toMatchObject({ name: "downloading", version: "1.5.0" });
  opened.download?.resolve();
  await checking;
  expect(status()).toEqual({ name: "ready", version: "1.5.0" });

  github.latest = null;
  await check();
  expect(status()).toEqual({ name: "up-to-date" });
});

test("pulsar dos veces reiniciar, o buscar mientras tanto, solo pide un cierre", async () => {
  const { github, opened, restart, check } = await openReady();
  const { requests } = github;

  restart();
  restart();
  await check();
  await vi.advanceTimersByTimeAsync(48 * hour);

  expect(opened.log).toEqual(["pide el cierre ordenado"]);
  expect(github.requests).toBe(requests);
});

test("al instalarla ya está anotado que se intentó, y dice qué programa hay que volver a abrir", async () => {
  const { opened, restart, stop, installReady } = await openReady();
  // Sin permiso para reiniciar, no la instala.
  expect(await installReady()).toBeNull();
  expect(opened.savedAtInstall).toEqual([]);

  restart();
  stop();
  expect(await installReady()).toBe("/opt/rice-anime");
  expect(opened.savedAtInstall).toMatchObject([{ tried: { version: "1.4.0", from: "1.3.0" } }]);
});

test("si al volver a abrirse sigue en la misma versión, dice que no pudo y manda a la página", async () => {
  const { github, restart, stop, installReady } = await openReady();
  restart();
  stop();
  await installReady();

  // También sin red: se sabe sin preguntar a nadie.
  github.isDown = true;
  const failed = { name: "available", version: "1.4.0", install: "failed" };
  const reopened = openApp(github, "automatic");
  expect(reopened.status()).toEqual({ name: "checking", known: failed });
  await settle();
  expect(reopened.status()).toEqual({ name: "check-failed", known: failed });

  // No la baja otra vez para volver a fallar.
  github.isDown = false;
  await reopened.check();
  expect(reopened.status()).toEqual(failed);
  reopened.restart();
  expect(reopened.opened.downloads).toBe(0);
  expect(reopened.opened.log).toEqual([]);

  // Con la siguiente lo intenta de nuevo.
  github.latest = "1.5.0";
  void reopened.check();
  await settle();
  expect(reopened.status()).toMatchObject({ name: "downloading", version: "1.5.0" });
});

test("si se apagó la computadora antes de instalarla, la vuelve a ofrecer", async () => {
  const { github, restart, stop } = await openReady();
  restart();
  stop();

  const reopened = openApp(github, "automatic");
  await settle();
  reopened.opened.download?.resolve();
  await settle();
  expect(reopened.status()).toEqual({ name: "ready", version: "1.4.0" });
});

test("si la versión nueva se instaló, no dice que falló", async () => {
  const { github, restart, stop, installReady } = await openReady();
  restart();
  stop();
  await installReady();

  const { status } = openApp(github, "automatic", { version: "1.4.0" });
  await settle();
  expect(status()).toEqual({ name: "up-to-date" });
});

test("con la ventana cerrada avisa una vez por versión; pulsar el aviso abre la app y no reinicia", async () => {
  const { github, opened, status } = await openReady({ isInFront: false });
  expect(opened.notifications).toMatchObject([
    {
      title: "rice-anime 1.4.0 está lista",
      body: "Reinicia la app cuando quieras. Las Descargas se retoman después.",
    },
  ]);
  opened.notifications[0]?.onClick();
  expect(opened.log).toEqual(["abre la ventana"]);
  expect(status()).toEqual({ name: "ready", version: "1.4.0" });

  await vi.advanceTimersByTimeAsync(48 * hour);
  expect(opened.notifications).toHaveLength(1);

  // Tampoco al volver a abrirla sin haberla instalado.
  const reopened = openApp(github, "automatic");
  reopened.opened.isInFront = false;
  await settle();
  reopened.opened.download?.resolve();
  await settle();
  expect(reopened.opened.notifications).toEqual([]);

  github.latest = "1.5.0";
  const checking = reopened.check();
  await settle();
  reopened.opened.download?.resolve();
  await checking;
  expect(reopened.opened.notifications).toMatchObject([{ title: "rice-anime 1.5.0 está lista" }]);
});

test("en macOS y con el .deb, la notificación manda a la página de descarga", async () => {
  const { opened } = openApp(fakeGitHub("1.4.0"), "macos");
  opened.isInFront = false;
  await settle();

  expect(opened.notifications).toMatchObject([
    { title: "Hay una versión nueva: rice-anime 1.4.0", body: "Bájala de la página de descarga." },
  ]);
});

test("con la ventana delante no hay notificación: ya lo dice la franja", async () => {
  const { opened } = await openReady({ isInFront: true });

  expect(opened.notifications).toEqual([]);
});

test("al volver a abrir recuerda cuándo se buscó, aunque ahora no se pueda", async () => {
  const github = fakeGitHub("1.3.0");
  openApp(github, "automatic");
  await settle();

  vi.setSystemTime(start.getTime() + hour);
  github.isDown = true;
  const { getState } = openApp(github, "automatic");
  await settle();

  expect(getState()).toEqual({
    version: "1.3.0",
    checkedAt: start.toISOString(),
    status: { name: "check-failed", known: null },
  });
});

test("una copia sin instalar no busca nunca, ni con el botón", async () => {
  const github = fakeGitHub("1.4.0");
  const { check, status, opened } = openApp(github, null);
  await check();
  await vi.advanceTimersByTimeAsync(48 * hour);

  expect(status()).toEqual({ name: "unsupported" });
  expect(github.requests).toBe(0);
  expect(opened.log).toEqual([]);
});

test.each([
  ["win32", true, null, true, "automatic"],
  ["linux", true, "/home/ana/rice-anime.AppImage", true, "automatic"],
  // Se borraría la que hay sin poder dejar la nueva.
  ["linux", true, "/opt/rice-anime.AppImage", false, "appimage"],
  ["linux", true, null, false, "deb"],
  ["darwin", true, null, true, "macos"],
  ["win32", false, null, true, null],
  ["linux", false, null, true, null],
] as const)(
  "%s, instalada: %s, AppImage: %s, carpeta con permiso: %s → %s",
  (platform, isPackaged, appImage, canWrite, expected) => {
    expect(installMode({ platform, isPackaged, appImage, canWrite: () => canWrite })).toBe(
      expected,
    );
  },
);
