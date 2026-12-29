import { DatabaseSync } from "node:sqlite";
import { expect, type Locator, type Page } from "@playwright/test";
import { type Opened, panel, readElsewhere, test } from "./anime-fixtures.ts";
import { textosQueNoSeLeen } from "./contraste.ts";
import {
  conRelacionados,
  type EnRelacionados,
  encontrados,
  onePiece,
  paginaDe,
} from "./fake-animeav1.ts";
import { focusLater, setTheme } from "./fixtures.ts";
import { boxOf, button, results, search } from "./pantalla.ts";
import { abrirConNuevos, cards, nombres, titulos } from "./seccion-animes-nuevos.ts";

/* Los Vistos se reconocen en la búsqueda, en Relacionados y en Animes nuevos. */

test.use({ failingAtOpen: "POST /revision/lock", searchedAtOpen: false });

const upTo = (last: number) => Array.from({ length: last }, (_, index) => ({ number: index + 1 }));
const finalizado = { episodios: upTo(12), estado: "finished", tipo: "series" } as const;
const pedidas = ({ api }: Opened) => api.requests.filter((one) => one === "GET /vistos").length;

/** Otro Dispositivo leyó un Anime que ya terminó, y lo marcó. */
async function marcarEnOtro(opened: Opened, slug: string, title: string, calificacion: number) {
  await readElsewhere(opened, { ...finalizado, sitio: "animeav1", slug, title });
  await opened.otherDispositivo("PUT", `/vistos/animeav1/${slug}`, { calificacion });
}

/** Lo marca desde el Detalle que está abierto, y lo cierra. */
async function marcar(window: Page, detalle: Locator, tecla: string) {
  await detalle.getByRole("button", { name: "¿Visto?" }).click();
  await window.getByRole("slider", { name: "Tu calificación" }).press(tecla);
  await window.keyboard.press("Enter");
  await expect(detalle.getByRole("img", { name: /de 5 estrellas$/ })).toBeVisible();
  await detalle.getByRole("button", { name: "Cerrar" }).click();
}

/** El texto y los dibujos de la card quedan dentro de ella. */
const cabe = (card: Locator) =>
  card.evaluate((one) => {
    const { right, bottom } = one.getBoundingClientRect();
    return [...one.querySelectorAll("[id], small, svg")].every((part) => {
      const box = part.getBoundingClientRect();
      return box.right <= right && box.bottom <= bottom;
    });
  });

async function expectSeLee(window: Page) {
  for (const theme of ["light", "dark"] as const) {
    await setTheme(window, theme);
    expect(await textosQueNoSeLeen(window)).toEqual([]);
  }
}

test("en la búsqueda aparece al marcarlo, también en su Ficha de jkanime, y se va al quitarlo", async ({
  opened,
}) => {
  const { animeav1, app, window, otherDispositivo } = opened;
  for (const sitio of ["animeav1", "jkanime"] as const) {
    await readElsewhere(opened, { ...finalizado, sitio, slug: "one-piece", title: "One Piece" });
  }
  await otherDispositivo("PUT", "/emparejamientos/jkanime/one-piece/animeav1", {
    ...{ found: "one", slug: "one-piece" },
  });
  animeav1.anime = onePiece(12, { isFinished: true });
  const description = "Un farero cuida la última luz de la costa. ".repeat(9).trim();
  animeav1.result = encontrados([
    { id: 197, slug: "one-piece", title: "One Piece", tipo: "TV Anime", description },
    { id: 198, slug: "faro", title: "Faro de Sal", tipo: "TV Anime", description },
  ]);
  await search(window, "one piece");
  const card = results(window).first().getByRole("button");
  await expect(card).toHaveAccessibleName("One Piece");
  const [before, asked] = [await boxOf(card), pedidas(opened)];

  await card.click();
  await marcar(window, panel(window), "4");
  await expect(card).toHaveAccessibleName("One Piece Visto 4 de 5 estrellas");
  await expect(results(window).nth(1).getByRole("button")).toHaveAccessibleName("Faro de Sal");
  // No tapa nada, ni agranda la card, ni se puede pulsar aparte.
  expect(await boxOf(card)).toEqual(before);
  for (const width of [1100, 520, 360]) {
    await window.setViewportSize({ width, height: 720 });
    expect(await cabe(card)).toBe(true);
    await expect(card.getByText(/^Un farero cuida/)).toBeVisible();
  }
  await window.setViewportSize({ width: 1100, height: 720 });
  await expect(results(window).first().getByRole("button")).toHaveCount(1);
  await expect(window.getByRole("slider")).toHaveCount(0);
  await expectSeLee(window);

  await button(window, "Buscar en jkanime").click();
  await expect(results(window)).toHaveCount(22);
  await expect(card).toHaveAccessibleName("One Piece Visto 4 de 5 estrellas");
  // Se comparó aquí con los que ya se conocían.
  expect(pedidas(opened)).toBe(asked);

  // Se quitó en otra parte, y llega con la Sincronización.
  const db = new DatabaseSync(test.info().outputPath("api.db"), { timeout: 5000 });
  db.exec("delete from visto");
  db.close();
  await focusLater(app);
  await expect(card).toHaveAccessibleName("One Piece");
});

test("en Relacionados lo dice cada uno, y no el que está abierto", async ({ opened }) => {
  const { animeav1, app, window } = opened;
  const primera = { id: 9101, slug: "faro", title: "Faro de Sal", startDate: "2019-04-05" };
  const segunda = { id: 9102, slug: "faro-2", title: "Faro de Sal 2", startDate: "2023-01-10" };
  const tercera = { id: 9103, slug: "faro-3", title: "Faro de Sal 3", startDate: "2025-10-03" };
  const pagina = (obra: typeof primera, relacionados: EnRelacionados[]) =>
    conRelacionados(paginaDe({ ...obra, daysAgo: 0 }, 12), obra.startDate, relacionados);
  animeav1.otherAnimes = {
    faro: pagina(primera, [{ ...segunda, relation: 2 }]),
    "faro-2": pagina(segunda, [
      { ...primera, relation: 1 },
      { ...tercera, relation: 2 },
    ]),
    "faro-3": pagina(tercera, []),
  };
  animeav1.result = encontrados(
    [primera, segunda, tercera].map((obra) => ({ ...obra, tipo: "TV Anime" })),
  );
  await marcarEnOtro(opened, primera.slug, primera.title, 3.5);
  await marcarEnOtro(opened, segunda.slug, segunda.title, 5);
  await focusLater(app);
  await search(window, "faro de sal");
  await results(window).nth(1).getByRole("button").click();

  const linea = window.getByRole("region", { name: "Relacionados" });
  const enLinea = linea.getByRole("listitem");
  const card = linea.getByRole("button", { name: primera.title, exact: true });
  await expect(card).toHaveAccessibleDescription("Precuela 2019 Serie Visto 3,5 de 5 estrellas");
  await expect(linea.getByRole("button", { name: tercera.title })).toHaveAccessibleDescription(
    "Secuela 2025 Serie",
  );
  await expect(enLinea.nth(1)).toContainText("Este Anime");
  await expect(enLinea.nth(1)).not.toContainText("Visto");
  expect(await cabe(card)).toBe(true);
  await expectSeLee(window);

  await card.click();
  await expect(window.getByRole("dialog", { name: primera.title, exact: true })).toBeVisible();
});

test("en Animes nuevos sigue saliendo, con su marca, y no agranda la card", async ({ opened }) => {
  const gravedad = { id: 9001, slug: "cero-gravedad", title: "Cero Gravedad", daysAgo: 1 };
  const sastre = {
    ...{ id: 9002, slug: "sastre", daysAgo: 3 },
    title: "El Sastre de Nubes que Cosía Tormentas para los Niños del Valle",
  };
  await marcarEnOtro(opened, sastre.slug, sastre.title, 4.5);
  const { window } = await abrirConNuevos(opened, [gravedad, sastre]);
  const { html } = paginaDe(gravedad, 12);
  opened.animeav1.otherAnimes[gravedad.slug] = {
    ...{ status: 200, html: html.replace("status:2,", "status:0,") },
  };
  await expect(nombres(window)).toHaveText([gravedad.title, sastre.title]);
  const [suya, otra] = [titulos(window).first(), titulos(window).nth(1)];
  await expect(otra).toHaveAccessibleDescription(
    /^Finalizado Serie Visto 4,5 de 5 estrellas 12 Episodios Salió /,
  );
  await expect(suya).not.toHaveAccessibleDescription(/Visto/);

  await suya.click();
  await marcar(window, window.getByRole("dialog", { name: gravedad.title }), "5");
  await expect(suya).toHaveAccessibleDescription(/Visto 5 de 5 estrellas/);
  await expect(nombres(window)).toHaveText([gravedad.title, sastre.title]);
  for (const card of [suya, otra]) {
    expect(await cabe(card)).toBe(true);
    expect((await boxOf(card)).height).toBe(184);
  }
  await expect(cards(window).first().getByRole("button")).toHaveCount(2);
  await expectSeLee(window);
});
