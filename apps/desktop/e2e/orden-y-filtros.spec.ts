import { expect, type Page } from "@playwright/test";
import type { FichaUpload, SitioId } from "@rice-anime/shared";
import { newFolder, type Opened, pickFolder, test } from "./anime-fixtures.ts";
import { episodioPage } from "./fake-jkanime.ts";
import { fakeServidor } from "./fake-servidor.ts";
import { answerImages, focusLater, home } from "./fixtures.ts";
import { button, expectMenuFits, search } from "./pantalla.ts";

/* El orden y los filtros de "Estoy viendo". */

test.use({ failingAtOpen: "POST /revision/lock", searchedAtOpen: false });

const hour = 60 * 60_000;

interface Seguido extends Partial<Pick<FichaUpload, "tipo" | "estado">> {
  sitio?: SitioId;
  title: string;
  /** Hace cuántas horas salió su último Episodio, el 12. */
  hoursAgo: number;
  start?: number;
}
const seguidos: Seguido[] = [
  { title: "Karin", hoursAgo: 30, tipo: "series", estado: "finished" },
  { title: "Ñandú", hoursAgo: 10, tipo: "movie", estado: "finished" },
  { title: "Ajin", hoursAgo: 20, tipo: "series", estado: "airing" },
  { title: "Nube", hoursAgo: 40, estado: "airing" },
];
const recientes = ["Ñandú", "Ajin", "Karin", "Nube"];

const slugOf = (title: string) => title.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-");

/** Otro Dispositivo leyó ese Episodio de un Anime que se sigue. */
const publish = ({ otherDispositivo }: Opened, seguido: Seguido, number: number) => {
  const { sitio = "animeav1", title, hoursAgo, tipo = null, estado = null } = seguido;
  return otherDispositivo("PUT", `/fichas/${sitio}/${slugOf(title)}`, {
    ...{ title, imageUrl: null, description: null, tipo, estado },
    episodios: [{ number, publishedAt: new Date(Date.now() - hoursAgo * hour).toISOString() }],
    listed: { count: number, last: number },
  });
};

/** Los siguió otro Dispositivo, y la app se vuelve a abrir. */
async function openWith(opened: Opened, animes = seguidos) {
  for (const one of animes) {
    await publish(opened, one, 12);
    const { sitio = "animeav1", title, start = 13 } = one;
    await opened.otherDispositivo("PUT", `/seguimientos/${sitio}/${slugOf(title)}`, {
      startEpisodio: start,
    });
  }
  const app = await opened.reopenApp();
  const window = await app.firstWindow();
  await answerImages(window);
  await expect(cards(window)).toHaveCount(animes.length);
  return { app, window };
}

const cards = (window: Page) => home(window).getByRole("listitem").getByRole("button");
const titles = (window: Page) => home(window).getByRole("listitem").locator("[title]");
const cardOf = (window: Page, title: string) =>
  cards(window).filter({ has: window.getByTitle(title, { exact: true }) });

const ordenar = (window: Page) => window.getByRole("button", { name: /^Ordenar: / });
const filtrar = (window: Page) => window.getByRole("button", { name: /^Filtrar(: |$)/ });
const radio = (window: Page, name: string) =>
  window.getByRole("menuitemradio", { name, exact: true });
const checkbox = (window: Page, name: string) =>
  window.getByRole("menuitemcheckbox", { name, exact: true });
const quitar = (window: Page) => window.getByRole("menuitem", { name: "Quitar filtros" });

test("empieza por lo más reciente, y el orden que se elige se conserva al reabrir la app", async ({
  opened,
}) => {
  let { window } = await openWith(opened);
  await expect(titles(window)).toHaveText(recientes);
  await expect(ordenar(window)).toHaveAccessibleName("Ordenar: Más reciente");

  await ordenar(window).click();
  await expect(radio(window, "Más reciente")).toBeChecked();
  await radio(window, "A-Z").click();
  await expect(titles(window)).toHaveText(["Ajin", "Karin", "Nube", "Ñandú"]);
  await expect(ordenar(window)).toHaveAccessibleName("Ordenar: A-Z");
  await expect(ordenar(window)).toBeFocused();

  // Con el teclado.
  await window.keyboard.press("ArrowDown");
  await expect(radio(window, "A-Z")).toBeFocused();
  await window.keyboard.press("ArrowDown");
  await window.keyboard.press("Enter");
  await expect(titles(window)).toHaveText(["Ñandú", "Nube", "Karin", "Ajin"]);
  await filtrar(window).click();
  await checkbox(window, "Serie").click();
  await expect(titles(window)).toHaveText(["Karin", "Ajin"]);

  // Los filtros no se recuerdan.
  window = await opened.reopen();
  await expect(titles(window)).toHaveText(["Ñandú", "Nube", "Karin", "Ajin"]);
  await expect(ordenar(window)).toHaveAccessibleName("Ordenar: Z-A");
  await expect(filtrar(window)).toHaveAccessibleName("Filtrar");
});

test("filtra por Tipo y por Estado, con varios a la vez, y dice cuántos hay puestos", async ({
  opened,
}) => {
  const { window } = await openWith(opened);
  const dot = filtrar(window).locator("span");
  await expect(dot).toHaveCount(0);

  await filtrar(window).click();
  await expect(quitar(window)).toHaveCount(0);
  await expect(window.getByRole("menu", { name: "Filtrar" }).getByRole("group")).toHaveCount(2);
  await checkbox(window, "Finalizado").click();
  await expect(titles(window)).toHaveText(["Ñandú", "Karin"]);
  // El menú sigue abierto, para marcar más. El nombre del botón cambia con él.
  await checkbox(window, "Serie").click();
  await expect(checkbox(window, "Serie")).toBeChecked();
  await expect(titles(window)).toHaveText(["Karin"]);
  await expect(filtrar(window)).toHaveAccessibleName("Filtrar: 2 activos");
  await expect(dot).toBeVisible();
  // Nube no tiene Tipo conocido: En emisión sí lo deja ver, y con un Tipo, no.
  await checkbox(window, "En emisión").click();
  await expect(titles(window)).toHaveText(["Ajin", "Karin"]);
  await checkbox(window, "Película").click();
  await expect(titles(window)).toHaveText(["Ñandú", "Ajin", "Karin"]);
  await window.keyboard.press("Escape");
  await expect(filtrar(window)).toBeFocused();

  // Siguen puestos al volver de una búsqueda.
  await search(window, "one piece");
  await button(window, "Volver a Estoy viendo").click();
  await expect(titles(window)).toHaveText(["Ñandú", "Ajin", "Karin"]);
  await expect(filtrar(window)).toHaveAccessibleName("Filtrar: 4 activos");

  await filtrar(window).click();
  await quitar(window).click();
  await expect(titles(window)).toHaveText(recientes);
  await expect(filtrar(window)).toHaveAccessibleName("Filtrar");
  await expect(filtrar(window)).toBeFocused();
  await expect(dot).toHaveCount(0);
});

test("si ninguno pasa el filtro lo dice, y ofrece quitarlos", async ({ opened }) => {
  const { window } = await openWith(opened);
  await filtrar(window).click();
  await checkbox(window, "OVA").click();
  await expect(filtrar(window)).toHaveAccessibleName("Filtrar: 1 activo");
  await window.keyboard.press("Escape");
  await expect(home(window)).toContainText("Ninguno de los que sigues es así");
  await expect(home(window)).not.toContainText("Todavía no sigues ningún Anime");

  // Con el teclado: el foco no se pierde con el botón.
  await home(window).getByRole("button", { name: "Quitar filtros" }).focus();
  await window.keyboard.press("Enter");
  await expect(titles(window)).toHaveText(recientes);
  await expect(filtrar(window)).toHaveAccessibleName("Filtrar");
  await expect(window.getByRole("main")).toBeFocused();
});

test("sin ningún Seguimiento no hay nada que ordenar ni que filtrar", async ({
  opened: { window },
}) => {
  await expect(home(window)).toContainText("Todavía no sigues ningún Anime");
  await expect(ordenar(window)).toHaveCount(0);
  await expect(filtrar(window)).toHaveCount(0);
});

/** Bastantes para que la lista no quepa: "Anime 01" es el más reciente. */
const muchos = Array.from({ length: 12 }, (_, index) => ({
  title: `Anime ${String(index + 1).padStart(2, "0")}`,
  hoursAgo: 10 + index,
}));
const topOf = async (window: Page, title: string) =>
  (await cardOf(window, title).boundingBox())?.y ?? Number.NaN;
const mirar = async (window: Page, title: string) => {
  await cardOf(window, title).evaluate((one) => {
    scrollTo(0, one.getBoundingClientRect().top + scrollY - 20);
  });
  // El navegador elige de dónde se sujeta al pintar.
  await window.waitForTimeout(100);
};

/** Con cuál arriba de la ventana, cuál sube al primer puesto, cuál tiene el foco y cuál se queda donde se veía. */
const subidas = [
  { from: "más abajo", mirando: "Anime 06", sube: "Anime 12", foco: "Anime 06", queda: "Anime 06" },
  {
    from: "más arriba",
    mirando: "Anime 06",
    sube: "Anime 03",
    foco: "Anime 03",
    queda: "Anime 06",
  },
  {
    from: "los que se ven",
    mirando: "Anime 06",
    sube: "Anime 06",
    foco: "Anime 06",
    queda: "Anime 07",
  },
];
for (const { from, mirando, sube, foco, queda } of subidas) {
  test(`cuando sale un Episodio de uno de ${from}, sube solo, sin mover el foco ni el scroll`, async ({
    opened,
  }) => {
    const { app, window } = await openWith(opened, muchos);
    await mirar(window, mirando);
    await cardOf(window, foco).evaluate((one) => one.focus({ preventScroll: true }));
    const before = await topOf(window, queda);
    await publish(opened, { title: sube, hoursAgo: 1 }, 13);
    await focusLater(app);
    await expect(titles(window).first()).toHaveText(sube);
    await expect(cardOf(window, foco)).toBeFocused();
    // El navegador puede corregirlo después de pintar.
    await window.waitForTimeout(200);
    expect(await topOf(window, queda)).toBeCloseTo(before, 0);
  });
}

test("desde el principio de la lista, el que sube queda a la vista", async ({ opened }) => {
  const { app, window } = await openWith(opened, muchos);
  const before = await topOf(window, "Anime 01");
  await publish(opened, { title: "Anime 12", hoursAgo: 1 }, 13);
  await focusLater(app);
  await expect(titles(window).first()).toHaveText("Anime 12");
  expect(await topOf(window, "Anime 12")).toBeCloseTo(before, 0);
});

test("cuando termina una Descarga en esta PC, su Anime sube al primer puesto", async ({
  opened,
  startApi,
}) => {
  const servidor = fakeServidor();
  opened.site.episodio = episodioPage({
    Mp4upload: `${await startApi(servidor.listener)}/directo`,
  });
  const onePiece = { sitio: "jkanime", title: "One Piece", hoursAgo: 50, start: 12 } as const;
  const { app, window } = await openWith(opened, [...seguidos, onePiece]);
  await expect(titles(window)).toHaveText([...recientes, "One Piece"]);
  await pickFolder(app, newFolder("Anime"));

  await cardOf(window, "One Piece").click();
  const panel = window.getByRole("dialog", { name: "One Piece" });
  await panel.getByRole("button", { name: "Descargar los que faltan aquí" }).click();
  await expect(titles(window).first()).toHaveText("One Piece");
});

test("los desplegables caben enteros en cualquier ventana", async ({ opened }) => {
  const { window } = await openWith(opened);
  const menu = (name: string) => window.getByRole("menu", { name });
  await expectMenuFits(window, menu("Ordenar"), () => ordenar(window).click());
  await filtrar(window).click();
  await checkbox(window, "Serie").click();
  await window.keyboard.press("Escape");
  await expectMenuFits(window, menu("Filtrar"), () => filtrar(window).click());
});
