import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";
import { animeav1, jkanime, type SitioId } from "@rice-anime/shared";
import { episodiosUpTo } from "../src/main/sitios/jkanime/testing.ts";
import {
  activateDownloads,
  casilla,
  type Opened,
  panel,
  putVideos,
  readElsewhere,
  test,
} from "./anime-fixtures.ts";
import { busqueda, onePiece } from "./fake-animeav1.ts";
import { focusLater, home, setFocused, verificationPage, visibleWindows } from "./fixtures.ts";
import { button, cardOf, recorrido, results, search } from "./pantalla.ts";

test.use({ searchedAtOpen: false });

const todos: readonly SitioId[] = ["animeav1", "jkanime"];
const nombres = { animeav1: animeav1.name, jkanime: jkanime.name };
const imagenes = { animeav1: "cdn.animeav1.com", jkanime: "cdn.jkdesa.com" };

const activosDe = (window: Page) =>
  window.evaluate(async () => {
    const { riceAnime } = globalThis as unknown as {
      riceAnime: { getSitiosActivos(): Promise<{ id: string }[]> };
    };
    return (await riceAnime.getSitiosActivos()).map(({ id }) => id);
  });

/** Despliega la API con esa lista, y la app se entera al volver a su ventana. */
async function usar({ app, window, deploy }: Opened, activos: readonly SitioId[]) {
  await deploy(activos);
  await focusLater(app);
  await expect.poll(() => activosDe(window)).toEqual([...activos]);
}

/** One Piece, que está en los dos Sitios, y se sigue desde el 1. */
async function seguirEnLosDos(opened: Opened) {
  for (const sitio of todos) {
    await readElsewhere(opened, {
      ...{ sitio, slug: "one-piece", title: "One Piece" },
      imageUrl: `https://${imagenes[sitio]}/one-piece.jpg`,
      episodios: [{ number: 1 }, { number: 2 }],
    });
  }
  const { otherDispositivo } = opened;
  await otherDispositivo("PUT", "/seguimientos/animeav1/one-piece", { startEpisodio: 1 });
  await otherDispositivo("PUT", "/emparejamientos/animeav1/one-piece/jkanime", {
    ...{ found: "one", slug: "one-piece" },
  });
}

/** Todo lo que se lee o se oye en la ventana. */
const dicho = (window: Page) =>
  window.evaluate(() =>
    [
      document.body.textContent,
      ...[...document.querySelectorAll("[aria-label], [title]")].flatMap((one) => [
        one.getAttribute("aria-label"),
        one.getAttribute("title"),
      ]),
    ].join(" | "),
  );

for (const apagado of todos) {
  const [queda] = todos.filter((id) => id !== apagado) as [SitioId];

  test(`con ${nombres[apagado]} apagado no se le nombra ni se le visita, y al reactivarlo todo vuelve`, async ({
    opened,
  }) => {
    const { app, window, animeav1, site } = opened;
    animeav1.result = busqueda(1);
    animeav1.anime = onePiece(2);
    await seguirEnLosDos(opened);
    await usar(opened, [queda]);
    const requests = { animeav1: animeav1.requests, jkanime: site.requests }[apagado];
    const { length } = requests;
    const noSeNombra = async () => expect(await dicho(window)).not.toContain(nombres[apagado]);

    // En Inicio sigue, con lo del otro.
    const card = cardOf(window, "One Piece");
    await expect(card).toHaveCount(1);
    await expect(card.locator("img")).toHaveAttribute("src", new RegExp(imagenes[queda]));
    await noSeNombra();

    // En su Detalle.
    await card.click();
    await expect(casilla(window, 1)).toBeVisible();
    await expect(panel(window).getByRole("region", { name: "Fichas" })).toContainText(
      nombres[queda],
    );
    await casilla(window, 1).click();
    await expect(
      panel(window).getByRole("button", { name: `Ver el Episodio 1 en ${nombres[queda]}` }),
    ).toBeVisible();
    await noSeNombra();
    await panel(window).getByRole("button", { name: "Cerrar" }).click();

    // En Descargas, donde uno ya estaba en la carpeta del Anime.
    const folder = await activateDownloads(app, window);
    putVideos(folder, "One Piece", 1);
    await button(window, "Ver Descargas").click();
    await expect(window.getByRole("heading", { name: "Descargas", exact: true })).toBeVisible();
    await noSeNombra();
    await button(window, "Volver a Estoy viendo").click();

    // Y en el buscador.
    await search(window, "one piece");
    await expect(results(window)).not.toHaveCount(0);
    await expect(recorrido(window)).toHaveCount(1);
    await noSeNombra();
    expect(requests.slice(length)).toEqual([]);

    await usar(opened, todos);
    await button(window, "Volver a Estoy viendo").click();
    await expect(home(window)).toBeVisible();
    await expect(card.locator("img")).toHaveAttribute("src", new RegExp(imagenes.animeav1));
    await card.click();
    const fichas = panel(window).getByRole("region", { name: "Fichas" });
    for (const id of todos) await expect(fichas).toContainText(nombres[id]);
    expect(existsSync(join(folder, "One Piece", "01.mp4"))).toBe(true);
  });
}

test("si se apaga un Sitio con su verificación abierta, se cierra y ya no se pide", async ({
  opened,
}) => {
  const { app, window, site, jkanimeUrl } = opened;
  site.protected = true;
  await setFocused(app, true);
  await search(window, "one piece");
  await button(window, "Buscar en otros sitios").click();
  await verificationPage(app, jkanimeUrl);
  expect(await visibleWindows(app)).toBe(2);

  await usar(opened, ["animeav1"]);
  await expect.poll(() => visibleWindows(app)).toBe(1);
  await expect(button(window, "Pasar verificación")).toHaveCount(0);
  expect(await dicho(window)).not.toContain("jkanime");
});

test("lo que solo tenía el que se apagó sigue en su casilla, y no se ofrece pedirlo", async ({
  opened,
}) => {
  const { app, window, animeav1, site } = opened;
  animeav1.anime = onePiece(4);
  site.episodios = episodiosUpTo(2);
  await seguirEnLosDos(opened);
  await readElsewhere(opened, {
    ...{ sitio: "animeav1", slug: "one-piece", title: "One Piece" },
    imageUrl: null,
    episodios: [1, 2, 3, 4].map((number) => ({ number })),
  });
  // El 3 ya estaba en su carpeta.
  const folder = await activateDownloads(app, window);
  putVideos(folder, "One Piece", 3);
  const enPanel = (name: string) => panel(window).getByRole("button", { name, exact: true });
  await cardOf(window, "One Piece").click();
  await expect(casilla(window, 4)).toBeVisible();
  await enPanel("Validar").click();
  await expect(casilla(window, 3)).toHaveAccessibleName(/Descargado/);
  await enPanel("Cerrar").click();

  await usar(opened, ["jkanime"]);
  await expect(cardOf(window, "One Piece")).toContainText("Último conocido: 4");
  await cardOf(window, "One Piece").click();
  await expect(casilla(window, 3)).toHaveAccessibleName(/Descargado/);
  // Sin nada que pida atención se abre en el último.
  await expect(panel(window)).toContainText("Episodio 4. Sin sitio disponible");
  await expect(enPanel("Descargar solo este")).toHaveCount(0);
  await casilla(window, 3).click();
  await expect(panel(window)).toContainText("Ya estaba en el disco.");
  await expect(enPanel("Volver a descargar")).toHaveCount(0);
  expect(await dicho(window)).not.toContain("AnimeAV1");

  // Cuando la Ficha que queda lo tiene, se puede.
  site.episodios = episodiosUpTo(4);
  await enPanel("Cerrar").click();
  await cardOf(window, "One Piece").click();
  await casilla(window, 3).click();
  await expect(enPanel("Volver a descargar")).toBeVisible();
});
