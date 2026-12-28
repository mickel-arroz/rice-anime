import { type ElectronApplication, expect, type Locator, type Page } from "@playwright/test";
import { episodiosUpTo, fixture } from "../src/main/sitios/jkanime/testing.ts";
import { card, episodios, panel, tablero, test } from "./anime-fixtures.ts";
import { setFocused, verificationPage } from "./fixtures.ts";
import { boxOf, chooseTramo, isInside, tramo } from "./pantalla.ts";

/** Si tiene el foco. `toBeFocused` exigiría además que la ventana estuviera al frente. */
const isFocused = (one: Locator) => one.evaluate((one) => one === document.activeElement);
/** Que se buscan más Episodios solo lo oyen los lectores de pantalla. */
const searchingMore = (window: Page) => panel(window).getByText("Buscando más en jkanime");
const windowCount = (app: ElectronApplication) =>
  app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);

test("muestra un Anime con todos sus Episodios, y lo guarda para la próxima vez", async ({
  opened: { site, app, window },
}) => {
  const { promise, resolve } = Promise.withResolvers<void>();
  site.held = promise;
  site.episodios = [...episodiosUpTo(20), { id: 9000, number: 6.5 }].sort(
    (a, b) => a.number - b.number,
  );
  await card(window).click();

  // Sus datos llegan antes que sus Episodios.
  await expect(panel(window).getByRole("heading", { name: "One Piece" })).toBeVisible();
  await expect(panel(window)).toContainText("Una historia épica de piratas");
  await expect(tablero(window)).toHaveAttribute("aria-busy", "true");
  await expect(tablero(window).getByText("Leyendo Episodios")).toHaveClass("visually-hidden");
  resolve();

  await expect(episodios(window)).toHaveCount(21);
  await expect(episodios(window).nth(6)).toContainText("Episodio 6.5, especial");
  await expect(panel(window)).toContainText("21 Episodios, el último detectado ahora");
  await expect(panel(window).locator("img").first()).toHaveAttribute("src", /one-piece\.jpg$/);
  expect(site.episodioPages).toEqual([1, 2]);
  await expect.poll(() => windowCount(app)).toBe(1);

  // La segunda vez se ve lo guardado sin esperar a jkanime, y solo se pide lo que puede faltar.
  await panel(window).getByRole("button", { name: "Cerrar" }).click();
  site.held = new Promise(() => {});
  await card(window).click();
  await expect(episodios(window)).toHaveCount(21);
  await expect(searchingMore(window)).toHaveClass("visually-hidden");
  await expect.poll(() => site.episodioPages).toEqual([1, 2, 2]);
});

test("mientras busca más Episodios no se mueve nada, ni al terminar sin nuevos", async ({
  opened: { site, window },
}) => {
  site.episodios = episodiosUpTo(20);
  await card(window).click();
  await expect(episodios(window)).toHaveCount(20);
  await expect(searchingMore(window)).toHaveCount(0);
  const settled = await boxOf(tablero(window));
  await panel(window).getByRole("button", { name: "Cerrar" }).click();

  const { promise, resolve } = Promise.withResolvers<void>();
  site.held = promise;
  await card(window).click();
  await expect(searchingMore(window)).toHaveClass("visually-hidden");
  await expect.poll(() => boxOf(tablero(window))).toEqual(settled);
  // Todas las medidas que tiene desde aquí hasta que termina.
  await tablero(window).evaluate((tablero) => {
    const seen = new Set<string>();
    Object.assign(globalThis, { seen });
    const look = () => {
      const { top, height } = tablero.getBoundingClientRect();
      seen.add(`${top.toFixed(1)} ${height.toFixed(1)}`);
      requestAnimationFrame(look);
    };
    look();
  });
  resolve();
  await expect(searchingMore(window)).toHaveCount(0);

  expect(await boxOf(tablero(window))).toEqual(settled);
  const seen = await window.evaluate(async () => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return [...(globalThis as unknown as { seen: Set<string> }).seen];
  });
  expect(seen).toHaveLength(1);
});

test("se cierra con Cerrar, con Escape o pulsando fuera, y devuelve el foco", async ({
  opened: { site, app, window },
}) => {
  site.held = new Promise(() => {});
  const closings = [
    () => panel(window).getByRole("button", { name: "Cerrar" }).click(),
    () => window.keyboard.press("Escape"),
    () => window.mouse.click(100, 400),
  ];
  for (const closePanel of closings) {
    await card(window).click();
    await expect(panel(window)).toBeVisible();
    expect(await isFocused(panel(window).getByRole("button", { name: "Cerrar" }))).toBe(true);
    await expect.poll(() => windowCount(app)).toBe(2);

    await closePanel();

    await expect(panel(window)).toHaveCount(0);
    expect(await isFocused(card(window))).toBe(true);
    // La lectura se canceló: su ventana ya no existe.
    await expect.poll(() => windowCount(app)).toBe(1);
  }

  // Un clic dentro no lo cierra, y el foco no sale de él.
  await card(window).click();
  await panel(window).getByRole("heading", { name: "One Piece" }).click();
  for (let i = 0; i < 4; i++) {
    await window.keyboard.press("Tab");
    expect(
      await window.evaluate(() => {
        const { activeElement, body } = document;
        return activeElement === body || !!activeElement?.closest("dialog");
      }),
    ).toBe(true);
  }
  await expect(panel(window)).toBeVisible();
});

test("con más de 100 Episodios van por tramos, y abre en el último", async ({
  opened: { site, window },
}) => {
  site.episodios = episodiosUpTo(124);
  await card(window).click();

  // Son 8 páginas de Episodios, con sus pausas.
  await expect(panel(window)).toContainText("124 Episodios", { timeout: 30_000 });
  await expect(episodios(window)).toHaveCount(24);
  await expect(episodios(window).first()).toContainText("101");

  await chooseTramo(window, "1 a 100");
  await expect(episodios(window)).toHaveCount(100);
  await expect(episodios(window).first()).toContainText("01");

  // El tramo va a la derecha: junto al texto, o debajo si no cabe. Su lista no se sale.
  for (const [width, height] of [
    [1100, 720],
    [700, 600],
    [420, 600],
  ] as const) {
    await window.setViewportSize({ width, height });
    await expect
      .poll(async () => {
        const [button, cells] = [
          await boxOf(tramo(window)),
          await boxOf(tablero(window).getByRole("list").first()),
        ];
        return Math.abs(button.x + button.width - (cells.x + cells.width));
      })
      .toBeLessThan(1);
    await tramo(window).click();
    await expect.poll(() => isInside(window.locator("[popover]"), null)).toBe(true);
    await window.keyboard.press("Escape");
  }
});

test("si jkanime falla, un Anime sin guardar muestra el aviso, y se puede reintentar", async ({
  opened: { site, window },
}) => {
  const { anime } = site;
  site.anime = { status: 503, html: "" };
  await card(window).click();
  await expect(panel(window).getByRole("alert")).toContainText("jkanime no respondió");
  await expect(episodios(window)).toHaveCount(0);

  site.anime = { status: 200, html: "<h1>Un rediseño</h1>" };
  await panel(window).getByRole("button", { name: "Reintentar" }).click();
  await expect(panel(window).getByRole("alert")).toContainText("No pudimos leer la página");
  await expect(panel(window).getByRole("button", { name: "Reintentar" })).toHaveCount(0);

  site.anime = { status: 404, html: fixture("no-encontrada.html") };
  await window.keyboard.press("Escape");
  await card(window).click();
  await expect(panel(window)).toContainText("jkanime ya no tiene este Anime.");

  site.anime = anime;
  await window.keyboard.press("Escape");
  await card(window).click();
  await expect(episodios(window)).toHaveCount(12);
});

test("si jkanime falla, un Anime guardado muestra sus Episodios con un aviso", async ({
  opened: { site, window },
}) => {
  await card(window).click();
  await expect(panel(window)).toContainText("el último detectado");
  await window.keyboard.press("Escape");

  site.anime = { status: 503, html: "" };
  await card(window).click();

  await expect(panel(window).getByRole("alert")).toHaveText(
    "Ves los Episodios guardados. No pudimos comprobar si hay más en jkanime.",
  );
  await expect(episodios(window)).toHaveCount(12);
});

test("si pide la verificación, lo guardado sigue a la vista y al pasarla se actualiza solo", async ({
  opened: { site, app, window, jkanimeUrl },
}) => {
  await setFocused(app, false);
  await app.evaluate(({ Notification }) => {
    Notification.prototype.show = () => {};
  });
  site.protected = true;
  await card(window).click();
  // Sin guardar: el aviso, en lugar del detalle.
  await expect(panel(window).getByRole("alert")).toContainText("jkanime pide una verificación");
  await expect(episodios(window)).toHaveCount(0);
  site.protected = false;
  await window.keyboard.press("Escape");
  await card(window).click();
  await expect(panel(window)).toContainText("el último detectado");
  await window.keyboard.press("Escape");

  // Guardado, y el reto llega al pedir los Episodios, no con la página.
  site.expiresOnAnime = true;
  site.episodios = episodiosUpTo(14);
  await card(window).click();
  await expect(panel(window)).toContainText("Ves los Episodios guardados.");
  await expect(episodios(window)).toHaveCount(12);
  await panel(window).getByRole("button", { name: "Pasar verificación" }).click();
  const verification = await verificationPage(app, jkanimeUrl);
  await verification.getByText("Verifique que es un ser humano").click();

  await expect(episodios(window)).toHaveCount(14);
  await expect(panel(window)).not.toContainText("Ves los Episodios guardados.");
});

test("sin conexión con la API, el Anime se lee igual de jkanime", async ({
  opened: { api, window },
}) => {
  api.offline = true;
  await card(window).click();

  await expect(episodios(window)).toHaveCount(12);
  await expect(panel(window)).toContainText("12 Episodios");
  await expect(panel(window)).not.toContainText("detectado");
});

test("mientras carga muestra Skeletons", async ({ opened: { site, window } }) => {
  const { promise, resolve } = Promise.withResolvers<void>();
  site.heldAnime = promise;
  await card(window).click();
  await expect(
    panel(window).locator("[aria-busy=true]").filter({ hasText: "Leyendo el Anime en jkanime" }),
  ).toBeVisible();
  resolve();
  await expect(episodios(window)).toHaveCount(12);
});
