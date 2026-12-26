import { expect, type Page } from "@playwright/test";
import { fixture as jkanimeFixture } from "../src/main/sitios/jkanime/testing.ts";
import { type Opened, test } from "./anime-fixtures.ts";
import { type CaptureOptions, capture, prepareWindow } from "./capturas.ts";
import { conRelacionados, type EnRelacionados, encontrados, paginaDe } from "./fake-animeav1.ts";
import { button, search } from "./pantalla.ts";

/* Los Animes relacionados del Detalle, con nombres inventados. */

test.use({ failingAtOpen: "POST /revision/lock", searchedAtOpen: false });

interface Obra extends EnRelacionados {
  tipo: string;
}

const abierto = {
  id: 9200,
  slug: "faro-2",
  title: "Faro de Sal: Segunda Temporada",
  tipo: "TV Anime",
};
const obra = (id: number, title: string, year: number, relation: number, tipo: string): Obra => ({
  ...{ id, slug: `obra-${id}`, title, startDate: `${year}-04-05`, relation, tipo },
});
const precuela = obra(9201, "Faro de Sal", 2019, 1, "TV Anime");
const pelicula = obra(9202, "Faro de Sal: La Marea que Nunca Volvió", 2021, 5, "Película");
const secuela = obra(9203, "Faro de Sal: Tercera Temporada", 2025, 2, "TV Anime");
const especial = obra(9204, "Los Cangrejos del Faro", 2024, 9, "Especial");
const muchos = Array.from({ length: 30 }, (_, index) =>
  obra(
    9300 + index,
    `Faro de Sal: Travesía ${index + 1}${index % 4 === 0 ? ", el Regreso del Capitán y su Tripulación" : ""}`,
    1999 + index - (index > 20 ? 4 : 0),
    index % 5 === 0 ? 6 : 10,
    ["Película", "Especial", "OVA"][index % 3] ?? "",
  ),
);

const region = (window: Page) => window.getByRole("region", { name: "Relacionados" });

/** El Detalle de la segunda temporada, con esos relacionados. */
async function abrir({ animeav1, window }: Opened, relacionados: Obra[]) {
  animeav1.otherAnimes[abierto.slug] = conRelacionados(
    paginaDe({ ...abierto, daysAgo: 0 }, 12),
    "2023-01-10",
    relacionados,
  );
  animeav1.result = encontrados([abierto, ...relacionados.slice(0, 19)]);
  await prepareWindow(window);
  await search(window, "faro de sal");
  await button(window, abierto.title).click();
  await expect(window.getByRole("dialog")).toContainText("12 Episodios");
  await expect(window.getByRole("dialog").getByText("Elegir", { exact: true })).toBeVisible();
}

/** La sección queda al final del panel, que se desplaza hasta ella. */
const alFinal = (window: Page): CaptureOptions => ({
  estrecha: true,
  before: () => region(window).evaluate((section) => section.scrollIntoView({ block: "end" })),
});

test("precuela, película, este Anime y secuela", async ({ opened }) => {
  await abrir(opened, [precuela, pelicula, especial, secuela]);
  await expect(region(opened.window)).toContainText("Película");
  await capture(opened, "29-relacionados", alFinal(opened.window));
});

test("con uno solo", async ({ opened }) => {
  await abrir(opened, [precuela]);
  await expect(region(opened.window).getByText("Serie")).toHaveCount(2);
  await capture(opened, "30-relacionados-uno", alFinal(opened.window));
});

test("con decenas", async ({ opened }) => {
  await abrir(opened, muchos);
  await expect(region(opened.window)).toContainText("OVA");
  await capture(opened, "31-relacionados-decenas", alFinal(opened.window));
});

test("sin ninguno", async ({ opened }) => {
  await abrir(opened, []);
  const body = opened.window.getByRole("heading", { name: "Fichas" });
  await capture(opened, "33-relacionados-ninguno", {
    estrecha: true,
    before: () => body.evaluate((title) => title.scrollIntoView({ block: "start" })),
  });
});

test.describe("en jkanime", () => {
  test.use({ searchedAtOpen: true });

  test("sin fechas ni carátulas", async ({ opened }) => {
    const { site, window } = opened;
    const nombres = [
      ["Precuela", "Faro de Sal (Serie)"],
      ["Secuela", "Faro de Sal: Tercera Temporada (Serie)"],
      ["Adicional", "Faro de Sal: La Marea que Nunca Volvió (Pelicula)"],
      ["Personaje incluido", "Los Cangrejos del Faro (OVA)"],
    ];
    const lista = nombres.map(
      ([relacion, nombre], index) =>
        `<h5 id="aditional">${relacion}</h5><a href="/obra-${index}/">${nombre}</a><br>`,
    );
    site.anime = {
      status: 200,
      html: jkanimeFixture("anime-corto.html")
        .replace("/episodes/4956/", "/episodes/201/")
        .replaceAll("Kikansha no Mahou wa Tokubetsu desu 2nd Season", abierto.title)
        .replace(/<h5 id="aditional".*?<\/a>/s, () => lista.join("")),
    };
    await prepareWindow(window);
    await button(window, "One Piece").click();
    await expect(region(window).getByRole("listitem")).toHaveCount(5);
    await capture(opened, "32-relacionados-jkanime", alFinal(window));
  });
});
