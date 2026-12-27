import { expect, type Page } from "@playwright/test";
import { minuteMs } from "@rice-anime/shared";
import { backdateRevision, card, type Opened, panel, tablero, test } from "./anime-fixtures.ts";
import { type Alta, busqueda, onePiece } from "./fake-animeav1.ts";
import { home } from "./fixtures.ts";
import { button, search } from "./pantalla.ts";
import { agregar, cards, noMeInteresa, revisar, seccion } from "./seccion-animes-nuevos.ts";

/* Si un Anime sigue en emisión o ya terminó, y qué es: una serie, una película, una OVA… */

// La primera Revisión espera a que AnimeAV1 tenga lo que dice cada test.
test.use({ failingAtOpen: "POST /revision/lock", searchedAtOpen: false });

const row = (window: Page) => home(window).getByRole("button", { name: /^One Piece/ });
/** Las casillas de su card, que son un dibujo. */
const casillas = (window: Page) =>
  row(window).locator("[aria-hidden] [aria-hidden]").allInnerTexts();
const ultimas = (window: Page) =>
  casillas(window).then((texts) =>
    texts
      .map((text) => Number.parseInt(text, 10))
      // Los iconos no llevan texto.
      .filter((number) => !Number.isNaN(number))
      .sort((a, b) => a - b)
      .slice(-2),
  );

/** Abre One Piece desde la búsqueda y empieza a elegir desde dónde seguirlo. */
async function elegirInicio({ animeav1, window }: Pick<Opened, "animeav1" | "window">) {
  animeav1.result = busqueda(1);
  await search(window, "one piece");
  await card(window).click();
  await panel(window).getByRole("button", { name: "Estoy viendo", exact: true }).click();
}

/** Lo sigue con ese botón y vuelve a la lista. */
async function seguir(window: Page, name: string) {
  await panel(window).getByRole("button", { name, exact: true }).click();
  await expect(panel(window).getByRole("button", { name: "Dejar de ver" })).toBeVisible();
  await panel(window).getByRole("button", { name: "Cerrar" }).click();
  await button(window, "Volver a Estoy viendo").click();
}

test("la Revisión dice que terminó, y ya no se espera otro Episodio, hasta que su Sitio saca uno", async ({
  opened,
}) => {
  const { animeav1, window, reopen } = opened;
  animeav1.anime = onePiece(12);
  await elegirInicio(opened);
  await seguir(window, "Seguir desde el 12");
  await expect(row(window)).toHaveAccessibleName(
    /^One Piece En emisión Serie Desde el 12\. Último conocido: 12/,
  );
  expect(await ultimas(window)).toEqual([12, 13]);

  // Terminó sin sacar ninguno más.
  animeav1.anime = onePiece(12, { isFinished: true });
  const before = animeav1.requests.length;
  await revisar(opened);
  await expect(row(window)).toHaveAccessibleName(/^One Piece Finalizado Serie Desde el 12\./);
  expect(await ultimas(window)).toEqual([11, 12]);
  // Lo dice la misma página de la que salen los Episodios.
  const pages = animeav1.requests.slice(before).filter((url) => !url.startsWith("/_app/"));
  expect(pages).toEqual(["/", "/horario", "/media/one-piece"]);

  await row(window).click();
  await expect(tablero(window)).toContainText("12 Episodios");
  // En todo el panel no: uno de sus Relacionados salió en 2013.
  await expect(tablero(window)).not.toContainText("13");
  await panel(window).getByRole("button", { name: "Cerrar" }).click();

  // Se sigue revisando, y sigue siendo suyo.
  animeav1.anime = onePiece(13);
  backdateRevision(30 * minuteMs);
  const later = await reopen();
  await expect(row(later)).toHaveAccessibleName(/^One Piece Finalizado Serie Desde el 12\./);
  await button(later, "Revisar ahora").click();
  await expect(row(later)).toHaveAccessibleName(
    /^One Piece En emisión Serie Desde el 12\. Último conocido: 13/,
    { timeout: 30_000 },
  );
  expect(await ultimas(later)).toEqual([13, 14]);
});

/** El Episodio 13, y no el 2013 en que salió uno de los Relacionados. */
const episodio13 = /(?<!\d)13(?!\d)/;

test("solo nuevos de uno finalizado no nombra un Episodio que no existe, y si sale lo detecta", async ({
  opened,
}) => {
  const { animeav1, window } = opened;
  animeav1.anime = onePiece(12, { isFinished: true, category: 3 });
  await elegirInicio(opened);
  await expect(panel(window)).toContainText("Desde un Episodio: el 12");
  await expect(panel(window)).not.toContainText("los que salgan después");
  await panel(window).getByRole("radio", { name: "Solo los nuevos" }).click();
  await expect(panel(window)).toContainText(
    "Nada de lo publicado. Está finalizado y no se espera ninguno más.",
  );
  await expect(panel(window)).not.toContainText(episodio13);
  await seguir(window, "Seguir solo los nuevos");

  await expect(row(window)).toHaveAccessibleName(
    /^One Piece Finalizado OVA Solo nuevos\. Último conocido: 12/,
  );
  expect(await ultimas(window)).toEqual([11, 12]);
  await row(window).click();
  await expect(panel(window)).toContainText(
    "Sigues solo los nuevos: lo ya publicado no se descarga.",
  );
  await expect(panel(window)).not.toContainText(episodio13);
  await panel(window).getByRole("button", { name: "Cerrar" }).click();

  animeav1.anime = onePiece(13, { isFinished: true, category: 3 });
  await revisar(opened);
  await expect(row(window)).toHaveAccessibleName(
    /^One Piece Finalizado OVA Desde el 13\. Último conocido: 13/,
  );
  expect(await ultimas(window)).toEqual([12, 13]);
});

test("cada Anime nuevo dice qué es, también a un lector de pantalla, sin cambiar el alto de la fila", async ({
  opened,
}) => {
  const { window } = opened;
  const largo = "Una película con un nombre que no cabe en dos líneas de la card, ni de lejos";
  const animes: [Alta, string | null][] = [
    [{ id: 9001, slug: "serie", title: "Cero Gravedad", daysAgo: 1 }, "Serie"],
    [{ id: 9002, slug: "pelicula", title: largo, daysAgo: 2, category: 2 }, "Película"],
    [{ id: 9003, slug: "especial", title: "Órbita Baja", daysAgo: 3, category: 4 }, "Especial"],
    // Una categoría que la app no conoce.
    [{ id: 9004, slug: "otro", title: "La Lintérnaga", daysAgo: 4, category: 99 }, null],
  ];
  agregar(
    opened,
    animes.map(([anime]) => [anime, 1]),
  );
  await revisar(opened);
  await expect(cards(window)).toHaveCount(animes.length);

  for (const width of [1100, 700]) {
    await window.setViewportSize({ width, height: 720 });
    for (const [index, [{ title }, tipo]] of animes.entries()) {
      const own = cards(window).nth(index);
      const opener = own.getByRole("button", { name: title, exact: true });
      await expect(opener).toHaveAccessibleDescription(tipo ?? "");
      const [box, name] = [await own.boundingBox(), await own.getByTitle(title).boundingBox()];
      expect(box).toMatchObject({ width: 300, height: 100 });
      if (!tipo || !box || !name) continue;
      const tag = await own.getByText(tipo, { exact: true }).boundingBox();
      if (!tag) throw new Error("No está a la vista");
      expect(tag.y).toBeGreaterThanOrEqual(name.y + name.height);
      expect(tag.y + tag.height).toBeLessThan(box.y + box.height);
      // Al lado de lo que dice el botón, sin tocarlo.
      const end = await noMeInteresa(window, title).evaluate((button) => {
        const text = document.createRange();
        text.selectNodeContents(button);
        return text.getBoundingClientRect().right;
      });
      expect(tag.x).toBeGreaterThan(end + 8);
    }
    // La cabecera, la fila y sus márgenes, como antes de las etiquetas.
    expect((await seccion(window).boundingBox())?.height).toBe(181);
  }

  // El hueco de uno que se quita solo dice su nombre.
  await noMeInteresa(window, largo).click();
  await expect(cards(window).nth(1)).toHaveText(`Quitaste ${largo}Deshacer`);
});
