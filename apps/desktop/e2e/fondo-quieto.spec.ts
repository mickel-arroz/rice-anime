import { expect, type Page } from "@playwright/test";
import { followElsewhere, type Opened, test } from "./anime-fixtures.ts";
import { accountItem, openAccountMenu } from "./fixtures.ts";
import { cards, results } from "./pantalla.ts";

/* Un panel se pone encima de la página: detrás no se mueve nada, aunque su barra de desplazamiento desaparezca. */

/** Dónde está y cuánto mide todo lo de detrás, también los pétalos, y cuánto se desplazó. */
const fondo = (window: Page) =>
  window.evaluate(() => {
    // Hasta el siguiente cuadro no llega lo que se mueva al cambiar de tamaño.
    return new Promise<string[]>((resolve) =>
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const behind = [...document.body.querySelectorAll("*")].filter(
            // El menú del perfil se cierra al elegir.
            (one) => !one.closest("dialog, [role=menu], [popover]"),
          );
          resolve([
            `scroll ${scrollY}`,
            ...behind.map((one) => {
              const { x, y, width, height } = one.getBoundingClientRect();
              return [one.tagName, ...[x, y, width, height].map((side) => side.toFixed(2))].join(
                " ",
              );
            }),
          ]);
        }),
      ),
    );
  });

const hasScrollbar = (window: Page) =>
  window.evaluate(() => innerWidth > document.documentElement.clientWidth);

/** Abre un panel, y luego lo cierra, sin que cambie nada detrás. */
async function expectQuieto(window: Page, open: () => Promise<void>) {
  const before = await fondo(window);
  await open();
  const dialog = window.getByRole("dialog");
  await expect(dialog).toBeVisible();
  expect(await fondo(window)).toEqual(before);
  // El velo y el panel llegan hasta el borde de la ventana, cuando termina de entrar.
  await expect
    .poll(() => dialog.evaluate((one) => innerWidth - one.getBoundingClientRect().right))
    .toBeCloseTo(0, 0);
  await window.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(await fondo(window)).toEqual(before);
}

const openAjustes = async (window: Page) => {
  await openAccountMenu(window);
  // Sin el ratón: en una ventana tan baja, Playwright desplazaría la página para pulsarlo.
  await accountItem(window, "Ajustes").evaluate((item: HTMLElement) => item.click());
};

/** Los sigue otro Dispositivo, y la app se vuelve a abrir con ellos. */
async function seguirVarios(opened: Opened) {
  const episodios = Array.from({ length: 12 }, (_, index) => ({ number: index + 1 }));
  for (const index of [1, 2, 3, 4]) {
    const ficha = { sitio: "animeav1", slug: `anime-${index}`, title: `Faro ${index}` } as const;
    await followElsewhere(opened, { ...ficha, episodios, start: 1 });
  }
  // Al abrir uno se leen sus Episodios, y los nuevos sí cambiarían su card.
  opened.animeav1.heldAnime = new Promise(() => {});
  const window = await opened.reopen();
  await expect(cards(window)).toHaveCount(4);
  return window;
}

test("en la búsqueda caben tres cards por fila como mucho, y llenan el ancho", async ({
  opened: { window },
}) => {
  for (const [width, columns] of [
    [700, 1],
    [1300, 2],
    [1620, 3],
    [1920, 3],
    [3840, 3],
  ] as const) {
    await window.setViewportSize({ width, height: 900 });
    const { count, free } = await results(window).evaluateAll((all) => {
      const boxes = all.map((one) => one.getBoundingClientRect());
      const right = all[0]?.parentElement?.getBoundingClientRect().right ?? 0;
      return {
        count: new Set(boxes.map(({ x }) => x)).size,
        free: right - Math.max(...boxes.map((box) => box.right)),
      };
    });
    expect({ width, count }).toEqual({ width, count: columns });
    expect(free).toBeCloseTo(0, 0);
  }
});

test("al abrir un Anime de la búsqueda, las columnas de detrás no cambian con ningún ancho", async ({
  opened: { window },
}) => {
  const columns = () =>
    results(window).evaluateAll(
      (all) => new Set(all.map((one) => one.getBoundingClientRect().x)).size,
    );
  // El ancho justo para que quepa otra columna sin la barra, pero no con ella.
  let width = 1100;
  await window.setViewportSize({ width, height: 720 });
  const few = await columns();
  while ((await columns()) === few) {
    width += 5;
    await window.setViewportSize({ width, height: 720 });
  }
  for (const one of [width - 5, 1100, 700]) {
    await window.setViewportSize({ width: one, height: 720 });
    expect(await hasScrollbar(window)).toBe(true);
    await expectQuieto(window, () => results(window).first().getByRole("button").click());
  }
});

test.describe("en las demás pantallas", () => {
  test.use({ failingAtOpen: "POST /revision/lock", searchedAtOpen: false });

  test("tampoco se mueve nada, ni con Ajustes, ni con la página desplazada", async ({ opened }) => {
    test.slow();
    const window = await seguirVarios(opened);
    await window.setViewportSize({ width: 1100, height: 480 });
    expect(await hasScrollbar(window)).toBe(true);
    const abrir = () => cards(window).nth(1).click();
    await cards(window).nth(1).scrollIntoViewIfNeeded();
    await expectQuieto(window, abrir);
    await window.evaluate(() => scrollTo(0, 0));
    await expectQuieto(window, () => openAjustes(window));

    await openAccountMenu(window);
    await accountItem(window, "Dispositivos").click();
    await expect(window.getByRole("heading", { name: "Dispositivos" })).toBeVisible();
    await window.setViewportSize({ width: 1100, height: 300 });
    // El menú del perfil está arriba: abrirlo desplazaría la página.
    await window.evaluate(() => scrollTo(0, 0));
    expect(await hasScrollbar(window)).toBe(true);
    await expectQuieto(window, () => openAjustes(window));
  });

  test("sin barra no queda ningún hueco", async ({ opened }) => {
    const { window } = opened;
    await window.setViewportSize({ width: 1100, height: 3000 });
    expect(await hasScrollbar(window)).toBe(false);
    await expectQuieto(window, () => openAjustes(window));
  });
});
