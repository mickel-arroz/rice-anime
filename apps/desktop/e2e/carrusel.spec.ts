import { type ElectronApplication, expect, type Locator, type Page } from "@playwright/test";
import { type Opened, skipToNextCheck, test } from "./anime-fixtures.ts";
import { mainWindow } from "./fixtures.ts";
import { button } from "./pantalla.ts";
import { abrirConNuevos, cards, noMeInteresa, seguirEnOtro } from "./seccion-animes-nuevos.ts";

// La primera Revisión la hace otro Dispositivo, con los Animes nuevos de cada test.
test.use({ failingAtOpen: "POST /revision/lock", searchedAtOpen: false });

/** Lo que mide una card, con el espacio que la separa de la siguiente, y el margen de los lados. */
const cardWidth = 380;
const step = cardWidth + 12;
const margin = 32;
/** El de la derecha, junto a los Últimos agregados. */
const endMargin = 20;
/** La ventana con la que en la fila caben dos cards enteras. */
const wide = 1480;

const row = (window: Page) => window.getByRole("list", { name: "Animes nuevos" });
const card = (window: Page, index: number) => button(window, titleOf(index));
const previous = (window: Page) => button(window, "Animes nuevos anteriores");
const next = (window: Page) => button(window, "Animes nuevos siguientes");
const skip = (window: Page) => button(window, "Saltar a Estoy viendo");
const detalle = (window: Page, index: number) =>
  window.getByRole("dialog", { name: titleOf(index) });

const titleOf = (index: number) => `Nuevo ${index}`;
/** Van en el orden de su número: su primer Episodio sale a la vez en todos, y entonces cuenta el slug. */
const animeOf = (index: number) => ({
  ...{ id: 9100 + index, slug: `nuevo-${String(index).padStart(2, "0")}`, title: titleOf(index) },
  daysAgo: 2 + index / 10,
});

/** Los que sigue el Usuario no están en la fila: así llegan a ella desde otro Dispositivo. */
const dejarEnOtro = ({ otherDispositivo }: Opened, index: number) =>
  otherDispositivo("DELETE", `/seguimientos/animeav1/${animeOf(index).slug}`);

/** La app, con tantos Animes nuevos. Los de `seguidos` ya los sigue. */
async function abrir(opened: Opened, count: number, seguidos: number[] = []) {
  const animes = Array.from({ length: count }, (_, index) => animeOf(index));
  const { app, window } = await abrirConNuevos(opened, animes, seguidos.map(animeOf));
  await resize(app, window, wide);
  return { app, window };
}

async function resize(app: ElectronApplication, window: Page, width: number, height = 720) {
  const own = await mainWindow(app);
  await own.evaluate((own, [width, height]) => own.setContentSize(width, height), [
    width,
    height,
  ] as const);
  // Windows cuenta también el borde.
  await expect
    .poll(async () => Math.abs((await window.evaluate(() => innerWidth)) - width))
    .toBeLessThan(30);
}

/** Dónde termina la fila. */
const endOf = (window: Page) => row(window).evaluate((row) => row.getBoundingClientRect().right);
const leftOf = async (locator: Locator) => (await locator.boundingBox())?.x ?? Number.NaN;
/** Por dónde va la fila. */
const position = (window: Page) => row(window).evaluate((row) => row.scrollLeft);
/** Espera a que la fila deje de moverse ahí. */
const expectLeft = (locator: Locator, left: number) =>
  expect.poll(async () => Math.abs((await leftOf(locator)) - left)).toBeLessThan(2);

test("las flechas salen solo si no caben todas, también al cambiar el ancho de la ventana", async ({
  opened,
}) => {
  const { app, window } = await abrir(opened, 2);
  await expect(next(window)).toHaveCount(0);
  await expect(previous(window)).toHaveCount(0);
  await expect(skip(window)).toHaveCount(0);

  await resize(app, window, 700);
  await expect(next(window)).toBeVisible();
  await expect(previous(window)).toBeVisible();
  // Con la forma de los demás botones.
  await expect(next(window)).toHaveCSS("border-radius", "8px");

  // Se van con el foco puesto: pasa a la primera card, que ya se ve.
  await next(window).focus();
  await resize(app, window, wide);
  await expect(next(window)).toHaveCount(0);
  await expect(card(window, 0)).toBeFocused();
});

test("cada flecha avanza las cards que se ven enteras, y en su extremo se desactiva", async ({
  opened,
}) => {
  const { app, window } = await abrir(opened, 6);
  await expect(previous(window)).toBeDisabled();
  await expect(next(window)).toBeEnabled();

  await next(window).click();
  await expectLeft(cards(window).nth(2), margin);
  await expect(previous(window)).toBeEnabled();
  await expect(next(window)).toBeEnabled();

  // Al final, la última queda alineada con el borde derecho.
  await next(window).click();
  await expect(next(window)).toBeDisabled();
  await expectLeft(cards(window).last(), (await endOf(window)) - endMargin - cardWidth);
  // Sigue a la vista y con el foco, pero no hace nada.
  await expect(next(window)).toBeFocused();
  const atEnd = await position(window);
  await next(window).click({ force: true });
  expect(await position(window)).toBe(atEnd);

  // Dos seguidas: la segunda cuenta desde donde iba a parar la primera.
  await previous(window).evaluate((button: HTMLElement) => {
    button.click();
    button.click();
  });
  await expectLeft(cards(window).first(), margin);
  await expect(previous(window)).toBeDisabled();

  await resize(app, window, 700);
  await next(window).evaluate((button: HTMLElement) => {
    button.click();
    button.click();
  });
  await expectLeft(cards(window).nth(2), margin);
});

test("el gesto lateral mueve la fila y no la página; el vertical, encima de la fila, mueve la página", async ({
  opened,
}) => {
  const { app, window } = await abrir(opened, 8);
  await resize(app, window, 700, 500);
  const pageTop = () => window.evaluate(() => scrollY);
  await cards(window).first().hover();
  // Para ponerle el ratón encima, puede que la página se moviera un poco.
  const top = await pageTop();

  await window.mouse.wheel(500, 0);
  await expect.poll(() => position(window)).toBeGreaterThan(400);
  expect(await pageTop()).toBe(top);
  await expect(previous(window)).toBeEnabled();
  await window.mouse.wheel(9000, 0);
  await expect(next(window)).toBeDisabled();
  await expect(cards(window).last()).toBeInViewport({ ratio: 1 });

  const before = await position(window);
  await window.mouse.wheel(0, 60);
  await expect.poll(pageTop).toBeGreaterThan(top + 40);
  expect(await position(window)).toBe(before);
});

test("con el teclado se llega a todas, la que tiene el foco se ve entera, e Intro la abre", async ({
  opened,
}) => {
  const { window } = await abrir(opened, 7);
  await button(window, "Revisar ahora").focus();
  const before = await position(window);
  await window.keyboard.press("Tab");
  await expect(skip(window)).toBeFocused();
  await expect(skip(window)).toBeInViewport({ ratio: 1 });
  await window.keyboard.press("Tab");
  await expect(previous(window)).toBeFocused();
  // Solo se ve mientras tiene el foco.
  await expect(skip(window)).not.toBeInViewport({ ratio: 0.1 });
  await window.keyboard.press("Tab");
  await expect(next(window)).toBeFocused();
  expect(await position(window)).toBe(before);

  const end = await endOf(window);
  for (const index of Array(7).keys()) {
    await window.keyboard.press("Tab");
    await expect(card(window, index)).toBeFocused();
    await expect
      .poll(async () => {
        const left = await leftOf(cards(window).nth(index));
        return left > margin - 2 && left + cardWidth < end - endMargin + 2;
      })
      .toBe(true);
    await window.keyboard.press("Tab");
    await expect(noMeInteresa(window, titleOf(index))).toBeFocused();
  }
  for (const _ of Array(2)) await window.keyboard.press("Shift+Tab");
  await window.keyboard.press("Shift+Tab");
  await window.keyboard.press("Enter");
  await expect(detalle(window, 5)).toBeVisible();
  await window.keyboard.press("Escape");
  await expect(card(window, 5)).toBeFocused();

  await skip(window).focus();
  await window.keyboard.press("Enter");
  await expect(window.getByRole("main")).toBeFocused();
  expect(await position(window)).toBeGreaterThan(0);
});

test("para un lector de pantalla es una lista con nombre, y cada card, un botón con el del Anime", async ({
  opened,
}) => {
  const { window } = await abrir(opened, 4);
  await expect(window.getByRole("region", { name: "Animes nuevos" })).toMatchAriaSnapshot(`
    - region "Animes nuevos":
      - heading "Animes nuevos" [level=2]
      - button "Saltar a Estoy viendo"
      - button "Animes nuevos anteriores" [disabled]
      - button "Animes nuevos siguientes"
      - list "Animes nuevos":
        - /children: equal
        - listitem:
          - button "Nuevo 0"
          - 'button "No me interesa: Nuevo 0"'
        - listitem:
          - button "Nuevo 1"
          - 'button "No me interesa: Nuevo 1"'
        - listitem:
          - button "Nuevo 2"
          - 'button "No me interesa: Nuevo 2"'
        - listitem:
          - button "Nuevo 3"
          - 'button "No me interesa: Nuevo 3"'
  `);
  await expect(next(window)).toHaveAttribute("title", "Siguientes");
});

test("el movimiento es suave, e instantáneo si se pide menos movimiento", async ({ opened }) => {
  const { window } = await abrir(opened, 8);
  /** Por dónde va nada más pulsar. */
  const pressed = (locator: Locator) =>
    locator.evaluate((button: HTMLElement) => {
      button.click();
      return document.querySelector("section ul")?.scrollLeft;
    });
  await window.emulateMedia({ reducedMotion: "no-preference" });
  expect(await pressed(next(window))).toBe(0);
  await expectLeft(cards(window).nth(2), margin);

  await window.emulateMedia({ reducedMotion: "reduce" });
  expect(await pressed(previous(window))).toBe(0);
  await expect(previous(window)).toBeDisabled();
  expect(await pressed(next(window))).toBe(2 * step);
});

test("al llegar o quitarse Animes, los que se veían siguen en su sitio y con el foco", async ({
  opened,
}) => {
  const { app, window } = await abrir(opened, 12, [0]);
  let checks = 0;
  /** La app se entera de lo que hizo otro Dispositivo. */
  const enterarse = async (count: number) => {
    const restoreClock = await skipToNextCheck(app, ++checks);
    await expect(cards(window)).toHaveCount(count);
    await restoreClock();
  };
  await next(window).click();
  await expectLeft(cards(window).nth(2), margin);
  await card(window, 4).focus();
  // Con el foco, la fila se para donde esté: puede faltarle un píxel para llegar.
  let left = Number.NaN;
  await expect
    .poll(async () => {
      const before = left;
      left = await leftOf(card(window, 4));
      return left === before;
    })
    .toBe(true);

  await dejarEnOtro(opened, 0);
  await enterarse(12);
  expect(await leftOf(card(window, 4))).toBeCloseTo(left, 0);
  await expect(card(window, 4)).toBeFocused();

  // El primero, que no se ve, y el que está alineado con el título: el siguiente ocupa su lugar.
  await seguirEnOtro(opened, animeOf(0));
  await seguirEnOtro(opened, animeOf(3));
  await enterarse(10);
  expect(await leftOf(card(window, 4))).toBeCloseTo(left - step, 0);
  await expect(card(window, 4)).toBeFocused();

  // Se quita el que tiene el foco.
  await seguirEnOtro(opened, animeOf(4));
  await enterarse(9);
  await expect(card(window, 5)).toBeFocused();
  expect(await leftOf(card(window, 5))).toBeCloseTo(left - step, 0);
});

test("si la fila está al principio, los que llegan salen a la vista", async ({ opened }) => {
  const { app, window } = await abrir(opened, 6, [0]);
  await dejarEnOtro(opened, 0);
  const restoreClock = await skipToNextCheck(app);
  await expect(cards(window)).toHaveCount(6);
  await restoreClock();
  expect(await leftOf(card(window, 0))).toBeCloseTo(margin, 0);
});

test("el que se quita y vuelve recupera su sitio, sin mover los demás", async ({ opened }) => {
  const { window } = await abrir(opened, 9);
  await next(window).click();
  await expectLeft(cards(window).nth(2), margin);

  await card(window, 2).click();
  const detail = detalle(window, 2);
  await detail.getByRole("button", { name: "Estoy viendo" }).click();
  await detail.getByRole("button", { name: "Seguir desde el 1" }).click();
  await expect(cards(window)).toHaveCount(8);
  await expectLeft(card(window, 3), margin);
  await detail.getByRole("button", { name: "Dejar de ver" }).click();
  await expect(cards(window)).toHaveCount(9);
  await expectLeft(card(window, 2), margin);
});

test("al cerrar el Detalle de uno que ya no está, el foco pasa al que ocupa su lugar", async ({
  opened,
}) => {
  const { window } = await abrir(opened, 3);
  /** Lo sigue desde el Detalle, sin cerrarlo. */
  const seguir = async (index: number) => {
    await card(window, index).press("Enter");
    const detail = detalle(window, index);
    await detail.getByRole("button", { name: "Estoy viendo" }).click();
    await detail.getByRole("button", { name: "Seguir desde el 1" }).click();
    await expect(detail.getByRole("button", { name: "Dejar de ver" })).toBeEnabled();
    await expect(card(window, index)).toHaveCount(0);
  };

  // Si vuelve a la fila antes de cerrar, sigue siendo el suyo.
  await seguir(1);
  await detalle(window, 1).getByRole("button", { name: "Dejar de ver" }).click();
  await expect(cards(window)).toHaveCount(3);
  await window.keyboard.press("Escape");
  await expect(card(window, 1)).toBeFocused();

  await seguir(1);
  await window.keyboard.press("Escape");
  await expect(card(window, 2)).toBeFocused();
  await seguir(2);
  await window.keyboard.press("Escape");
  await expect(card(window, 0)).toBeFocused();
  await seguir(0);
  await expect(row(window)).toHaveCount(0);
  await window.keyboard.press("Escape");
  await expect(window.getByRole("main")).toBeFocused();
});

test("al volver a la ventana no se mueve, aunque el foco esté en una card que ya no se ve", async ({
  opened,
}) => {
  const { window } = await abrir(opened, 8);
  await next(window).focus();
  await window.keyboard.press("Tab");
  await expect(card(window, 0)).toBeFocused();
  await cards(window).first().hover();
  await window.mouse.wheel(9000, 0);
  await expect(next(window)).toBeDisabled();
  const before = await position(window);
  // Lo que hace Chromium al dejar la ventana y volver: aquí nunca está en primer plano.
  await card(window, 0).evaluate((button) => {
    button.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    button.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  });
  await window.waitForTimeout(500);
  expect(await position(window)).toBe(before);
});
