import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import type { JkanimeState } from "../../shared/jkanime.ts";
import { createJkanimeBrowser, type VerificationWindowEvents } from "./browser.ts";
import { type Page, PageChangedError } from "./reader.ts";

const challenge: Page = {
  status: 403,
  html: readFileSync(join(import.meta.dirname, "fixtures/verificacion.html"), "utf8"),
};
const url = "https://jkanime.net/buscar/karin/";
const readTitle = ({ html }: Page) => {
  if (!html.startsWith("<title>")) throw new PageChangedError("Sin título");
  return html.slice("<title>".length);
};
const ok = (title: string): Page => ({ status: 200, html: `<title>${title}` });

/** El Navegador con un jkanime, una ventana de verificación y un sistema falsos. */
function setUp({ focused = true } = {}) {
  const world = {
    /** Lo que jkanime responde ahora a las ventanas ocultas. */
    respond: (): Page => ok("Karin"),
    loads: [] as string[],
    focused,
    /** Ventanas de verificación que se han abierto; `open` dice si siguen en pantalla. */
    windows: [] as { open: boolean; focusCount: number; events: VerificationWindowEvents }[],
    notifications: [] as (() => void)[],
    states: [] as JkanimeState[],
  };
  const browser = createJkanimeBrowser({
    loadPage: async (url) => {
      world.loads.push(url);
      return world.respond();
    },
    openVerificationWindow: (events) => {
      const window = { open: true, focusCount: 0, events };
      world.windows.push(window);
      return {
        focus: () => void window.focusCount++,
        close: () => {
          window.open = false;
          events.onClosed();
        },
      };
    },
    isAppFocused: () => world.focused,
    notifyVerification: (onClick) => void world.notifications.push(onClick),
    onStateChange: (state) => void world.states.push(state),
  });
  /** El Usuario resuelve el reto en la última ventana, y jkanime ya responde bien a todas. */
  const solve = (page = ok("Inicio")) => {
    world.respond = () => ok("Karin");
    world.windows.at(-1)?.events.onPage(page);
  };
  const read = (signal = new AbortController().signal) => browser.read(url, readTitle, signal);
  return { world, browser, read, solve };
}

/** Deja correr lo que ya está pendiente. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

test("lee una página y entrega lo que entendió el lector", async () => {
  const { world, read } = setUp();

  expect(await read()).toEqual({ status: "read", value: "Karin" });
  expect(world.loads).toEqual([url]);
  expect(world.windows).toHaveLength(0);
});

test("si jkanime no carga, no responde; la siguiente lectura buena quita el aviso", async () => {
  const { world, browser, read } = setUp();
  world.respond = () => {
    throw new Error("ERR_NAME_NOT_RESOLVED");
  };

  expect(await read()).toEqual({ status: "unresponsive" });
  expect(browser.getState()).toEqual({ needsVerification: false, problem: "unresponsive" });

  world.respond = () => ok("Karin");
  expect(await read()).toEqual({ status: "read", value: "Karin" });
  expect(browser.getState()).toEqual({ needsVerification: false, problem: null });
  expect(world.states).toEqual([
    { needsVerification: false, problem: "unresponsive" },
    { needsVerification: false, problem: null },
  ]);
});

test.each([403, 429, 500, 503])(
  "un error %i sin reto es que jkanime no responde",
  async (status) => {
    const { world, read } = setUp();
    world.respond = () => ({ status, html: "<title>Error" });

    expect(await read()).toEqual({ status: "unresponsive" });
  },
);

test("si el lector no entiende la página, jkanime cambió", async () => {
  const { world, browser, read } = setUp();
  world.respond = () => ({ status: 200, html: "<h1>Rediseño" });

  expect(await read()).toEqual({ status: "changed" });
  expect(browser.getState().problem).toBe("changed");
});

test("ante la verificación abre una ventana y, al resolverla, la cierra y sigue sola", async () => {
  const { world, browser, read, solve } = setUp();
  world.respond = () => challenge;

  const reading = read();
  await settle();
  expect(world.windows).toMatchObject([{ open: true }]);
  expect(world.notifications).toHaveLength(0);
  expect(browser.getState().needsVerification).toBe(true);

  // El reto se recarga a sí mismo: mientras siga siendo el reto, no está resuelto.
  world.windows[0]?.events.onPage(challenge);
  await settle();
  expect(world.windows).toMatchObject([{ open: true }]);
  expect(world.loads).toHaveLength(1);

  solve();
  expect(await reading).toEqual({ status: "read", value: "Karin" });
  expect(world.windows).toMatchObject([{ open: false }]);
  expect(browser.getState()).toEqual({ needsVerification: false, problem: null });
});

test("con la app en segundo plano notifica, y la ventana se abre al pulsar", async () => {
  const { world, read, solve } = setUp({ focused: false });
  world.respond = () => challenge;

  const reading = read();
  await settle();
  expect(world.windows).toHaveLength(0);
  expect(world.notifications).toHaveLength(1);

  world.notifications[0]?.();
  expect(world.windows).toMatchObject([{ open: true }]);
  solve();
  expect(await reading).toEqual({ status: "read", value: "Karin" });

  // Una notificación vieja que sigue en el centro de avisos ya no abre nada.
  world.notifications[0]?.();
  expect(world.windows).toHaveLength(1);
});

test("si el Usuario cierra la ventana, la lectura sigue pendiente y se puede volver a abrir", async () => {
  const { world, browser, read, solve } = setUp();
  world.respond = () => challenge;
  const reading = read();
  await settle();

  world.windows[0]?.events.onClosed();
  await settle();
  expect(browser.getState().needsVerification).toBe(true);
  expect(world.windows).toHaveLength(1);

  browser.openVerification();
  browser.openVerification();
  expect(world.windows).toMatchObject([{}, { open: true, focusCount: 1 }]);
  solve();
  expect(await reading).toEqual({ status: "read", value: "Karin" });
});

test("varias lecturas comparten una sola ventana y siguen todas al resolverla", async () => {
  const { world, read, solve } = setUp();
  world.respond = () => challenge;

  const readings = [read(), read()];
  await settle();
  expect(world.windows).toHaveLength(1);
  solve();

  expect(await Promise.all(readings)).toEqual([
    { status: "read", value: "Karin" },
    { status: "read", value: "Karin" },
  ]);
});

test("si tras resolverla jkanime la vuelve a pedir, espera al Usuario sin abrir más ventanas", async () => {
  const { world, browser, read, solve } = setUp();
  world.respond = () => challenge;
  const reading = read();
  await settle();

  world.windows[0]?.events.onPage(ok("Inicio"));
  await settle();
  expect(world.loads).toHaveLength(2);
  expect(world.windows).toHaveLength(1);
  expect(browser.getState().needsVerification).toBe(true);

  browser.openVerification();
  solve();
  expect(await reading).toEqual({ status: "read", value: "Karin" });
});

test("si la ventana de verificación no carga, la lectura termina diciendo que no responde", async () => {
  const { world, browser, read } = setUp();
  world.respond = () => challenge;
  const reading = read();
  await settle();

  world.respond = () => {
    throw new Error("ERR_INTERNET_DISCONNECTED");
  };
  world.windows[0]?.events.onFailed();

  expect(await reading).toEqual({ status: "unresponsive" });
  expect(world.windows).toMatchObject([{ open: false }]);
  expect(browser.getState()).toEqual({ needsVerification: false, problem: "unresponsive" });
});

test("si otra lectura ya no encuentra el reto, la verificación deja de hacer falta", async () => {
  const { world, read } = setUp();
  world.respond = () => challenge;
  const pending = read();
  await settle();

  world.respond = () => ok("Karin");
  await read();

  expect(await pending).toEqual({ status: "read", value: "Karin" });
  expect(world.windows).toMatchObject([{ open: false }]);
});

test("una lectura cancelada mientras espera la verificación no vuelve a visitar jkanime", async () => {
  const { world, read, solve } = setUp();
  world.respond = () => challenge;
  const controller = new AbortController();
  const reading = read(controller.signal);
  await settle();

  controller.abort();
  expect(await reading).toEqual({ status: "cancelled" });
  solve();
  await settle();
  expect(world.loads).toHaveLength(1);
});

test("cancelar durante la carga no cuenta como un fallo de jkanime", async () => {
  const { world, browser, read } = setUp();
  const controller = new AbortController();
  world.respond = () => {
    controller.abort();
    throw new Error("Carga cancelada");
  };

  expect(await read(controller.signal)).toEqual({ status: "cancelled" });
  expect(browser.getState().problem).toBeNull();
});

test("al cerrar la app se cierra la ventana de verificación", async () => {
  const { world, browser, read } = setUp();
  world.respond = () => challenge;
  read();
  await settle();

  browser.closeVerification();

  expect(world.windows).toMatchObject([{ open: false }]);
});
