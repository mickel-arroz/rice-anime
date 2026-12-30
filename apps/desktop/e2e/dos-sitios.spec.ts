import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";
import { activateDownloads, card, episodios, newFolder, panel, test } from "./anime-fixtures.ts";
import { textosQueNoSeLeen } from "./contraste.ts";
import {
  busqueda,
  conRelacionados,
  dubbedEpisodio,
  episodioWith,
  onePiece,
} from "./fake-animeav1.ts";
import { fakeServidor, goodVideo } from "./fake-servidor.ts";
import { home, setFocused, setTheme, verificationPage, visibleWindows } from "./fixtures.ts";
import {
  boxOf,
  button,
  otrosSitios,
  recorrido,
  results,
  search,
  sitioQueSeVe,
  viewSitio,
} from "./pantalla.ts";

test.use({ searchedAtOpen: false });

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
  await expect(recorrido(window)).toHaveText(["AnimeAV1 3 resultados", "jkanime sin mirar"]);

  await card(window).click();
  await expect(episodios(window)).not.toHaveCount(0);
  await follow(window);
  expect(animeav1.searches).toEqual(["one piece"]);
  expect(animeav1.requests).toContain("/media/one-piece");
  expect(site.requests).toEqual([]);

  await otrosSitios(window).click();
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

test("si AnimeAV1 no tiene ninguno lo dice, no sigue solo y ofrece los otros", async ({
  opened: { site, window },
}) => {
  await search(window, "one piece");
  await expect(
    window.getByText("AnimeAV1 no tiene ningún Anime con “one piece”. Prueba con menos palabras."),
  ).toBeVisible();
  await expect(recorrido(window)).toHaveText(["AnimeAV1 ninguno", "jkanime sin mirar"]);
  await expect(window.getByRole("main")).not.toContainText("verificación");
  expect(site.requests).toEqual([]);
  await otrosSitios(window).click();
  await expect(tags(window)).toHaveCount(22);
  await expect(recorrido(window)).toHaveText(["AnimeAV1 ninguno", "jkanime 22 resultados"]);
  // AnimeAV1 no tiene resultados a los que volver.
  await expect(recorrido(window).getByRole("button")).toHaveCount(1);
  await expect(otrosSitios(window)).toHaveCount(0);
});

test("se vuelve a los de AnimeAV1 sin buscar otra vez, y el foco no se pierde", async ({
  opened: { animeav1, site, window },
}) => {
  animeav1.result = busqueda();
  await search(window, "one piece");
  await expect(results(window)).toHaveCount(20);
  await otrosSitios(window).click();
  await expect(results(window)).toHaveCount(22);
  // Con la página de AnimeAV1 llena puede haber más: no se sabe si alguno solo está aquí.
  await expect(tags(window)).toHaveCount(0);
  await expect(sitioQueSeVe(window)).toHaveText("jkanime 22 resultados");
  await expect(sitioQueSeVe(window)).toBeFocused();
  await expect(
    window.getByText("Búsqueda terminada. Ves los resultados de jkanime."),
  ).toBeAttached();

  // Con el teclado, hacia atrás.
  await window.keyboard.press("Shift+Tab");
  await window.keyboard.press("Enter");
  await expect(results(window)).toHaveCount(20);
  await expect(sitioQueSeVe(window)).toHaveText("AnimeAV1 20+ resultados");
  await expect(sitioQueSeVe(window)).toBeFocused();
  await viewSitio(window, "jkanime");
  await expect(results(window)).toHaveCount(22);
  expect(animeav1.searches).toHaveLength(1);

  // Una búsqueda nueva empieza en AnimeAV1.
  await search(window, "one piece");
  await expect(results(window)).toHaveCount(20);
  expect(animeav1.searches).toHaveLength(2);
  expect(site.searches).toHaveLength(1);
});

test("si la piden los dos, el buscador solo ofrece pasar la de jkanime, y al pasarla sigue solo", async ({
  opened: { animeav1, site, app, window, jkanimeUrl },
}) => {
  animeav1.protected = true;
  site.protected = true;
  animeav1.result = busqueda(3);
  await setFocused(app, true);

  await search(window, "one piece");
  const verification = await verificationPage(app, jkanimeUrl);
  await expect(window.getByRole("alert", { name: "jkanime pide una verificación" })).toBeVisible();
  await expect(recorrido(window)).toHaveText(["AnimeAV1 no responde", "jkanime pide verificación"]);
  // La de AnimeAV1, que es libre, no se abre.
  expect(await visibleWindows(app)).toBe(2);
  const inMain = window.getByRole("main").getByRole("button", { name: "Pasar verificación" });
  await expect(inMain).toHaveCount(1);

  await verification.getByText("Verifique que es un ser humano").click();
  await expect(results(window)).toHaveCount(22);
  await expect.poll(() => visibleWindows(app)).toBe(1);

  // Recuerda la suya.
  await search(window, "one piece");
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
  await otrosSitios(window).click();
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

/** Cabe a lo ancho, con botones que se pueden pulsar, y se lee en los dos temas. */
async function expectSeUsa(window: Page) {
  for (const width of [1100, 520, 340]) {
    await window.setViewportSize({ width, height: 720 });
    const box = window.getByRole("list", { name: "Sitios, por orden" }).locator("..");
    expect(await box.evaluate((one) => one.scrollWidth <= one.clientWidth)).toBe(true);
    expect(
      await window.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBe(true);
    for (const one of await box.getByRole("button").all()) {
      expect((await boxOf(one)).height).toBeGreaterThanOrEqual(44);
    }
  }
  for (const theme of ["light", "dark"] as const) {
    await setTheme(window, theme);
    expect(await textosQueNoSeLeen(window)).toEqual([]);
  }
}

test("el recorrido se usa en ventana estrecha y en los dos temas", async ({
  opened: { animeav1, window },
}) => {
  animeav1.result = busqueda(3);
  await search(window, "one piece");
  await expect(otrosSitios(window)).toBeEnabled();
  await expectSeUsa(window);
  await otrosSitios(window).click();
  await expect(results(window)).toHaveCount(22);
  await expectSeUsa(window);
});

test.describe("con un solo Sitio activo", () => {
  test.use({ activos: ["animeav1"] });

  test("no se ofrecen otros, ni se nombran", async ({ opened: { animeav1, site, window } }) => {
    await search(window, "one piece");
    await expect(
      window.getByText(
        "AnimeAV1 no tiene ningún Anime con “one piece”. Prueba con menos palabras.",
      ),
    ).toBeVisible();
    await expect(recorrido(window)).toHaveText(["AnimeAV1 ninguno"]);
    await expect(otrosSitios(window)).toHaveCount(0);

    animeav1.result = busqueda(3);
    await search(window, "one piece");
    await expect(results(window)).toHaveCount(3);
    await expect(recorrido(window)).toHaveText(["AnimeAV1 3 resultados"]);
    await expect(otrosSitios(window)).toHaveCount(0);
    expect(site.requests).toEqual([]);
    await expectSeUsa(window);
  });
});
