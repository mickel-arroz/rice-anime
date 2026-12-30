import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";
import {
  activateDownloads,
  casilla,
  followElsewhere,
  type Opened,
  panel,
  readElsewhere,
  skipToNextCheck,
  tablero,
  test,
} from "./anime-fixtures.ts";
import { textosQueNoSeLeen } from "./contraste.ts";
import { busqueda, coverUrl, episodioWith, onePiece } from "./fake-animeav1.ts";
import { fakeServidor } from "./fake-servidor.ts";
import { focusLater, home, setTheme } from "./fixtures.ts";
import { boxOf, button, cardOf, dock, search, strip } from "./pantalla.ts";

/* Un Anime al que ningún Sitio puede darle nada: solo está en AnimeAV1, caído o apagado. */

test.use({ failingAtOpen: "POST /revision/lock", searchedAtOpen: false });

const etiqueta = "Sin sitio disponible";
const down = { status: 503, html: "" };
const nextCheck = { timeout: 30_000 };

const caido =
  "No se puede descargar más por ahora. AnimeAV1 no responde, y ningún otro sitio lo tiene. La app vuelve a probar sola. Emparejar a mano";
const apagado =
  "No se puede descargar más por ahora. Ninguno de los sitios que usa la app lo tiene ahora. Lo sigue buscando sola. Emparejar a mano";

/** Otro Dispositivo sigue One Piece y marcó un Visto. Ninguno está en jkanime. */
async function soloEnAnimeav1(opened: Opened) {
  const { otherDispositivo } = opened;
  const deAnimeav1 = { sitio: "animeav1", tipo: "series" } as const;
  await followElsewhere(opened, {
    ...{ ...deAnimeav1, slug: "one-piece", title: "One Piece", imageUrl: coverUrl(1) },
    ...{ estado: "airing", episodios: [{ number: 1 }, { number: 2 }], start: 2 },
  });
  await readElsewhere(opened, {
    ...{ ...deAnimeav1, slug: "faro", title: "Faro de Sal", imageUrl: coverUrl(2) },
    ...{ estado: "finished", episodios: [{ number: 1 }] },
  });
  await otherDispositivo("PUT", "/vistos/animeav1/faro", { calificacion: 4 });
  for (const slug of ["one-piece", "faro"]) {
    await otherDispositivo("PUT", `/emparejamientos/animeav1/${slug}/jkanime`, { found: "none" });
  }
  await focusLater(opened.app);
}

/** AnimeAV1 deja de responder, y una búsqueda lo descubre. Devuelve cómo arreglarlo. */
async function tirarAnimeav1({ animeav1, window }: Opened) {
  const { home } = animeav1;
  Object.assign(animeav1, { home: down, result: down, anime: down, episodio: down });
  await search(window, "one piece");
  await expect(strip(window)).toContainText("AnimeAV1 no responde");
  await button(window, "Volver a Estoy viendo").click();
  return () => Object.assign(animeav1, { home, result: busqueda(1), anime: onePiece(2) });
}

const verVistos = async (window: Page) => {
  await button(window, "Ver vistos").click();
  return window
    .getByRole("region", { name: "Vistos", exact: true })
    .getByRole("button", { name: /Faro de Sal/ });
};

/** Dónde va la etiqueta en cada pantalla, y lo que explica el Detalle. */
async function seVeEnTodas({ window }: Opened, porque: string) {
  const card = cardOf(window, "One Piece");
  await expect(card).toContainText(`${etiqueta} En emisión`);
  // La casilla del próximo Episodio no está.
  await expect(card).not.toContainText("3");
  await card.click();
  await expect(panel(window)).toContainText(`${etiqueta}En emisiónSerie`);
  const text = tablero(window).getByRole("paragraph").filter({ hasText: "No se puede" });
  await expect(text).toHaveText(porque);
  // Bajo las casillas.
  const [cells, said] = [await boxOf(casilla(window, 2)), await boxOf(text)];
  expect(said.y).toBeGreaterThan(cells.y + cells.height);
  for (const theme of ["light", "dark"] as const) {
    await setTheme(window, theme);
    expect(await textosQueNoSeLeen(window)).toEqual([]);
  }
  await panel(window).getByRole("button", { name: "Cerrar" }).click();

  const visto = await verVistos(window);
  const [title, tag, stars] = [
    await boxOf(visto.getByTitle("Faro de Sal")),
    await boxOf(visto.getByText(etiqueta)),
    await boxOf(visto.getByText("4", { exact: true })),
  ];
  expect(tag.y).toBeGreaterThanOrEqual(title.y + title.height);
  expect(stars.y).toBeGreaterThanOrEqual(tag.y + tag.height);
  await button(window, "Volver a Estoy viendo").click();
}

/** Ya no queda nada de eso. */
async function noSeVe({ window }: Opened) {
  await expect(cardOf(window, "One Piece")).toHaveCount(1);
  await expect(home(window)).not.toContainText(etiqueta, nextCheck);
  await expect(await verVistos(window)).not.toContainText(etiqueta);
  await button(window, "Volver a Estoy viendo").click();
}

/**
 * Dónde está dentro de "Estoy viendo", y cuánto mide. Se mira todo a la vez: donde no hay llavero, el aviso de la
 * sesión sale un momento después y empuja la sección.
 */
const lugarDe = (window: Page, title: string) =>
  cardOf(window, title).evaluate((card) => {
    const [lista, one] = [card.closest("section"), card].map((el) => el?.getBoundingClientRect());
    if (!lista || !one) throw new Error("No está en la lista");
    const round = Math.round;
    return {
      ...{ x: round(one.x - lista.x), y: round(one.y - lista.y) },
      ...{ width: round(one.width), height: round(one.height) },
    };
  });

test("con su único Sitio caído lo dice en todas partes sin mover la lista, y se quita al volver", async ({
  opened,
}) => {
  const { app, window } = opened;
  await soloEnAnimeav1(opened);
  await noSeVe(opened);
  const card = cardOf(window, "One Piece");
  const before = await lugarDe(window, "One Piece");
  const vistoBefore = await boxOf(await verVistos(window));
  await button(window, "Volver a Estoy viendo").click();

  const arreglar = await tirarAnimeav1(opened);
  await seVeEnTodas(opened, caido);
  expect(await lugarDe(window, "One Piece")).toEqual(before);
  const vistoCaido = await verVistos(window);
  await expect(vistoCaido).toContainText(etiqueta);
  const { height } = await boxOf(vistoCaido);
  expect(Math.abs(height - vistoBefore.height)).toBeLessThan(1);
  await button(window, "Volver a Estoy viendo").click();

  // Se puede emparejar a mano en el otro.
  await card.click();
  await button(window, "Emparejar a mano").click();
  await expect(window.getByRole("dialog", { name: "Elegir la Ficha de jkanime" })).toBeVisible();

  await window.reload();
  await expect(card).toContainText(etiqueta);
  arreglar();
  await skipToNextCheck(app);
  await noSeVe(opened);
  expect(await lugarDe(window, "One Piece")).toEqual(before);
});

test("con su único Sitio apagado lo dice sin nombrarlo, y se quita al encenderlo", async ({
  opened,
}) => {
  const { app, window, deploy } = opened;
  await soloEnAnimeav1(opened);
  await noSeVe(opened);

  await deploy(["jkanime"]);
  await focusLater(app);
  await expect(home(window)).toContainText(etiqueta);
  await seVeEnTodas(opened, apagado);
  await expect(window.locator("body")).not.toContainText("AnimeAV1");

  await deploy(["animeav1", "jkanime"]);
  await focusLater(app);
  await noSeVe(opened);
});

test("no sale si en el otro no se pudo buscar porque pide la verificación", async ({ opened }) => {
  const { site, window, app } = opened;
  site.protected = true;
  await followElsewhere(opened, {
    ...{ sitio: "animeav1", slug: "one-piece", title: "One Piece" },
    ...{ episodios: [{ number: 1 }], start: 1 },
  });
  await focusLater(app);
  await expect(cardOf(window, "One Piece")).toHaveCount(1);
  await tirarAnimeav1(opened);
  await expect(cardOf(window, "One Piece")).toHaveCount(1);
  await expect(home(window)).not.toContainText(etiqueta);
});

test("sus Descargas esperan aparte, y bajan solas cuando vuelve", async ({ opened, startApi }) => {
  const { app, window, animeav1 } = opened;
  const folder = await activateDownloads(app, window);
  const arreglar = await tirarAnimeav1(opened);
  await soloEnAnimeav1(opened);

  await expect(dock(window)).toContainText("1 Episodio sin sitio disponible");
  await button(window, "Ver Descargas").click();
  const main = window.getByRole("main");
  await expect(main).toContainText("1 Episodio espera a que algún sitio lo tenga.");
  await expect(main).toContainText("1 sin sitio");
  await expect(window.getByRole("region", { name: "Te esperan" })).toHaveCount(0);
  await expect(main).not.toContainText("fallida");

  const servidor = fakeServidor();
  const player = `${await startApi(servidor.listener)}/directo`;
  arreglar();
  animeav1.episodio = episodioWith({ MP4Upload: player });
  await skipToNextCheck(app);
  await expect(main).not.toContainText("sin sitio", nextCheck);
  await expect.poll(() => existsSync(join(folder, "One Piece", "02.mp4")), nextCheck).toBe(true);
});
