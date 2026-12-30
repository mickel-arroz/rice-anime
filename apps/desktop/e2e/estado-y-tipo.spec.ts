import { expect, type Page } from "@playwright/test";
import { type EstadoDeAnime, minuteMs, type TipoDeAnime } from "@rice-anime/shared";
import { backdateRevision, card, type Opened, panel, tablero, test } from "./anime-fixtures.ts";
import { type Alta, busqueda, onePiece } from "./fake-animeav1.ts";
import { home } from "./fixtures.ts";
import { boxOf, button, desdeUno, search, soloNuevos } from "./pantalla.ts";
import {
  abrirConNuevos,
  agregar,
  cards,
  noMeInteresa,
  revisar,
  seccion,
} from "./seccion-animes-nuevos.ts";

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

/** Su casilla, al elegir desde cuál se sigue. */
const episodio = (window: Page, number: number) =>
  panel(window).getByRole("radio", { name: `Episodio ${number}`, exact: true });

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

test("de uno finalizado solo se elige desde qué Episodio, sin nada más entre lo que elegir", async ({
  opened,
}) => {
  const { animeav1, window } = opened;
  animeav1.anime = onePiece(12, { isFinished: true });
  await elegirInicio(opened);
  await expect(episodio(window, 12)).toBeFocused();
  await expect(panel(window)).toContainText("Desde el Episodio 12");
  await expect(soloNuevos(window)).toHaveCount(0);
  await expect(desdeUno(window)).toHaveCount(0);
  await expect(panel(window)).not.toContainText("los que salgan después");

  // Con el teclado: de la casilla elegida al pie, sin nada en medio.
  await window.keyboard.press("ArrowLeft");
  await expect(episodio(window, 11)).toBeChecked();
  await expect(panel(window).getByRole("status").filter({ hasText: "Desde" })).toHaveText(
    /^Desde el Episodio 11 /,
  );
  await window.keyboard.press("Tab");
  await expect(panel(window).getByRole("button", { name: "Cancelar" })).toBeFocused();
  await seguir(window, "Seguir desde el 11");
  await expect(row(window)).toHaveAccessibleName(/^One Piece Finalizado Serie Desde el 11\./);
});

test("si termina mientras se elige, sigue lo elegido y el foco no se pierde", async ({
  opened,
}) => {
  const { animeav1, window } = opened;
  animeav1.anime = onePiece(12);
  await elegirInicio(opened);
  await expect(soloNuevos(window)).toBeEnabled();
  await panel(window).getByRole("button", { name: "Cancelar" }).click();
  await panel(window).getByRole("button", { name: "Cerrar" }).click();

  // Se ve lo guardado mientras se vuelve a leer.
  const { promise, resolve } = Promise.withResolvers<void>();
  animeav1.heldAnime = promise;
  animeav1.anime = onePiece(12, { isFinished: true });
  await card(window).click();
  await panel(window).getByRole("button", { name: "Estoy viendo", exact: true }).click();
  await episodio(window, 5).click();
  await desdeUno(window).focus();
  await expect(desdeUno(window)).toBeFocused();
  resolve();
  await expect(desdeUno(window)).toHaveCount(0);
  await expect(episodio(window, 5)).toBeChecked();
  await expect(episodio(window, 5)).toBeFocused();
  await expect(panel(window)).toContainText("Desde el Episodio 5");
  await expect(panel(window).getByRole("button", { name: "Seguir desde el 5" })).toBeEnabled();
});

test("el que ya se seguía con “Solo los nuevos” sigue igual al terminar, no nombra un Episodio que no existe, y si sale lo detecta", async ({
  opened,
}) => {
  const { animeav1, reopen, window } = opened;
  animeav1.anime = onePiece(12, { category: 3 });
  await elegirInicio(opened);
  await soloNuevos(window).click();
  await seguir(window, "Seguir solo los nuevos");
  animeav1.anime = onePiece(12, { isFinished: true, category: 3 });
  await revisar(opened);

  await expect(row(window)).toHaveAccessibleName(
    /^One Piece Finalizado OVA Solo los nuevos\. Último conocido: 12/,
  );
  expect(await ultimas(window)).toEqual([11, 12]);
  await row(window).click();
  await expect(panel(window)).toContainText(
    "Sigues solo los nuevos: lo ya publicado no se descarga.",
  );
  await expect(panel(window)).not.toContainText(episodio13);

  // Al elegir otra vez el inicio, el último. Sin guardarlo, nada cambia.
  await panel(window).getByRole("button", { name: "Cambiar el inicio" }).click();
  await expect(episodio(window, 12)).toBeChecked();
  await expect(episodio(window, 12)).toBeFocused();
  await expect(soloNuevos(window)).toHaveCount(0);
  await expect(panel(window)).not.toContainText(episodio13);
  await panel(window).getByRole("button", { name: "Cancelar" }).click();
  await expect(panel(window)).toContainText("Sigues solo los nuevos");
  await panel(window).getByRole("button", { name: "Cerrar" }).click();

  animeav1.anime = onePiece(13, { isFinished: true, category: 3 });
  backdateRevision(30 * minuteMs);
  const later = await reopen();
  await button(later, "Revisar ahora").click();
  await expect(row(later)).toHaveAccessibleName(
    /^One Piece Finalizado OVA Desde el 13\. Último conocido: 13/,
    { timeout: 30_000 },
  );
  expect(await ultimas(later)).toEqual([12, 13]);
});

test("cada Anime nuevo dice lo que se sabe de él, también a un lector de pantalla, sin cambiar el alto de la fila", async ({
  opened,
}) => {
  const { otherDispositivo } = opened;
  const largo = "Una película con un nombre que no cabe en dos líneas de la card, ni de lejos";
  const animes: (Alta & {
    tipo: TipoDeAnime | null;
    estado: EstadoDeAnime | null;
    last: number;
  })[] = [
    {
      ...{ id: 9001, slug: "especial", title: "Órbita Baja", daysAgo: 0 },
      ...{ tipo: "special", estado: "airing", last: 3 },
    },
    {
      ...{ id: 9002, slug: "pelicula", title: largo, daysAgo: 1 },
      ...{ tipo: "movie", estado: "finished", last: 1 },
    },
    {
      ...{ id: 9003, slug: "otro", title: "La Lintérnaga", daysAgo: 3 },
      ...{ tipo: null, estado: null, last: 1 },
    },
  ];
  // Alguien abrió su Detalle.
  for (const { slug, title, tipo, estado, last } of animes) {
    await otherDispositivo("PUT", `/fichas/animeav1/${slug}`, {
      ...{ title, imageUrl: null, description: null, tipo, estado },
      episodios: Array.from({ length: last }, (_, index) => ({ number: index + 1 })),
      listed: { count: last, last },
    });
  }
  const { window } = await abrirConNuevos(opened, animes);

  const said = [
    /^En emisión Especial 3 Episodios Salió (ahora|hoy, \d\d:\d\d)$/,
    /^Finalizado Película 1 Episodio Salió ayer, \d\d:\d\d$/,
    /^1 Episodio Salió \d+ \p{L}+ \d{4}, \d\d:\d\d$/u,
  ];
  for (const width of [1100, 700]) {
    await window.setViewportSize({ width, height: 720 });
    for (const [index, { title }] of animes.entries()) {
      const own = cards(window).nth(index);
      const opener = own.getByRole("button", { name: title, exact: true });
      await expect(opener).toHaveAccessibleDescription(said[index] ?? "");
      const card = await boxOf(own);
      expect(card).toMatchObject({ width: 380, height: 184 });
      const portada = await boxOf(opener.locator("[aria-hidden]").first());
      expect(portada).toMatchObject({ width: 100, height: 150 });
      const [name, detail] = [
        await boxOf(own.getByTitle(title, { exact: true })),
        await boxOf(own.getByText("Salió")),
      ];
      // Del título al final de la portada, sin pisarse ni llegar al ojo.
      expect(name.y).toBeCloseTo(portada.y, 0);
      expect(detail.y + detail.height).toBeCloseTo(portada.y + portada.height, 0);
      for (const tag of await opener
        .getByText(/^(En emisión|Finalizado|Especial|Película)$/)
        .all()) {
        const box = await boxOf(tag);
        expect(box.y).toBeGreaterThanOrEqual(name.y + name.height);
        expect(box.y + box.height).toBeLessThanOrEqual(detail.y);
        expect(box.x + box.width).toBeLessThan(card.x + card.width);
      }
      const end = await own.getByText("Salió").evaluate((detail) => {
        const text = document.createRange();
        text.selectNodeContents(detail);
        return text.getBoundingClientRect().right;
      });
      expect((await boxOf(noMeInteresa(window, title))).x).toBeGreaterThan(end);
    }
    // La cabecera, la fila y sus márgenes.
    expect((await boxOf(seccion(window))).height).toBeCloseTo(264, 0);
  }
});

test("lo que dice AnimeAV1 en su inicio de cada Anime nuevo basta para su tipo, salvo que no se conozca", async ({
  opened,
}) => {
  const { window } = opened;
  const animes: [Alta, string | null][] = [
    [{ id: 9001, slug: "serie", title: "Cero Gravedad", daysAgo: 1 }, "Serie"],
    [{ id: 9002, slug: "pelicula", title: "Grotesco", daysAgo: 2, category: 2 }, "Película"],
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
  const tipos = cards(window).getByText(/^(Serie|Película|OVA|ONA|Especial)$/);
  await expect(tipos).toHaveText(animes.flatMap(([, tipo]) => tipo ?? []));
  await expect(cards(window).last().getByText("1 Episodio")).toBeVisible();
});
