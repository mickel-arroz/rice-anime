import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { DescargaEnCurso, DescargaStage } from "../shared/descargas.ts";
import { createLifecycle, type TrayActions, type TrayStatus } from "./lifecycle.ts";

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "rice-anime-ciclo-"));
});
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await rm(dir, { recursive: true, force: true });
});

const bajando = (stage: DescargaStage = { name: "verifying" }): DescargaEnCurso => ({
  sitio: "jkanime",
  slug: "faro-de-sal",
  title: "Faro de Sal",
  number: 11,
  startEpisodio: 9,
  stage,
});

/** Abre la app con un Electron falso. En el mismo test, vuelve a abrirla con lo que recordaba. */
async function openApp({ system = "Windows", hasTray = true, isHiddenStart = false } = {}) {
  const opened = {
    hasTray,
    window: "closed" as "closed" | "visible" | "hidden" | "minimized",
    tray: null as { status: TrayStatus; actions: TrayActions } | null,
    notifications: [] as { title: string; body: string; onClick(): void }[],
    needsVerification: false,
    current: null as DescargaEnCurso | null,
    /** Las veces que se mostró. */
    shows: 0,
    /** Lo que pasó, en orden. */
    log: [] as string[],
    /** Lo que tarda en detenerse todo. */
    stopping: Promise.resolve() as Promise<unknown>,
  };
  const lifecycle = createLifecycle({
    system,
    file: join(dir, "bandeja.json"),
    window: {
      isVisible: () => opened.window === "visible",
      show: () => {
        opened.window = "visible";
        opened.shows++;
      },
      hide: () => {
        opened.window = "hidden";
      },
      minimize: () => {
        opened.window = "minimized";
      },
    },
    tray: {
      isSupported: async () => opened.hasTray,
      show: (status, actions) => {
        opened.tray = { status, actions };
        opened.log.push(`icono ${status.icon}`);
      },
      remove: () => {
        opened.tray = null;
      },
    },
    notify: (title, body, onClick) => opened.notifications.push({ title, body, onClick }),
    getActivity: () => ({
      sitioToVerify: opened.needsVerification ? "jkanime" : null,
      current: opened.current,
    }),
    sync: async () => opened.log.push("sincroniza"),
    stop: async () => {
      opened.log.push("se detiene");
      await opened.stopping;
      opened.log.push("detenido");
    },
    exit: ({ reopen, install }) =>
      opened.log.push(install ? "sale e instala" : reopen ? "sale y se vuelve a abrir" : "sale"),
  });
  await lifecycle.start({ isHidden: isHiddenStart });
  /** Un evento del sistema, que se puede impedir. Devuelve si se impidió. */
  const send = async (handler: (event: { preventDefault(): void }) => unknown) => {
    const preventDefault = vi.fn();
    await handler({ preventDefault });
    return preventDefault.mock.calls.length > 0;
  };
  return {
    ...lifecycle,
    opened,
    closeWindow: () => send(lifecycle.windowClosing),
    quit: () => send(lifecycle.quitting),
    shutDown: () => send(lifecycle.shuttingDown),
  };
}

test("al abrir se ven la ventana y el icono de la bandeja", async () => {
  const { opened } = await openApp();

  expect(opened.window).toBe("visible");
  expect(opened.tray?.status).toEqual({ icon: "normal", text: "rice-anime" });
});

test("si la arranca el sistema solo sale el icono, y al abrirla se ve la ventana", async () => {
  const { opened, showWindow } = await openApp({ isHiddenStart: true });

  expect(opened.window).toBe("hidden");
  expect(opened.tray?.status).toEqual({ icon: "normal", text: "rice-anime" });
  expect(opened.notifications).toEqual([]);

  showWindow();
  expect(opened.window).toBe("visible");
});

test("en Linux, si la arranca el sistema, espera a que la bandeja esté lista", async () => {
  vi.useFakeTimers();
  const { opened } = await openApp({ system: "Linux", hasTray: false, isHiddenStart: true });
  await vi.advanceTimersByTimeAsync(8000);
  expect(opened.window).toBe("hidden");
  expect(opened.tray).toBeNull();

  opened.hasTray = true;
  await vi.advanceTimersByTimeAsync(2000);
  expect(opened.tray?.status).toMatchObject({ icon: "normal" });
  await vi.advanceTimersByTimeAsync(60_000);
  expect(opened.window).toBe("hidden");
  expect(opened.log).toEqual(["icono normal"]);
});

test("en Linux, si la arranca el sistema y no hay bandeja, queda minimizada", async () => {
  vi.useFakeTimers();
  const { opened } = await openApp({ system: "Linux", hasTray: false, isHiddenStart: true });

  await vi.advanceTimersByTimeAsync(40_000);

  expect(opened.window).toBe("minimized");
});

test("si se abre la ventana mientras se espera la bandeja, ya no se minimiza", async () => {
  vi.useFakeTimers();
  const { opened, showWindow } = await openApp({
    system: "Linux",
    hasTray: false,
    isHiddenStart: true,
  });
  await vi.advanceTimersByTimeAsync(3000);
  showWindow();
  expect(opened.window).toBe("visible");

  await vi.advanceTimersByTimeAsync(60_000);

  expect(opened.window).toBe("visible");
});

test("si se sale mientras se espera la bandeja, no vuelve nada", async () => {
  vi.useFakeTimers();
  const { opened, quit } = await openApp({ system: "Linux", hasTray: false, isHiddenStart: true });
  await quit();
  await vi.advanceTimersByTimeAsync(0);
  expect(opened.log.at(-1)).toBe("sale");

  opened.hasTray = true;
  await vi.advanceTimersByTimeAsync(60_000);

  expect(opened.window).toBe("hidden");
  expect(opened.tray).toBeNull();
});

test("cerrar la ventana la oculta en la bandeja, y solo avisa la primera vez", async () => {
  const { opened, closeWindow, showWindow } = await openApp();

  expect(await closeWindow()).toBe(true);
  expect(opened.window).toBe("hidden");
  expect(opened.notifications).toMatchObject([
    {
      title: "rice-anime sigue abierta",
      body: "Revisa y descarga desde la bandeja del sistema. Para cerrarla del todo, usa Salir en su icono.",
    },
  ]);
  opened.notifications[0]?.onClick();
  expect(opened.window).toBe("visible");

  await closeWindow();
  expect(opened.window).toBe("hidden");
  expect(opened.notifications).toHaveLength(1);
  showWindow();

  const reopened = await openApp();
  await reopened.closeWindow();
  expect(reopened.opened.window).toBe("hidden");
  expect(reopened.opened.notifications).toEqual([]);
  expect(opened.log).not.toContain("se detiene");
});

test("en macOS el aviso habla de la barra de menús", async () => {
  const { opened, closeWindow } = await openApp({ system: "macOS" });

  await closeWindow();

  expect(opened.window).toBe("hidden");
  expect(opened.notifications[0]?.body).toContain("desde la barra de menús.");
});

test("el menú abre la ventana, sincroniza y sale", async () => {
  const { opened, closeWindow } = await openApp();
  await closeWindow();
  opened.log = [];

  opened.tray?.actions.open();
  expect(opened.window).toBe("visible");
  opened.tray?.actions.sync();
  expect(opened.log).toEqual(["sincroniza"]);
  opened.tray?.actions.quit();
  await vi.waitFor(() => expect(opened.log.at(-1)).toBe("sale"));
});

test("abrir la app otra vez muestra la ventana que ya había", async () => {
  const { opened, closeWindow, showWindow } = await openApp();
  await closeWindow();

  showWindow();

  expect(opened.window).toBe("visible");
});

test("salir lo detiene todo antes de cerrar, aunque se pida dos veces", async () => {
  const { opened, quit, closeWindow } = await openApp();
  const { promise, resolve } = Promise.withResolvers<void>();
  opened.stopping = promise;
  opened.log = [];

  expect(await quit()).toBe(true);
  expect(await quit()).toBe(true);
  expect(opened.log).toEqual(["se detiene"]);
  resolve();
  await vi.waitFor(() => expect(opened.log).toEqual(["se detiene", "detenido", "sale"]));

  expect(opened.tray).toBeNull();
  // Ahora sí: ni la app ni su ventana lo impiden.
  expect(await quit()).toBe(false);
  expect(await closeWindow()).toBe(false);
  expect(opened.window).toBe("visible");
});

test("mientras se detiene, la ventana puede cerrarse y el icono no vuelve", async () => {
  const { opened, quit, closeWindow, activityChanged } = await openApp();
  await quit();
  await vi.waitFor(() => expect(opened.log.at(-1)).toBe("sale"));

  opened.current = bajando();
  activityChanged();

  expect(await closeWindow()).toBe(false);
  expect(opened.tray).toBeNull();
});

test("si se abre la app mientras se detiene, termina de salir y se vuelve a abrir", async () => {
  const { opened, quit, showWindow, closeWindow } = await openApp();
  await closeWindow();
  const { promise, resolve } = Promise.withResolvers<void>();
  opened.stopping = promise;
  await quit();

  showWindow();
  // Con todo a medio detener, no sirve de nada enseñar la ventana.
  expect(opened.window).toBe("hidden");
  resolve();

  await vi.waitFor(() => expect(opened.log.at(-1)).toBe("sale y se vuelve a abrir"));
});

test("para actualizar, primero se detiene todo y solo entonces se instala, una vez", async () => {
  const { opened, quitAndInstall, quit, closeWindow } = await openApp();
  opened.current = bajando();
  const { promise, resolve } = Promise.withResolvers<void>();
  opened.stopping = promise;
  opened.log = [];

  quitAndInstall();
  quitAndInstall();
  await closeWindow();
  await vi.waitFor(() => expect(opened.log).toEqual(["se detiene"]));
  resolve();
  await vi.waitFor(() => expect(opened.log.at(-1)).toBe("sale e instala"));

  quitAndInstall();
  // El instalador ya espera: nada impide que la app termine.
  expect(await quit()).toBe(false);
  expect(opened.log).toEqual(["se detiene", "detenido", "sale e instala"]);
  expect(opened.tray).toBeNull();
});

test("si se pidió actualizar cuando ya se estaba saliendo, también se instala", async () => {
  const { opened, quit, quitAndInstall } = await openApp();
  await quit();

  quitAndInstall();

  await vi.waitFor(() => expect(opened.log.at(-1)).toBe("sale e instala"));
});

test("salir no instala nada, y apagar la computadora tampoco, aunque se acabe de pedir", async () => {
  const closed = await openApp();
  await closed.quit();
  await vi.waitFor(() => expect(closed.opened.log.at(-1)).toBe("sale"));

  // El apagado cortaría la instalación a medias.
  const { opened, quitAndInstall, shutDown } = await openApp();
  quitAndInstall();
  expect(await shutDown()).toBe(true);
  await vi.waitFor(() => expect(opened.log.at(-1)).toBe("sale"));
});

test("pulsar el Dock abre la ventana si no se ve, aunque se vea otra, y si se ve no la toca", async () => {
  const { opened, closeWindow, activated } = await openApp({ system: "macOS" });
  await closeWindow();

  // La de la verificación no cuenta: es de jkanime.
  opened.needsVerification = true;
  activated();
  expect(opened.window).toBe("visible");

  opened.log = [];
  activated();
  expect(opened.window).toBe("visible");
  expect(opened.shows).toBe(2);
});

test("al salir sin que nada se detenga, o si falla, la app se cierra igual", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const failed = await openApp();
  failed.opened.stopping = Promise.reject(new Error("Fallo inesperado"));
  await failed.quit();
  await vi.waitFor(() => expect(failed.opened.log.at(-1)).toBe("sale"));

  const stuck = await openApp();
  stuck.opened.stopping = new Promise(() => {});
  vi.useFakeTimers();
  await stuck.quit();
  await vi.advanceTimersByTimeAsync(4000);
  expect(stuck.opened.log.at(-1)).toBe("sale");
});

test("el icono dice qué se descarga, y la verificación gana", async () => {
  const { opened, activityChanged } = await openApp();
  const status = () => {
    activityChanged();
    return opened.tray?.status;
  };

  opened.current = bajando();
  expect(status()).toEqual({ icon: "downloading", text: "Bajando Faro de Sal, Episodio 11" });
  opened.needsVerification = true;
  expect(status()).toEqual({ icon: "verification", text: "jkanime pide una verificación" });
  opened.needsVerification = false;
  expect(status()).toMatchObject({ icon: "downloading" });
  // Con la cola parada no se está bajando nada.
  opened.current = bajando({ name: "waiting", cause: { name: "no-internet" }, saved: null });
  expect(status()).toEqual({ icon: "normal", text: "rice-anime" });
});

test("el icono no se vuelve a poner si nada cambió", async () => {
  const { opened, activityChanged } = await openApp();
  opened.current = bajando();
  activityChanged();
  opened.current = bajando({ name: "resolving", probando: null });
  activityChanged();

  expect(opened.log).toEqual(["icono normal", "icono downloading"]);
});

test("en Linux sin bandeja la ventana se minimiza, y Ajustes lo dice hasta que se entienda", async () => {
  const { opened, closeWindow, getBandeja, dismissBandejaNotice } = await openApp({
    system: "Linux",
    hasTray: false,
  });
  expect(opened.tray).toBeNull();
  expect(await getBandeja()).toEqual({ isSupported: false, isNoticePending: true });

  expect(await closeWindow()).toBe(true);
  expect(opened.window).toBe("minimized");
  expect(opened.notifications).toEqual([]);

  await dismissBandejaNotice();
  expect(await getBandeja()).toEqual({ isSupported: false, isNoticePending: false });
  const reopened = await openApp({ system: "Linux", hasTray: false });
  expect(await reopened.getBandeja()).toEqual({ isSupported: false, isNoticePending: false });
});

test("en Linux nota que la bandeja aparece o desaparece con la app abierta", async () => {
  const { opened, closeWindow, getBandeja, showWindow } = await openApp({
    system: "Linux",
    hasTray: false,
  });

  opened.hasTray = true;
  opened.current = bajando();
  await closeWindow();
  expect(opened.window).toBe("hidden");
  expect(opened.tray?.status).toMatchObject({ icon: "downloading" });
  expect(await getBandeja()).toEqual({ isSupported: true, isNoticePending: false });

  showWindow();
  opened.hasTray = false;
  await closeWindow();
  expect(opened.window).toBe("minimized");
  expect(opened.tray).toBeNull();
});
