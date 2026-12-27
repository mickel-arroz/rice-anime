import { expect, type Locator, type Page } from "@playwright/test";
import type { FichaUpload, SitioId } from "@rice-anime/shared";
import { type Opened, test } from "./anime-fixtures.ts";
import { coverUrl } from "./fake-animeav1.ts";
import { answerImages, home, setTheme } from "./fixtures.ts";

/* La card de cada Anime en "Estoy viendo": su portada, y el color de sus etiquetas. */

const revision = "POST /revision/lock";
test.use({ failingAtOpen: revision, searchedAtOpen: false });

const largo = "Reencarné como el Farero Más Débil del Reino, y Ahora la Princesa Dragón ".repeat(3);
/** Su carátula no carga. */
const sinCargar = coverUrl(3);

interface Seguido extends Partial<Pick<FichaUpload, "imageUrl" | "tipo" | "estado">> {
  sitio?: SitioId;
  title: string;
}
const seguidos: Seguido[] = [
  { title: "Faro de Sal", imageUrl: coverUrl(1), tipo: "series", estado: "airing" },
  { title: "Sin imagen", tipo: "ova", estado: "finished" },
  { title: "No carga", imageUrl: sinCargar },
  // Con todas las etiquetas que puede llevar.
  { sitio: "jkanime", title: largo.trim(), tipo: "movie", estado: "airing" },
];

/** Los siguió otro Dispositivo. */
async function seguir({ otherDispositivo }: Opened) {
  for (const [index, { sitio = "animeav1", title, ...said }] of seguidos.entries()) {
    const ficha = `${sitio}/anime-${index}`;
    await otherDispositivo("PUT", `/fichas/${ficha}`, {
      ...{ title, imageUrl: null, description: null, tipo: null, estado: null, ...said },
      episodios: Array.from({ length: 20 }, (_, index) => ({ number: 1161 + index })),
      listed: { count: 1180, last: 1180 },
    });
    await otherDispositivo("PUT", `/seguimientos/${ficha}`, { startEpisodio: 1175 });
    if (sitio === "animeav1") continue;
    await otherDispositivo("PUT", `/emparejamientos/${ficha}/animeav1`, { found: "none" });
  }
}

const cards = (window: Page) => home(window).getByRole("listitem").getByRole("button");
const cardOf = (window: Page, title: string) =>
  cards(window).filter({ has: window.getByTitle(title.trim(), { exact: true }) });

const boxOf = async (one: Locator) => {
  const box = await one.boundingBox();
  if (!box) throw new Error("No está a la vista");
  return box;
};
/** La portada, o su hueco: es lo primero de la card. */
const portadaOf = (card: Locator) => boxOf(card.locator("[aria-hidden]").first());

test("la portada es 2:3 y va del título al final de las casillas, aunque no haya imagen o no quepa el título", async ({
  opened,
}) => {
  await seguir(opened);
  const window = await opened.reopen();
  await window.route(sinCargar, (route) => route.abort());
  await window.reload();
  await expect(cards(window)).toHaveCount(seguidos.length);
  // La que no carga ya se quitó, y la otra está.
  await expect(cards(window).locator("img")).toHaveCount(1);

  for (const width of [1100, 700]) {
    await window.setViewportSize({ width, height: 900 });
    for (const { title } of seguidos) {
      const card = cardOf(window, title);
      const portada = await portadaOf(card);
      expect([portada.width, portada.height].map(Math.round)).toEqual([100, 150]);

      const box = await boxOf(card);
      const name = await boxOf(card.getByTitle(title.trim(), { exact: true }));
      const casillas = await boxOf(card.locator("[aria-hidden]:has([aria-hidden])"));
      expect(name.y).toBeCloseTo(portada.y, 0);
      expect(casillas.y + casillas.height).toBeCloseTo(portada.y + portada.height, 0);
      // Enmarcada: con el mismo margen por arriba, por abajo y por la izquierda.
      const margin = portada.x - box.x;
      expect(margin).toBeGreaterThan(10);
      expect(portada.y - box.y).toBeCloseTo(margin, 0);
      expect(box.y + box.height - portada.y - portada.height).toBeCloseTo(margin, 0);
      // Nada se sale.
      for (const { x, width } of [name, casillas]) {
        expect(x + width).toBeLessThanOrEqual(box.x + box.width);
      }
    }
    expect(await window.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  }
});

test("con la ventana estrecha, los números caben en su casilla y las que sobran son las más antiguas", async ({
  opened,
}) => {
  await seguir(opened);
  const window = await opened.reopen();
  await expect(cards(window)).toHaveCount(seguidos.length);
  const row = cardOf(window, "Faro de Sal").locator("[aria-hidden]:has([aria-hidden])");
  /** Los que se ven, de izquierda a derecha, y los que pisan el borde de su casilla, la bandera o a otra. */
  const look = () =>
    row.evaluate((row) => {
      const { top, bottom, left, right } = row.getBoundingClientRect();
      const boxOf = (one: Element | null | undefined) => one?.getBoundingClientRect();
      const seen = [...row.children]
        .map((cell) => {
          const number = [...cell.querySelectorAll("[aria-hidden]")].find((one) => one.textContent);
          const flag = [...cell.querySelectorAll("svg")][1]?.parentElement;
          return {
            text: number?.textContent,
            cell: boxOf(cell),
            number: boxOf(number),
            flag: boxOf(flag),
          };
        })
        .filter(({ cell }) => cell && cell.top >= top - 1 && cell.bottom <= bottom + 1)
        .sort((a, b) => (a.cell?.left ?? 0) - (b.cell?.left ?? 0));
      const bad = seen.filter(({ cell, number, flag }, index) => {
        if (!cell || !number) return true;
        const previous = seen[index - 1]?.cell?.right ?? left;
        const from = Math.max(cell.left, flag?.right ?? 0);
        const isInside = number.left >= from && number.right <= cell.right;
        return !isInside || cell.left < previous - 1 || cell.right > right + 1;
      });
      return { seen: seen.map(({ text }) => text), bad: bad.map(({ text }) => text) };
    });

  await window.setViewportSize({ width: 1100, height: 900 });
  const all = (await look()).seen;
  expect(await look()).toMatchObject({ bad: [] });
  expect(all.length).toBeGreaterThan(8);
  expect(all.at(-1)).toBe("1181");
  await window.setViewportSize({ width: 480, height: 900 });
  const { seen, bad } = await look();
  expect(bad).toEqual([]);
  expect(seen.length).toBeGreaterThan(3);
  expect(seen).toEqual(all.slice(-seen.length));
});

test("mientras carga, el hueco de cada card tiene su misma forma", async ({ opened }) => {
  await seguir(opened);
  const { api, reopenApp } = opened;
  let answer = () => {};
  api.held = new Promise((resolve) => {
    answer = resolve;
  });
  // Sin Revisión: al terminar recargaría la lista, y "Reintentar" se quitaría solo.
  api.failing = [revision, "GET /seguimientos"];
  const window = await (await reopenApp()).firstWindow();
  await answerImages(window);
  const hueco = window
    .getByText("Cargando los Animes que sigues")
    .locator("xpath=following-sibling::*[1]/*[1]");
  const [before, portada] = [await boxOf(hueco), await portadaOf(hueco)];

  api.failing = revision;
  answer();
  await window.getByRole("button", { name: "Reintentar" }).click();
  await expect(cards(window)).toHaveCount(seguidos.length);
  const card = cards(window).first();
  const { width, height } = await boxOf(card);
  expect(before).toMatchObject({ width, height });
  expect([portada.width, portada.height].map(Math.round)).toEqual([100, 150]);
});

test("En emisión sale en verde, Finalizado en rojo y Solo en jkanime en azul, sin relleno", async ({
  opened,
}) => {
  await seguir(opened);
  const window = await opened.reopen();
  await expect(cards(window)).toHaveCount(seguidos.length);
  // Los de `docs/design/f8/README.md`.
  const colors = {
    light: {
      "En emisión": "rgb(15, 122, 69)",
      Finalizado: "rgb(196, 30, 54)",
      "Solo en jkanime": "rgb(36, 56, 214)",
    },
    dark: {
      "En emisión": "rgb(69, 207, 143)",
      Finalizado: "rgb(255, 111, 127)",
      "Solo en jkanime": "rgb(154, 168, 255)",
    },
  };
  for (const theme of ["light", "dark"] as const) {
    await setTheme(window, theme);
    for (const [text, color] of Object.entries(colors[theme])) {
      const tag = home(window).getByText(text, { exact: true }).first();
      await expect(tag).toHaveCSS("color", color);
      await expect(tag).toHaveCSS("border-color", color);
      await expect(tag).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    }
  }
});
