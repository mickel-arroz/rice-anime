import { expect, type Page } from "@playwright/test";
import type { FichaUpload } from "@rice-anime/shared";
import { inPanel, type Opened, panel, readElsewhere, test } from "./anime-fixtures.ts";
import { textosQueNoSeLeen } from "./contraste.ts";
import { coverUrl } from "./fake-animeav1.ts";
import { answerImages, focusLater, home, setTheme } from "./fixtures.ts";
import { boxOf, button, expectMenuFits, search } from "./pantalla.ts";

/* La lista "Vistos", en el lugar de "Estoy viendo". */

const revision = "POST /revision/lock";
// La primera Revisión no hace falta, y ocuparía el Sitio.
test.use({ failingAtOpen: revision, searchedAtOpen: false });

const lista = (window: Page) => window.getByRole("region", { name: "Vistos", exact: true });
const cards = (window: Page) => lista(window).getByRole("listitem").getByRole("button");
const card = (window: Page, title: string) =>
  lista(window).getByRole("button", { name: title, exact: true });
const titles = (window: Page) =>
  lista(window)
    .getByRole("listitem")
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

const verVistos = (window: Page) => button(window, "Ver vistos").click();

/** Vuelve a abrir la app, con lo que ya hay en la API, y va a "Vistos". */
async function reabrir({ reopenApp }: Opened) {
  const app = await reopenApp();
  const window = await app.firstWindow();
  await answerImages(window);
  await verVistos(window);
  return { app, window };
}

test("los últimos marcados van primero, y salen todos", async ({ opened }) => {
  await marcarHasta(opened, 10);
  // Cambiar la Calificación no lo vuelve a poner el primero.
  await marcar(opened, 3, 4.5);
  const { window } = await reabrir(opened);
  await expect(cards(window)).toHaveCount(10);
  expect(await titles(window)).toEqual(names(10, 1));
  await expect(card(window, nameOf(3))).toHaveAccessibleDescription("4,5 de 5 estrellas");
  await expect(card(window, nameOf(3))).toContainText("4,5");
});

test("las portadas se piden al acercarse a ellas, y no todas al abrir", async ({ opened }) => {
  const last = 40;
  await marcarHasta(opened, last);
  const app = await opened.reopenApp();
  const window = await app.firstWindow();
  await answerImages(window);
  const pedidas = new Set<string>();
  window.on("request", (request) => pedidas.add(request.url()));
  // Una por fila.
  await window.setViewportSize({ width: 320, height: 480 });
  await verVistos(window);
  await expect(cards(window)).toHaveCount(last);
  await expect.poll(() => pedidas.has(coverUrl(last))).toBe(true);
  expect(pedidas.has(coverUrl(1))).toBe(false);

  await card(window, nameOf(1)).scrollIntoViewIfNeeded();
  await expect.poll(() => pedidas.has(coverUrl(1))).toBe(true);
});

test("abrir uno lleva a su Detalle, y al cerrarlo el foco vuelve a él, o al título si ya no está", async ({
  opened,
}) => {
  await marcarHasta(opened, 9);
  // El sitio de prueba responde "One Piece" a todos: se le reconoce por su Calificación.
  await marcar(opened, 2, 2.5);
  const { app, window } = await reabrir(opened);
  await expect(cards(window)).toHaveCount(9);
  await card(window, nameOf(2)).press("Enter");
  await expect(panel(window).getByRole("img", { name: "2,5 de 5 estrellas" })).toBeVisible();
  await inPanel(window, "Cerrar").press("Enter");
  await expect(card(window, nameOf(2))).toBeFocused();

  await card(window, nameOf(2)).press("Enter");
  await opened.otherDispositivo("DELETE", `/vistos/animeav1/${slugOf(2)}`);
  await focusLater(app);
  await expect(card(window, nameOf(2))).toHaveCount(0);
  await window.keyboard.press("Escape");
  await expect(panel(window)).toHaveCount(0);
  await expect(encabezado(window)).toBeFocused();
});

test("“Ver vistos” los enseña en el lugar de “Estoy viendo”, y se vuelve, con el ratón y con el teclado", async ({
  opened,
}) => {
  await marcarHasta(opened, 9);
  const app = await opened.reopenApp();
  const window = await app.firstWindow();
  await answerImages(window);
  await window.setViewportSize({ width: 1100, height: 480 });
  const ultimos = window.getByRole("complementary", { name: "Últimos agregados" });
  await expect(home(window)).toBeVisible();
  await expect(lista(window)).toHaveCount(0);

  for (const press of [
    (name: string) => button(window, name).click(),
    (name: string) => button(window, name).press("Enter"),
  ]) {
    await press("Ver vistos");
    await expect(cards(window)).toHaveCount(9);
    await expect(encabezado(window)).toBeFocused();
    await expect(home(window)).toHaveCount(0);
    await expect(ultimos).toBeVisible();
    expect(await window.evaluate(() => scrollY)).toBe(0);

    await press("Volver a Estoy viendo");
    await expect(home(window)).toBeVisible();
    await expect(lista(window)).toHaveCount(0);
    await expect(button(window, "Ver vistos")).toBeFocused();
  }

  // Lo siguiente a su título son sus controles, y después el primero de la lista.
  await verVistos(window);
  for (const next of [
    ordenar(window),
    filtrar(window),
    button(window, "Volver a Estoy viendo"),
    card(window, nameOf(9)),
  ]) {
    await window.keyboard.press("Tab");
    await expect(next).toBeFocused();
  }
});

test("vacía, explica cómo marcar uno", async ({ opened: { window } }) => {
  await verVistos(window);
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
  await expect(cards(window)).toHaveCount(9);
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
  // Por ancha que sea, 7 por fila.
  await window.setViewportSize({ width: 3000, height: 900 });
  const tops = (await Promise.all((await cards(window).all()).map(boxOf))).map(({ y }) => y);
  expect(tops.filter((y) => y === tops[0])).toHaveLength(7);
  // Lo que sobra queda igual a los dos lados, quepan 7 o menos.
  for (const width of [3000, 1100, 900]) {
    await window.setViewportSize({ width, height: 900 });
    const suya = await boxOf(lista(window));
    const boxes = await Promise.all((await cards(window).all()).map(boxOf));
    const left = Math.min(...boxes.map(({ x }) => x)) - suya.x;
    const right = suya.x + suya.width - Math.max(...boxes.map(({ x, width }) => x + width));
    expect(Math.abs(left - right)).toBeLessThanOrEqual(1);
  }
  // La portada mide lo mismo que en el Detalle.
  const portada = await boxOf(cards(window).first().locator("img"));
  expect([portada.width, portada.height].map(Math.round)).toEqual([177, 252]);

  for (const theme of ["light", "dark"] as const) {
    await setTheme(window, theme);
    expect(await textosQueNoSeLeen(window)).toEqual([]);
  }
});

/* Su orden y sus filtros. */

const ordenar = (window: Page) => lista(window).getByRole("button", { name: /^Ordenar: / });
const filtrar = (window: Page) => lista(window).getByRole("button", { name: /^Filtrar(: |$)/ });
const radio = (window: Page, name: string) =>
  window.getByRole("menuitemradio", { name, exact: true });
const checkbox = (window: Page, name: string) =>
  window.getByRole("menuitemcheckbox", { name, exact: true });

const variados: [title: string, calificacion: number, tipo: FichaUpload["tipo"]][] = [
  ["Karin", 4, "series"],
  ["Ñandú", 5, "movie"],
  ["Ajin", 2.5, "series"],
  ["Nube", 4.5, "series"],
];
const alMarcar = ["Nube", "Ajin", "Ñandú", "Karin"];

/** Los marcó otro Dispositivo, en ese orden, y la app se vuelve a abrir. */
async function abrirVariados(opened: Opened) {
  for (const [index, [title, calificacion, tipo]] of variados.entries()) {
    const slug = `variado-${index}`;
    await readElsewhere(opened, {
      ...{ sitio: "animeav1", slug, title, tipo, estado: "finished" },
      ...{ imageUrl: coverUrl(index + 1), episodios: [{ number: 1 }] },
    });
    await opened.otherDispositivo("PUT", `/vistos/animeav1/${slug}`, { calificacion });
  }
  const { window } = await reabrir(opened);
  await expect(cards(window)).toHaveCount(variados.length);
  return window;
}
const expectTitles = (window: Page, expected: string[]) =>
  expect.poll(() => titles(window)).toEqual(expected);

test("se ordena por últimos marcados, Calificación o nombre, y el orden se conserva al reabrir", async ({
  opened,
}) => {
  let window = await abrirVariados(opened);
  await expectTitles(window, alMarcar);
  await expect(ordenar(window)).toHaveAccessibleName("Ordenar: Últimos marcados");

  await ordenar(window).click();
  await expect(radio(window, "Últimos marcados")).toBeChecked();
  await radio(window, "Por nombre").click();
  await expectTitles(window, ["Ajin", "Karin", "Nube", "Ñandú"]);
  await expect(ordenar(window)).toBeFocused();

  // Con el teclado.
  await window.keyboard.press("ArrowDown");
  await expect(radio(window, "Por nombre")).toBeFocused();
  await window.keyboard.press("ArrowUp");
  await window.keyboard.press("Enter");
  await expectTitles(window, ["Ñandú", "Nube", "Karin", "Ajin"]);
  await expect(ordenar(window)).toHaveAccessibleName("Ordenar: Mejor calificados");
  await filtrar(window).click();
  await checkbox(window, "Serie").click();
  await expectTitles(window, ["Nube", "Karin", "Ajin"]);

  // Los filtros no se recuerdan.
  window = await opened.reopen();
  await verVistos(window);
  await expectTitles(window, ["Ñandú", "Nube", "Karin", "Ajin"]);
  await expect(ordenar(window)).toHaveAccessibleName("Ordenar: Mejor calificados");
  await expect(filtrar(window)).toHaveAccessibleName("Filtrar");
});

test("se filtra por Calificación y por Tipo a la vez, y si no queda ninguno se quitan de una vez", async ({
  opened,
}) => {
  const window = await abrirVariados(opened);
  const dot = filtrar(window).locator("span");
  await expect(dot).toHaveCount(0);

  // Con el teclado: empieza en la primera opción, y el menú sigue abierto para marcar más.
  await filtrar(window).press("Enter");
  await expect(checkbox(window, "5 estrellas")).toBeFocused();
  await window.keyboard.press("ArrowDown");
  await window.keyboard.press("Enter");
  await expect(checkbox(window, "4 y 4,5")).toBeChecked();
  await expectTitles(window, ["Nube", "Karin"]);
  await checkbox(window, "Menos de 3").click();
  await expectTitles(window, ["Nube", "Ajin", "Karin"]);
  await checkbox(window, "Película").click();
  await expect(filtrar(window)).toHaveAccessibleName("Filtrar: 3 activos");
  await expect(dot).toBeVisible();
  await expect(lista(window)).toContainText("Ninguno de tus vistos es así");
  await expect(lista(window)).not.toContainText("Todavía no has marcado ninguno");
  await window.keyboard.press("Escape");
  await expect(filtrar(window)).toBeFocused();

  // Siguen puestos al volver de una búsqueda.
  await search(window, "one piece");
  await button(window, "Volver a Estoy viendo").click();
  await verVistos(window);
  await expect(filtrar(window)).toHaveAccessibleName("Filtrar: 3 activos");

  // El foco no se pierde con el botón.
  await lista(window).getByRole("button", { name: "Quitar filtros" }).press("Enter");
  await expectTitles(window, alMarcar);
  await expect(filtrar(window)).toHaveAccessibleName("Filtrar");
  await expect(encabezado(window)).toBeFocused();
});

test("sin ningún Visto no hay controles, y con alguno sus menús caben en cualquier ventana", async ({
  opened,
}) => {
  await verVistos(opened.window);
  await expect(lista(opened.window)).toContainText("Todavía no has marcado ninguno");
  await expect(ordenar(opened.window)).toHaveCount(0);
  await expect(filtrar(opened.window)).toHaveCount(0);

  const window = await abrirVariados(opened);
  const menu = (name: string) => window.getByRole("menu", { name });
  await expectMenuFits(window, menu("Ordenar"), () => ordenar(window).click());
  await filtrar(window).click();
  await checkbox(window, "Serie").click();
  await window.keyboard.press("Escape");
  await expectMenuFits(window, menu("Filtrar"), () => filtrar(window).click());
});
