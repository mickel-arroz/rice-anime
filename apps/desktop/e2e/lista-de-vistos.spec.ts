import { expect, type Page } from "@playwright/test";
import type { FichaUpload } from "@rice-anime/shared";
import { inPanel, type Opened, panel, readElsewhere, test } from "./anime-fixtures.ts";
import { textosQueNoSeLeen } from "./contraste.ts";
import { coverUrl } from "./fake-animeav1.ts";
import { answerImages, focusLater, home, setTheme } from "./fixtures.ts";
import { boxOf, button, isInside } from "./pantalla.ts";

/* La lista "Vistos", debajo de "Estoy viendo". */

const revision = "POST /revision/lock";
// La primera Revisión no hace falta, y ocuparía el Sitio.
test.use({ failingAtOpen: revision, searchedAtOpen: false });

const lista = (window: Page) => window.getByRole("region", { name: "Vistos", exact: true });
const cards = (window: Page) => lista(window).getByRole("listitem").getByRole("button");
const card = (window: Page, title: string) =>
  lista(window).getByRole("button", { name: title, exact: true });
const titles = (window: Page) =>
  lista(window)
    .locator("[title]")
    .evaluateAll((all) => all.map((one) => one.getAttribute("title")));
const encabezado = (window: Page) =>
  window.getByRole("heading", { name: "Vistos", exact: true, level: 1 });

const nameOf = (number: number) => `Anime ${number}`;
const slugOf = (number: number) => `anime-${number}`;
/** Del más reciente al más antiguo. */
const names = (from: number, to: number) =>
  Array.from({ length: from - to + 1 }, (_, index) => nameOf(from - index));

/** Otro Dispositivo lee un Anime, que ya terminó. */
const leer = (opened: Opened, number: number, estado: FichaUpload["estado"] = "finished") =>
  readElsewhere(opened, {
    ...{ sitio: "animeav1", slug: slugOf(number), title: nameOf(number), estado },
    ...{ imageUrl: coverUrl(number), tipo: "series", episodios: [{ number: 1 }] },
  });
/** Y lo marca como Visto. */
async function marcar(opened: Opened, number: number, calificacion = 4) {
  await leer(opened, number);
  await opened.otherDispositivo("PUT", `/vistos/animeav1/${slugOf(number)}`, { calificacion });
}
async function marcarHasta(opened: Opened, last: number) {
  for (let number = 1; number <= last; number++) await marcar(opened, number);
}

/** Vuelve a abrir la app, con lo que ya hay en la API. */
async function reabrir({ reopenApp }: Opened) {
  const app = await reopenApp();
  const window = await app.firstWindow();
  await answerImages(window);
  return { app, window };
}

test("los últimos marcados van primero: se ven 8, y un botón enseña el resto", async ({
  opened,
}) => {
  await marcarHasta(opened, 10);
  // Cambiar la Calificación no lo vuelve a poner el primero.
  await marcar(opened, 3, 4.5);
  const { window } = await reabrir(opened);
  await expect(cards(window)).toHaveCount(8);
  expect(await titles(window)).toEqual(names(10, 3));
  await expect(card(window, nameOf(3))).toHaveAccessibleDescription("4,5 de 5 estrellas");
  await expect(card(window, nameOf(3))).toContainText("4,5");
  // Debajo de "Estoy viendo".
  const [suya, otra] = [await boxOf(lista(window)), await boxOf(home(window))];
  expect(suya.y).toBeGreaterThanOrEqual(otra.y + otra.height);

  // El foco sigue por el primero de los nuevos.
  await button(window, "Ver los 10").press("Enter");
  await expect(cards(window)).toHaveCount(10);
  expect(await titles(window)).toEqual(names(10, 1));
  await expect(card(window, nameOf(2))).toBeFocused();
  await button(window, "Ver menos").press("Enter");
  await expect(cards(window)).toHaveCount(8);
  await expect(button(window, "Ver los 10")).toBeFocused();
  await expect.poll(() => isInside(button(window, "Ver los 10"), null)).toBe(true);
});

test("abrir uno lleva a su Detalle, y al cerrarlo el foco vuelve a él, o al título si ya no está", async ({
  opened,
}) => {
  await marcarHasta(opened, 9);
  // El sitio de prueba responde "One Piece" a todos: se le reconoce por su Calificación.
  await marcar(opened, 2, 2.5);
  const { app, window } = await reabrir(opened);
  await expect(cards(window)).toHaveCount(8);
  // El último de los que se ven.
  await card(window, nameOf(2)).press("Enter");
  await expect(panel(window).getByRole("img", { name: "2,5 de 5 estrellas" })).toBeVisible();
  await inPanel(window, "Cerrar").press("Enter");
  await expect(card(window, nameOf(2))).toBeFocused();

  await card(window, nameOf(2)).press("Enter");
  await marcar(opened, 10);
  await focusLater(app);
  await expect(card(window, nameOf(2))).toHaveCount(0);
  await window.keyboard.press("Escape");
  await expect(panel(window)).toHaveCount(0);
  await expect(encabezado(window)).toBeFocused();
});

test("el botón “Vistos” baja hasta la lista, con el ratón y con el teclado", async ({ opened }) => {
  await marcarHasta(opened, 9);
  const { window } = await reabrir(opened);
  await window.setViewportSize({ width: 1100, height: 480 });
  await expect(cards(window)).toHaveCount(8);
  const isAtTop = async () => (await boxOf(encabezado(window))).y < 100;
  for (const go of [
    () => button(window, "Vistos").click(),
    () => button(window, "Vistos").press("Enter"),
  ]) {
    await window.evaluate(() => scrollTo(0, 0));
    await expect.poll(isAtTop).toBe(false);
    await go();
    await expect.poll(isAtTop).toBe(true);
    await expect(encabezado(window)).toBeFocused();
  }
  // Lo siguiente es el primero de la lista.
  await window.keyboard.press("Tab");
  await expect(card(window, nameOf(9))).toBeFocused();
});

test("vacía, explica cómo marcar uno", async ({ opened: { window } }) => {
  await expect(lista(window)).toContainText("Todavía no has marcado ninguno");
  await expect(lista(window)).toContainText(
    "Abre un Anime que ya terminó y pulsa “¿Visto?”, debajo de sus géneros.",
  );
  await expect(cards(window)).toHaveCount(0);
});

test("enseña que carga, y si falla lo dice y deja reintentarlo", async ({ opened }) => {
  const { api } = opened;
  await marcar(opened, 1);
  let release = () => {};
  api.held = new Promise((resolve) => {
    release = resolve;
  });
  api.failing = [revision, "GET /vistos"];
  const { window } = await reabrir(opened);
  await expect(lista(window).getByRole("status")).toHaveText("Cargando tus Animes vistos");
  await expect(lista(window)).toHaveAttribute("aria-busy", "true");
  release();
  await expect(lista(window).getByRole("alert")).toHaveText("No pudimos cargar tus Animes vistos.");
  await expect(lista(window)).toHaveAttribute("aria-busy", "false");

  api.failing = revision;
  await lista(window).getByRole("button", { name: "Reintentar" }).click();
  await expect(card(window, nameOf(1))).toBeVisible();
});

test("se pone al día en cada Sincronización, y uno que volvió a emisión sigue ahí y lo dice", async ({
  opened,
}) => {
  await marcarHasta(opened, 2);
  const { app, window } = await reabrir(opened);
  await expect(cards(window)).toHaveCount(2);
  await expect(lista(window)).not.toContainText("En emisión");

  await marcar(opened, 3);
  await marcar(opened, 1, 1.5);
  await leer(opened, 2, "airing");
  await focusLater(app);
  await expect(cards(window)).toHaveCount(3);
  expect(await titles(window)).toEqual(names(3, 1));
  await expect(card(window, nameOf(1))).toHaveAccessibleDescription("1,5 de 5 estrellas");
  await expect(card(window, nameOf(2))).toHaveAccessibleDescription("En emisión 4 de 5 estrellas");
  await expect(card(window, nameOf(3))).not.toContainText("En emisión");

  // Otro Dispositivo quita uno, y esta PC cambia otro y lo quita.
  await opened.otherDispositivo("DELETE", `/vistos/animeav1/${slugOf(2)}`);
  await focusLater(app);
  await expect(cards(window)).toHaveCount(2);
  expect(await titles(window)).toEqual([nameOf(3), nameOf(1)]);
  const marcado = panel(window).getByRole("button", { name: /^Visto/ });
  await card(window, nameOf(1)).press("Enter");
  await marcado.click();
  await window.keyboard.press("5");
  await window.keyboard.press("Enter");
  await expect(panel(window).getByRole("img", { name: "5 de 5 estrellas" })).toBeVisible();
  await expect(lista(window).getByText("5", { exact: true })).toHaveCount(1);
  await marcado.click();
  await button(window, "Quitar de Vistos").click();
  await button(window, "Sí, quitarlo").click();
  await expect(marcado).toHaveCount(0);
  await inPanel(window, "Cerrar").press("Enter");
  await expect(encabezado(window)).toBeFocused();
  expect(await titles(window)).toEqual([nameOf(3)]);
});

test("cabe en cualquier ventana y se lee en los dos temas", async ({ opened }) => {
  await marcarHasta(opened, 9);
  await leer(opened, 9, "airing");
  const largo = "Reencarné como el Farero Más Débil del Reino, y Ahora la Princesa Dragón ".repeat(
    3,
  );
  await readElsewhere(opened, {
    ...{ sitio: "animeav1", slug: slugOf(8), title: largo.trim(), estado: "finished" },
    episodios: [{ number: 1 }],
  });
  const { window } = await reabrir(opened);
  await expect(cards(window)).toHaveCount(8);
  for (const width of [1100, 700, 520, 320]) {
    await window.setViewportSize({ width, height: 480 });
    const suya = await boxOf(lista(window));
    const boxes = await Promise.all((await cards(window).all()).map(boxOf));
    for (const box of boxes) {
      expect(box.x + box.width).toBeLessThanOrEqual(suya.x + suya.width);
      // Las de una fila miden lo mismo.
      const row = boxes.filter(({ y }) => y === box.y);
      expect(new Set(row.map(({ height }) => height)).size).toBe(1);
    }
    expect(await window.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  }
  for (const theme of ["light", "dark"] as const) {
    await setTheme(window, theme);
    expect(await textosQueNoSeLeen(window)).toEqual([]);
  }
});
