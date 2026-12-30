import { describe, expect, test } from "vitest";
import type { SitioState } from "../../shared/sitios.ts";
import { type OpenPage, type Page, PageChangedError } from "./adapter.ts";
import { createSitioBrowser, type ReadOptions, type VerificationWindowEvents } from "./browser.ts";
import { isCloudflareChallenge } from "./cloudflare.ts";
import { verificationPage } from "./jkanime/testing.ts";

const url = "https://jkanime.net/buscar/karin/";
const readTitle = ({ html }: Page) => {
  if (!html.startsWith("<title>")) throw new PageChangedError("Sin título");
  return html.slice("<title>".length);
};
const ok = (title: string): Page => ({ status: 200, html: `<title>${title}` });

/** El Navegador con un jkanime, que puede ser libre, una ventana de verificación y un sistema falsos. */
function setUp({ focused = true, isLibre = false } = {}) {
  const world = {
    /** Lo que jkanime responde ahora a las ventanas ocultas. */
    respond: (): Page => ok("Karin"),
    /** Lo que responde a lo que pide una página ya abierta. */
    answerPost: (): Page => ({ status: 200, html: "más" }),
    loads: [] as string[],
    focused,
    /** El Sitio está activo. */
    isUsed: true,
    isLibre,
    /** Ventanas de verificación que se han abierto; `open` dice si siguen en pantalla. */
    windows: [] as {
      open: boolean;
      url: string | null;
      focusCount: number;
      events: VerificationWindowEvents;
    }[],
    notifications: [] as (() => void)[],
    states: [] as Omit<SitioState, "caida">[],
  };
  const browser = createSitioBrowser({
    isLibre: () => world.isLibre,
    isVerificationPage: isCloudflareChallenge,
    withPage: async (url, _signal, use) => {
      world.loads.push(url);
      return use({ ...world.respond(), post: async () => world.answerPost() });
    },
    openVerificationWindow: (events, url) => {
      const window = { open: true, url, focusCount: 0, events };
      world.windows.push(window);
      return {
        focus: () => void window.focusCount++,
        close: () => {
          window.open = false;
          events.onClosed();
        },
      };
    },
    isUsed: () => world.isUsed,
    isAppFocused: () => world.focused,
    notifyVerification: (onClick) => void world.notifications.push(onClick),
    onStateChange: () => void world.states.push(browser.getState()),
  });
  /** El Usuario resuelve el reto en la última ventana, y jkanime ya responde bien a todas. */
  const solve = (page = ok("Inicio")) => {
    world.respond = () => ok("Karin");
    world.windows.at(-1)?.events.onPage(page);
  };
  const read = (signal = new AbortController().signal, options?: Omit<ReadOptions, "signal">) =>
    browser.read(url, readTitle, { signal, ...options });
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

test("si jkanime no carga, no responde; la siguiente lectura puede ir bien", async () => {
  const { world, read } = setUp();
  world.respond = () => {
    throw new Error("ERR_NAME_NOT_RESOLVED");
  };
  expect(await read()).toEqual({ status: "unresponsive" });

  world.respond = () => ok("Karin");
  expect(await read()).toEqual({ status: "read", value: "Karin" });
  // La franja no se entera: quien leyó dice en su sitio lo que falló.
  expect(world.states).toEqual([]);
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
  const { world, read } = setUp();
  world.respond = () => ({ status: 200, html: "<h1>Rediseño" });

  expect(await read()).toEqual({ status: "changed" });
});

test("ante la verificación abre una ventana y, al resolverla, la cierra y sigue sola", async () => {
  const { world, browser, read, solve } = setUp();
  world.respond = () => verificationPage;

  const reading = read();
  await settle();
  expect(world.windows).toMatchObject([{ open: true }]);
  expect(world.notifications).toHaveLength(0);
  expect(browser.getState().needsVerification).toBe(true);

  // El reto se recarga a sí mismo: mientras siga siendo el reto, no está resuelto.
  world.windows[0]?.events.onPage(verificationPage);
  await settle();
  expect(world.windows).toMatchObject([{ open: true }]);
  expect(world.loads).toHaveLength(1);

  solve();
  expect(await reading).toEqual({ status: "read", value: "Karin" });
  expect(world.windows).toMatchObject([{ open: false }]);
  expect(browser.getState()).toEqual({ needsVerification: false, isBlocked: false });
});

test("con la app en segundo plano notifica, y la ventana se abre al pulsar", async () => {
  const { world, read, solve } = setUp({ focused: false });
  world.respond = () => verificationPage;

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
  world.respond = () => verificationPage;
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

test("una lectura con límite termina si nadie pasa la verificación, que sigue haciendo falta", async () => {
  const { world, browser, read, solve } = setUp();
  world.respond = () => verificationPage;

  expect(await read(undefined, { verificationMs: 20 })).toEqual({ status: "verification" });
  expect(browser.getState().needsVerification).toBe(true);
  expect(world.windows).toMatchObject([{ open: true }]);

  solve();
  expect(browser.getState().needsVerification).toBe(false);
});

test("el límite cuenta solo la espera de la verificación, no lo que tarda la página", async () => {
  const { browser } = setUp();
  const slow = () => new Promise((resolve) => setTimeout(() => resolve("lenta"), 30));

  expect(
    await browser.read(url, slow, { signal: new AbortController().signal, verificationMs: 1 }),
  ).toEqual({ status: "read", value: "lenta" });
});

test("un sondeo anota que hace falta la verificación, sin esperarla ni pedírsela al Usuario", async () => {
  for (const focused of [true, false]) {
    const { world, browser, read } = setUp({ focused });
    world.respond = () => verificationPage;

    expect(await read(undefined, { whenAsked: "probe" })).toEqual({ status: "verification" });

    expect(browser.getState().needsVerification).toBe(true);
    expect(world.windows).toHaveLength(0);
    expect(world.notifications).toHaveLength(0);
  }
});

test("una lectura que se cansa de esperar no quita la verificación: resolverla después cuenta", async () => {
  const { world, browser, read, solve } = setUp();
  world.respond = () => verificationPage;
  const controller = new AbortController();
  const reading = read(controller.signal);
  await settle();
  controller.abort();
  await reading;
  expect(browser.getState().needsVerification).toBe(true);

  // Otra lectura la vuelve a encontrar, sin insistir con otra ventana ni otra notificación.
  read();
  await settle();
  expect(world.windows).toHaveLength(1);
  solve();

  expect(browser.getState().needsVerification).toBe(false);
});

test("una lectura que espera la verificación no retiene a las demás", async () => {
  const { world, browser, read } = setUp();
  world.respond = () => verificationPage;
  read();
  await settle();
  const { promise: held, resolve: release } = Promise.withResolvers<string>();
  world.respond = () => ok("Karin");
  const slow = browser.read(url, () => held, { signal: new AbortController().signal });
  await settle();

  expect(await read()).toEqual({ status: "read", value: "Karin" });
  release("lenta");
  expect(await slow).toEqual({ status: "read", value: "lenta" });
});

test("varias lecturas comparten una sola ventana y siguen todas al resolverla", async () => {
  const { world, read, solve } = setUp();
  world.respond = () => verificationPage;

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
  world.respond = () => verificationPage;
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
  world.respond = () => verificationPage;
  const reading = read();
  await settle();

  world.respond = () => {
    throw new Error("ERR_INTERNET_DISCONNECTED");
  };
  world.windows[0]?.events.onFailed();

  expect(await reading).toEqual({ status: "unresponsive" });
  expect(world.windows).toMatchObject([{ open: false }]);
  expect(browser.getState()).toEqual({ needsVerification: false, isBlocked: false });
});

test("si otra lectura ya no encuentra el reto, la verificación deja de hacer falta", async () => {
  const { world, read } = setUp();
  world.respond = () => verificationPage;
  const pending = read();
  await settle();

  world.respond = () => ok("Karin");
  await read();

  expect(await pending).toEqual({ status: "read", value: "Karin" });
  expect(world.windows).toMatchObject([{ open: false }]);
});

test("una lectura cancelada mientras espera la verificación no vuelve a visitar jkanime", async () => {
  const { world, read, solve } = setUp();
  world.respond = () => verificationPage;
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
  const { world, read } = setUp();
  const controller = new AbortController();
  world.respond = () => {
    controller.abort();
    throw new Error("Carga cancelada");
  };

  expect(await read(controller.signal)).toEqual({ status: "cancelled" });
});

test("una página abierta puede pedir más datos antes de cerrarse", async () => {
  const { browser } = setUp();

  const reading = await browser.read(
    url,
    async (page) => readTitle(page) + (await page.post("/mas", {})).html,
    { signal: new AbortController().signal },
  );

  expect(reading).toEqual({ status: "read", value: "Karinmás" });
});

const readMore = async (page: OpenPage) => (await page.post("/mas", {})).html;

test.each([
  ["la página del reto", verificationPage],
  ["una respuesta marcada como reto", { status: 403, html: "{}", isVerification: true }],
])(
  "si %s llega al pedir más datos, espera la verificación y repite la lectura",
  async (_case, answer) => {
    const { world, browser, solve } = setUp();
    world.answerPost = () => answer;

    const reading = browser.read(url, readMore, { signal: new AbortController().signal });
    await settle();
    expect(browser.getState()).toEqual({ needsVerification: true, isBlocked: true });
    expect(world.windows).toMatchObject([{ open: true }]);

    world.answerPost = () => ({ status: 200, html: "más" });
    solve();
    expect(await reading).toEqual({ status: "read", value: "más" });
    expect(world.loads).toHaveLength(2);
  },
);

test.each<[string, () => Page]>([
  ["un error del servidor", () => ({ status: 500, html: "" })],
  ["la sesión de la página caducada", () => ({ status: 419, html: "" })],
  [
    "un corte de la conexión",
    () => {
      throw new Error("Failed to fetch");
    },
  ],
])("%s al pedir más datos es que jkanime no responde", async (_case, answerPost) => {
  const { world, browser } = setUp();
  world.answerPost = answerPost;

  expect(await browser.read(url, readMore, { signal: new AbortController().signal })).toEqual({
    status: "unresponsive",
  });
});

const playerUrl = "https://jkanime.net/jkplayer/um?e=1";

test("la verificación de un reproductor se pasa en su página, aunque las demás se lean bien", async () => {
  const { world, browser, read, solve } = setUp();
  const waiting = browser.waitVerification(playerUrl, new AbortController().signal);
  await settle();
  expect(world.windows).toMatchObject([{ open: true, url: playerUrl }]);

  // Que una Revisión lea otra página no quiere decir que ya se pasó.
  await read();
  expect(world.windows).toMatchObject([{ open: true }]);
  expect(browser.getState().needsVerification).toBe(true);

  solve();
  await waiting;
  expect(world.windows).toMatchObject([{ open: false }]);
  expect(browser.getState().needsVerification).toBe(false);
});

test("al apagar el Sitio se cierra su ventana, nadie la espera más y no se vuelve a visitar", async () => {
  const { world, browser, read } = setUp();
  world.respond = () => verificationPage;
  const reading = read();
  const waiting = browser.waitVerification(null, new AbortController().signal);
  await settle();
  expect(world.windows).toMatchObject([{ open: true }]);

  world.isUsed = false;
  browser.cancelVerification();
  expect(await reading).toEqual({ status: "unresponsive" });
  await waiting;
  expect(world.windows).toMatchObject([{ open: false }]);
  expect(world.loads).toHaveLength(1);
  expect(browser.getState()).toEqual({ needsVerification: false, isBlocked: false });

  // Una lectura que ya estaba en marcha tampoco la pide después.
  expect(await read()).toEqual({ status: "unresponsive" });
  await browser.waitVerification(playerUrl, new AbortController().signal);
  expect(world.windows).toHaveLength(1);
  expect(browser.getState().needsVerification).toBe(false);

  world.isUsed = true;
  void read();
  await settle();
  expect(world.windows).toHaveLength(2);
});

test("si se cancela la Descarga que la esperaba, ya no hace falta", async () => {
  const { world, browser } = setUp({ focused: false });
  const controller = new AbortController();
  const waiting = browser.waitVerification(playerUrl, controller.signal);
  await settle();
  expect(world.notifications).toHaveLength(1);
  world.notifications[0]?.();
  controller.abort(new Error("cancelada"));

  await expect(waiting).rejects.toThrow("cancelada");
  expect(world.windows).toMatchObject([{ open: false }]);
  expect(browser.getState().needsVerification).toBe(false);
});

test("si también la pide una página, se pasa una sola vez para las dos", async () => {
  const { world, browser, read, solve } = setUp();
  const controller = new AbortController();
  const waiting = browser.waitVerification(playerUrl, controller.signal);
  world.respond = () => verificationPage;
  const reading = read();
  await settle();
  expect(world.windows).toHaveLength(1);
  // Quien lee la página la sigue necesitando.
  controller.abort(new Error("cancelada"));
  await expect(waiting).rejects.toThrow("cancelada");
  expect(browser.getState().needsVerification).toBe(true);

  solve();
  expect(await reading).toEqual({ status: "read", value: "Karin" });
});

test("si una de las que la esperaban se cancela, la de las demás sigue haciendo falta", async () => {
  const { world, browser, solve } = setUp();
  const controllers = [new AbortController(), new AbortController()];
  const waiting = controllers.map(({ signal }) => browser.waitVerification(playerUrl, signal));
  const ended = Promise.allSettled(waiting);
  controllers[0]?.abort();
  await settle();
  expect(world.windows).toMatchObject([{ open: true }]);
  expect(browser.getState().needsVerification).toBe(true);

  solve();
  expect(await ended).toMatchObject([{ status: "rejected" }, { status: "fulfilled" }]);
});

describe("una lectura que no espera la verificación", () => {
  const askOnly = { whenAsked: "ask" } as const;

  test("se la pide al Usuario, termina, y se puede esperar aparte", async () => {
    const { world, browser, read, solve } = setUp({ focused: false });
    world.respond = () => verificationPage;
    expect(await read(undefined, askOnly)).toEqual({ status: "verification" });
    expect(browser.getState().needsVerification).toBe(true);
    expect(world.notifications).toHaveLength(1);

    let isPassed = false;
    const waiting = browser.waitVerification(null, new AbortController().signal).then(() => {
      isPassed = true;
    });
    await settle();
    expect(isPassed).toBe(false);
    world.notifications[0]?.();
    solve();
    await waiting;
    expect(await read(undefined, askOnly)).toEqual({ status: "read", value: "Karin" });
  });

  test("si ya hacía falta, ni carga la página ni insiste", async () => {
    const { world, read } = setUp({ focused: false });
    world.respond = () => verificationPage;
    await read(undefined, askOnly);
    for (const _ of [1, 2]) {
      expect(await read(undefined, askOnly)).toEqual({ status: "verification" });
    }
    expect(world.loads).toHaveLength(1);
    expect(world.notifications).toHaveLength(1);
  });

  test("si solo la pide un reproductor, las demás páginas se leen", async () => {
    const { browser, read } = setUp();
    browser.waitVerification(playerUrl, new AbortController().signal);
    expect(await read(undefined, askOnly)).toEqual({ status: "read", value: "Karin" });
    expect(browser.getState()).toEqual({ needsVerification: true, isBlocked: false });
  });

  test("si primero la pide un reproductor y después todas las páginas, avisa del cambio", async () => {
    const { world, browser, read } = setUp();
    browser.waitVerification(playerUrl, new AbortController().signal);
    world.respond = () => verificationPage;
    await read(undefined, askOnly);
    expect(world.states).toEqual([
      { needsVerification: true, isBlocked: false },
      { needsVerification: true, isBlocked: true },
    ]);
    expect(browser.getState().isBlocked).toBe(true);
  });

  test("si la vuelve a pedir recién pasada, no abre otra ventana", async () => {
    const { world, browser, read } = setUp();
    world.respond = () => verificationPage;
    await read(undefined, askOnly);
    world.windows[0]?.events.onPage(ok("Inicio"));

    expect(await read(undefined, askOnly)).toEqual({ status: "verification" });
    expect(browser.getState().needsVerification).toBe(true);
    expect(world.windows).toHaveLength(1);
  });

  test("si la pide mucho después de pasarla, sí la vuelve a pedir", async () => {
    const { world, read, solve } = setUp({ focused: false });
    world.respond = () => verificationPage;
    await read(undefined, askOnly);
    world.notifications[0]?.();
    solve();
    await read(undefined, askOnly);

    world.respond = () => verificationPage;
    await read(undefined, askOnly);
    expect(world.notifications).toHaveLength(2);
  });

  test("la de un reproductor que ya nadie espera no cuenta como pasada", async () => {
    const { world, browser, read } = setUp({ focused: false });
    const controller = new AbortController();
    const waiting = browser.waitVerification(playerUrl, controller.signal);
    controller.abort();
    await expect(waiting).rejects.toThrow();

    world.respond = () => verificationPage;
    await read(undefined, askOnly);
    expect(world.notifications).toHaveLength(2);
  });

  test("esperar una que ya se pasó termina enseguida", async () => {
    const { browser } = setUp();
    await browser.waitVerification(null, new AbortController().signal);
    expect(browser.getState().needsVerification).toBe(false);
  });
});

describe("si la pide un Sitio libre", () => {
  test.each(["wait", "ask", "skip", "probe"] as const)(
    "con %s es que no responde, y al Usuario no se le pide nada",
    async (whenAsked) => {
      for (const focused of [true, false]) {
        const { world, browser, read } = setUp({ isLibre: true, focused });
        world.respond = () => verificationPage;

        expect(await read(undefined, { whenAsked, notifyAgain: true })).toEqual({
          status: "unresponsive",
        });
        expect(world.loads).toHaveLength(1);
        expect(browser.getState()).toEqual({ needsVerification: false, isBlocked: false });
        browser.openVerification();
        expect(world.windows).toEqual([]);
        expect(world.notifications).toEqual([]);

        // Si deja de pedirla, se lee como siempre.
        world.respond = () => ok("Karin");
        expect(await read()).toEqual({ status: "read", value: "Karin" });
      }
    },
  );

  test("tampoco si la pide al pedirle más datos, ni uno de sus reproductores", async () => {
    const { world, browser } = setUp({ isLibre: true });
    const { signal } = new AbortController();
    world.answerPost = () => verificationPage;
    const readMore = ({ post }: OpenPage) => post("/mas", {});

    expect(await browser.read(url, readMore, { signal })).toEqual({ status: "unresponsive" });
    await browser.waitVerification("https://animeav1.com/reproductor", signal);
    expect(browser.getState()).toEqual({ needsVerification: false, isBlocked: false });
    expect(world.windows).toEqual([]);
  });

  test("y si deja de ser libre, o empieza a serlo, le hace caso", async () => {
    const { world, browser, read } = setUp({ isLibre: true });
    world.respond = () => verificationPage;
    expect(await read()).toEqual({ status: "unresponsive" });

    world.isLibre = false;
    const pending = read();
    await settle();
    expect(browser.getState()).toEqual({ needsVerification: true, isBlocked: true });
    expect(world.windows).toMatchObject([{ open: true }]);

    world.isLibre = true;
    browser.cancelVerification();
    expect(await pending).toEqual({ status: "unresponsive" });
    expect(browser.getState()).toEqual({ needsVerification: false, isBlocked: false });
    expect(world.windows).toMatchObject([{ open: false }]);
  });
});
