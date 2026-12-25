import { readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";
import { activateDownloads, card, episodios, type Opened, panel, test } from "./anime-fixtures.ts";
import { busqueda, episodioWith, noEsta, onePiece } from "./fake-animeav1.ts";
import { episodioPage, fakeServidor, results, search, searchInJkanime } from "./fake-jkanime.ts";
import { home } from "./fixtures.ts";

// Hasta que se vuelve a abrir, la app no llega a saber qué hay que buscar: es como si lo hubiera seguido
// antes de actualizarse.
test.use({ failingAtOpen: "GET /emparejamientos", searchedAtOpen: false });

/** Antes de cada visita a AnimeAV1 hay una pausa de 4 segundos. */
const afterPauses = { timeout: 40_000 };

const strip = (window: Page) => window.getByRole("status").first();
const button = (window: Page, name: string) => window.getByRole("button", { name, exact: true });
const row = (window: Page, title: string) =>
  home(window).getByRole("listitem").filter({ hasText: title });

/** Sigue en jkanime One Piece, que AnimeAV1 también tiene, y Karin, que no. Los dos desde el 3. */
async function followInJkanime({ animeav1, api, window, otherDispositivo }: Opened) {
  animeav1.result = busqueda(1);
  await searchInJkanime(window, "one piece");
  await card(window).click();
  await expect(episodios(window)).toHaveCount(12);
  await panel(window).getByRole("button", { name: "Cerrar" }).click();
  await otherDispositivo("PUT", "/fichas/jkanime/karin", {
    ...{ title: "Karin", imageUrl: null, description: null },
    episodios: [1, 2, 3].map((number) => ({ number })),
    listed: { count: 3, last: 3 },
  });
  for (const slug of ["one-piece", "karin"]) {
    await otherDispositivo("PUT", `/seguimientos/jkanime/${slug}`, { startEpisodio: 3 });
  }
  animeav1.anime = onePiece(12);
  animeav1.otherAnimes.karin = noEsta;
  animeav1.requests = [];
  api.failing = null;
}

test("pasa a AnimeAV1 los que están claros, y cuenta cuáles no", async ({ opened }) => {
  const { animeav1, reopen } = opened;
  await followInJkanime(opened);
  const { promise, resolve } = Promise.withResolvers<void>();
  animeav1.heldAnime = promise;

  let window = await reopen();
  await expect(strip(window)).toHaveText(
    "Pasando tus Animes a AnimeAV1 0 de 2. Puedes seguir usando la app.",
  );
  await expect(home(window).getByText("Solo en jkanime")).toHaveCount(0);
  resolve();

  const finished = home(window).page().getByText("Tus Animes ya usan AnimeAV1");
  await expect(finished).toBeVisible(afterPauses);
  await expect(
    window.getByText(
      "Pasó 1 de 2, con su Episodio de inicio y su historial. Sigue con jkanime, como antes: Karin.",
    ),
  ).toBeVisible();
  await expect(strip(window)).not.toContainText("Pasando");
  await expect(row(window, "Karin").getByText("Solo en jkanime")).toBeVisible();
  const passed = row(window, "One Piece");
  await expect(passed).toContainText("Desde el 3. Último conocido: 12");
  await expect(passed.getByText("Solo en jkanime")).toHaveCount(0);
  await expect(passed.locator("img")).toHaveAttribute("src", /^https:\/\/cdn\.animeav1\.com\//);

  // Se reconoce en los dos Sitios, y desde cualquiera se abre con los datos de AnimeAV1.
  await search(window, "one piece");
  await expect(results(window).first()).toContainText("Estoy viendo");
  await button(window, "Buscar en jkanime").click();
  await expect(results(window)).toHaveCount(22);
  await expect(results(window).first()).toHaveText("One Piece Estoy viendo");
  await results(window).first().getByRole("button").click();
  await expect(panel(window).locator("img").first()).toHaveAttribute(
    "src",
    /^https:\/\/cdn\.animeav1\./,
  );
  await button(window, "Dejar de ver").click();
  await expect(button(window, "Dejar de ver")).toHaveCount(0);
  await panel(window).getByRole("button", { name: "Cerrar" }).click();
  await button(window, "Volver a Estoy viendo").click();
  await expect(home(window).getByRole("listitem")).toHaveCount(1);

  await button(window, "Entendido").click();
  await expect(finished).toHaveCount(0);
  const visited = animeav1.requests.length;
  window = await reopen();
  await expect(row(window, "Karin").getByText("Solo en jkanime")).toBeVisible();
  await expect(window.getByText("Tus Animes ya usan AnimeAV1")).toHaveCount(0);
  await expect(strip(window)).not.toContainText("Pasando");
  // Lo ya buscado no se busca otra vez.
  expect(animeav1.requests).toHaveLength(visited);
});

test("si se cierra a la mitad sigue donde quedó", async ({ opened }) => {
  const { animeav1, reopen } = opened;
  await followInJkanime(opened);
  animeav1.otherAnimes.karin = onePiece(3);
  const pages = () => animeav1.requests.filter((url) => url.startsWith("/media/"));

  let window = await reopen();
  await expect(strip(window)).toContainText("1 de 2", afterPauses);
  const { promise, resolve } = Promise.withResolvers<void>();
  animeav1.heldAnime = promise;
  const [first] = pages();

  window = await reopen();
  await expect(strip(window)).toContainText("1 de 2. Puedes seguir usando la app.");
  resolve();
  await expect(
    window.getByText("Pasaron los 2, con su Episodio de inicio y su historial."),
  ).toBeVisible(afterPauses);
  expect(pages().filter((page) => page === first)).toHaveLength(1);
});

test("lo que ya bajó de jkanime no se repite, y lo nuevo baja de AnimeAV1 a la misma carpeta", async ({
  opened,
  startApi,
}) => {
  const { animeav1, site, api, app, reopen } = opened;
  const servidor = fakeServidor();
  const player = `${await startApi(servidor.listener)}/directo`;
  site.episodio = episodioPage({ VOE: player });
  animeav1.episodio = episodioWith({ MP4Upload: player });
  const folder = await activateDownloads(app, opened.window);
  animeav1.result = busqueda(1);
  await searchInJkanime(opened.window, "one piece");
  await card(opened.window).click();
  await button(opened.window, "Estoy viendo").click();
  await button(opened.window, "Seguir desde el 12").click();
  const files = () => readdirSync(join(folder, "One Piece"));
  await expect.poll(() => servidor.downloads).toBe(1);
  await expect(opened.window.getByRole("region", { name: "Descargas" })).toContainText("Lo último");
  expect(files()).toEqual(["12.mp4"]);

  // AnimeAV1 le da otro título, y ya tiene el siguiente.
  const { status, html } = onePiece(13);
  animeav1.anime = { status, html: html.replaceAll('title:"One Piece"', 'title:"Una Pieza"') };
  api.failing = null;
  const window = await reopen();
  await expect(window.getByText("Pasó el que seguías")).toBeVisible(afterPauses);

  await expect.poll(files, afterPauses).toEqual(["12.mp4", "13.mp4"]);
  await expect(row(window, "Una Pieza")).toContainText("Desde el 12. Último conocido: 13");
  expect(readdirSync(folder)).toEqual(["One Piece"]);
  expect(servidor.downloads).toBe(2);
  expect(animeav1.requests).toContain("/media/one-piece/13");
  expect(animeav1.requests).not.toContain("/media/one-piece/12");
});
