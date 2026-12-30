import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";
import { activateDownloads, card, episodios, newFolder, panel, test } from "./anime-fixtures.ts";
import {
  busqueda,
  conRelacionados,
  dubbedEpisodio,
  episodioWith,
  onePiece,
} from "./fake-animeav1.ts";
import { fakeServidor, goodVideo } from "./fake-servidor.ts";
import { home, setFocused, verificationPage, visibleWindows } from "./fixtures.ts";
import { button, results, search, searchInJkanime, strip } from "./pantalla.ts";

test.use({ searchedAtOpen: false });

const heading = (window: Page) =>
  window.getByRole("heading", { name: "Resultados de “one piece”" });
const tags = (window: Page) => results(window).getByText("Solo en jkanime");
/** Los Animes que se siguen, por la imagen de su Ficha: en los dos Sitios se llaman igual. */
const followedImages = (window: Page) =>
  window
    .getByRole("region", { name: "Estoy viendo" })
    .getByRole("listitem")
    .locator("img")
    .evaluateAll((images) => images.map((image) => new URL((image as HTMLImageElement).src).host));

/** Desde el último Episodio, con el panel ya abierto. */
async function follow(window: Page) {
  await button(window, "Estoy viendo").click();
  await panel(window)
    .getByRole("button", { name: /^Seguir desde/ })
    .click();
  await expect(button(window, "Dejar de ver")).toBeVisible();
  await panel(window).getByRole("button", { name: "Cerrar" }).click();
}

test("un título muy largo se corta en los resultados, sin tapar la portada, y se lee entero al abrirlo", async ({
  opened: { animeav1, window },
}) => {
  const long = `One Piece ${"y un nombre que no se acaba nunca ".repeat(8)}`.trim();
  const rename = ({ html, ...page }: typeof animeav1.result) => ({
    ...page,
    html: html
      .replace(/>One Piece</g, `>${long}<`)
      .replace(/title:"One Piece"/g, `title:"${long}"`),
  });
  animeav1.result = rename(busqueda(1));
  animeav1.anime = rename(onePiece(12));
  await search(window, "one piece");

  const found = window.getByRole("button", { name: long });
  const title = found.getByText(long);
  expect(await title.evaluate((one) => one.scrollHeight > one.clientHeight)).toBe(true);
  const cover = await found.locator("[aria-hidden=true]").first().boundingBox();
  const titleBox = await title.boundingBox();
  if (!cover || !titleBox) throw new Error("No se ve la portada o el título");
  expect([cover.width, cover.height].map(Math.round)).toEqual([88, 132]);
  expect(titleBox.x).toBeGreaterThan(cover.x + cover.width);
  await found.click();
  await expect(panel(window).getByRole("heading", { name: long })).toBeVisible();
});

test("busca y sigue un Anime en cada Sitio, y jkanime solo se visita si se le pide", async ({
  opened: { animeav1, site, window },
}) => {
  animeav1.result = busqueda(3);
  // Sin relacionados: el Detalle buscaría su tipo, y aquí se cuentan las búsquedas.
  animeav1.anime = conRelacionados(onePiece(12), "1999-10-20", []);
  await search(window, "one piece");
  await expect(results(window)).toHaveCount(3);
  await expect(tags(window)).toHaveCount(0);
  await expect(window.getByRole("heading", { name: "¿No es ninguno de estos?" })).toBeVisible();

  await card(window).click();
  await expect(episodios(window)).not.toHaveCount(0);
  await follow(window);
  expect(animeav1.searches).toEqual(["one piece"]);
  expect(animeav1.requests).toContain("/media/one-piece");
  expect(site.requests).toEqual([]);

  await button(window, "Buscar en jkanime").click();
  await expect(results(window)).toHaveCount(22);
  expect(site.searches).toEqual(["/buscar/one piece/"]);
  expect(animeav1.searches).toHaveLength(1);
  // El que AnimeAV1 también tiene no lleva la marca.
  await expect(results(window).first()).toHaveText("One Piece Serie");
  const onlyThere = results(window).filter({ hasText: "Solo en jkanime" }).first();
  await onlyThere.getByRole("button").click();
  await expect(panel(window).getByText("Solo en jkanime")).toBeVisible();
  await follow(window);

  await button(window, "Volver a Estoy viendo").click();
  await expect(home(window)).toBeVisible();
  await expect
    .poll(async () => (await followedImages(window)).sort())
    .toEqual(["cdn.animeav1.com", "cdn.jkdesa.com"]);
});

test("baja un Episodio de AnimeAV1 con MP4Upload; el que solo está doblado falla a la primera", async ({
  opened: { animeav1, site, app, window },
  startApi,
}) => {
  const servidor = fakeServidor(goodVideo(newFolder("video")));
  const player = await startApi(servidor.listener);
  animeav1.result = busqueda(1);
  animeav1.anime = onePiece(12);
  animeav1.episodio = dubbedEpisodio();
  const folder = await activateDownloads(app, window);
  await search(window, "one piece");
  await card(window).click();
  await expect(episodios(window)).not.toHaveCount(0);
  await follow(window);
  const pagesOfEpisodio = () =>
    animeav1.requests.filter((url) => /^\/media\/one-piece\/\d+$/.test(url));

  await button(window, "Ver Descargas").click();
  const fallidas = window.getByRole("region", { name: "Fallidas" });
  await expect(fallidas).toContainText(
    "Solo está doblado. AnimeAV1 lo tiene doblado y jkanime no lo tiene. La app solo baja la versión subtitulada.",
  );
  expect(pagesOfEpisodio()).toHaveLength(1);

  // jkanime tampoco lo tenía.
  expect(site.requests).toContain("/one-piece/12/");
  const { length } = site.requests;

  // Ya lo subieron con subtítulos, y a 1080p: jkanime no se visita.
  animeav1.episodio = episodioWith({ MP4Upload: `${player}/directo` });
  await fallidas.getByRole("button", { name: "Reintentar" }).click();
  const board = window.getByRole("region", { name: "Por Anime" });
  await expect(board.getByRole("button", { name: /^Episodio \d+, Descargado/ })).toHaveCount(1);
  await expect(fallidas).toHaveCount(0);
  const [file = ""] = readdirSync(join(folder, "One Piece"));
  expect(file).toMatch(/^\d+\.mp4$/);
  expect(readFileSync(join(folder, "One Piece", file))).toHaveLength(servidor.size);
  expect(servidor.downloads).toBe(1);
  expect(site.requests).toHaveLength(length);
});

test("si MP4Upload ya no tiene el Episodio, y jkanime tampoco, se baja con Voe sin gastar reintentos", async ({
  opened: { animeav1, site, app, window },
  startApi,
}) => {
  const servidor = fakeServidor();
  const player = await startApi(servidor.listener);
  animeav1.result = busqueda(1);
  animeav1.episodio = episodioWith({
    MP4Upload: `${player}/borrado`,
    Voe: `${player}/con-clic`,
  });
  animeav1.anime = onePiece(12);
  const folder = await activateDownloads(app, window);
  await search(window, "one piece");
  await card(window).click();
  await expect(episodios(window)).not.toHaveCount(0);
  await follow(window);
  await expect(window.getByRole("region", { name: "Descargas" })).toContainText("Lo último");
  expect(readdirSync(join(folder, "One Piece"))).toHaveLength(1);
  expect(servidor.downloads).toBe(1);
  expect(animeav1.requests.filter((url) => /^\/media\/[\w-]+\/\d+$/.test(url))).toHaveLength(1);
  // El de Voe no se puede medir: antes de conformarse se mira si jkanime da uno mejor.
  expect(site.requests).toContain("/one-piece/12/");
});

test("si AnimeAV1 no tiene ninguno lo dice, y ofrece jkanime", async ({ opened: { window } }) => {
  await search(window, "one piece");
  await expect(
    window.getByText(
      "AnimeAV1 no tiene ningún Anime con “one piece”. Prueba con menos palabras, o búscalo en jkanime.",
    ),
  ).toBeVisible();
  await expect(window.getByRole("heading", { name: "Puede que esté en jkanime" })).toBeVisible();
  await button(window, "Buscar en jkanime").click();
  await expect(tags(window)).toHaveCount(22);
});

test("se vuelve a los de AnimeAV1 sin buscar otra vez, y el foco no se pierde", async ({
  opened: { animeav1, site, window },
}) => {
  animeav1.result = busqueda();
  await search(window, "one piece");
  await expect(results(window)).toHaveCount(20);
  await button(window, "Buscar en jkanime").click();
  await expect(results(window)).toHaveCount(22);
  // Con la página de AnimeAV1 llena puede haber más: no se sabe si alguno solo está aquí.
  await expect(tags(window)).toHaveCount(0);
  await expect(window.getByText("Son de jkanime.")).toBeFocused();

  await button(window, "Volver a los de AnimeAV1").click();
  await expect(results(window)).toHaveCount(20);
  await expect(heading(window)).toBeFocused();
  expect(animeav1.searches).toHaveLength(1);

  // Una búsqueda nueva empieza en AnimeAV1.
  await button(window, "Buscar en jkanime").click();
  await expect(results(window)).toHaveCount(22);
  await search(window, "one piece");
  await expect(results(window)).toHaveCount(20);
  expect(animeav1.searches).toHaveLength(2);
  expect(site.searches).toHaveLength(2);
});

test("cada Sitio pide su propia verificación, y pasar una no pasa la otra", async ({
  opened: { animeav1, site, app, window, animeav1Url, jkanimeUrl },
}) => {
  animeav1.protected = true;
  site.protected = true;
  animeav1.result = busqueda(3);
  await setFocused(app, true);
  const solve = async (url: string) => {
    const page = await verificationPage(app, url);
    await page.getByText("Verifique que es un ser humano").click();
  };

  await search(window, "one piece");
  await verificationPage(app, animeav1Url);
  // La de jkanime no se pide a la vez.
  await expect(strip(window)).toContainText("AnimeAV1 pide una verificación jkanime también.");
  await expect(window.getByRole("alert", { name: "AnimeAV1 pide una verificación" })).toBeVisible();
  expect(await visibleWindows(app)).toBe(2);
  await solve(animeav1Url);
  await expect(results(window)).toHaveCount(3);
  await expect.poll(() => visibleWindows(app)).toBe(1);
  await expect(strip(window)).toContainText("jkanime pide una verificación");

  await button(window, "Buscar en jkanime").click();
  await button(window, "Pasar verificación").first().click();
  await solve(jkanimeUrl);
  await expect(results(window)).toHaveCount(22);
  await expect(strip(window)).not.toContainText("verificación");

  // Cada uno recuerda la suya.
  await searchInJkanime(window, "one piece");
  await expect(results(window)).toHaveCount(22);
  expect(await visibleWindows(app)).toBe(1);
});

test("se ven las imágenes de los dos Sitios, y de ninguna otra parte", async ({
  opened: { animeav1, window },
}) => {
  const widthOfFirst = () =>
    results(window)
      .first()
      .locator("img")
      .evaluate((image: HTMLImageElement) => [new URL(image.src).host, image.naturalWidth]);
  animeav1.result = busqueda(3);
  await search(window, "one piece");
  await expect.poll(widthOfFirst).toEqual(["cdn.animeav1.com", 1]);
  await button(window, "Buscar en jkanime").click();
  await expect.poll(widthOfFirst).toEqual(["cdn.jkdesa.com", 1]);

  const blocked = await window.evaluate(
    () =>
      new Promise<string>((resolve) => {
        document.addEventListener("securitypolicyviolation", (event) =>
          resolve(`${event.effectiveDirective} ${event.blockedURI}`),
        );
        new Image().src = "https://animeav1.com/otra.jpg";
      }),
  );
  expect(blocked).toBe("img-src https://animeav1.com/otra.jpg");
});
