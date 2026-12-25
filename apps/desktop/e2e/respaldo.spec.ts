import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";
import { activateDownloads, card, follow, newFolder, panel, test } from "./anime-fixtures.ts";
import { busqueda, enEmision, episodioWith, onePiece } from "./fake-animeav1.ts";
import { episodioPage } from "./fake-jkanime.ts";
import { fakeServidor, goodVideo } from "./fake-servidor.ts";
import {
  catchNotifications,
  clickNotification,
  notifications,
  setFocused,
  verificationPage,
} from "./fixtures.ts";
import { board, button, casillas, search, teEsperan } from "./pantalla.ts";

// La primera Revisión no se mezcla con lo que se prueba: cada test la deja pasar si la necesita.
test.use({ failingAtOpen: "POST /revision/lock", searchedAtOpen: false });

const inspection = (window: Page) => board(window).getByRole("status");

/** Los archivos del Anime. Ninguno, si su carpeta todavía no existe. */
const filesIn = (folder: string) => {
  const files = join(folder, "One Piece");
  return existsSync(files) ? readdirSync(files) : [];
};

/** Busca One Piece en AnimeAV1 y lo sigue desde ese Episodio. */
async function searchAndFollow(window: Page, start: number) {
  await search(window, "one piece");
  await follow(window, start);
}

test("un Episodio espera la verificación de jkanime mientras otro termina de bajar de AnimeAV1", async ({
  opened: { animeav1, site, app, window, jkanimeUrl },
  startApi,
}) => {
  const servidor = fakeServidor(goodVideo(newFolder("video")));
  const video = Promise.withResolvers<void>();
  servidor.held = video.promise;
  const player = await startApi(servidor.listener);
  animeav1.result = busqueda(1);
  animeav1.anime = onePiece(12);
  animeav1.episodio = episodioWith({ MP4Upload: `${player}/directo` });
  animeav1.otherEpisodios[11] = episodioWith({ MP4Upload: `${player}/borrado` });
  site.protected = true;
  site.episodio = episodioPage({ VOE: `${player}/directo` });
  await catchNotifications(app);
  await setFocused(app, false);
  const folder = await activateDownloads(app, window);
  await searchAndFollow(window, 11);

  await button(window, "Ver Descargas").click();
  await expect(casillas(window)).toHaveText([
    /^Episodio 11, Te espera, Episodio de inicio/,
    /^Episodio 12, Bajando/,
  ]);
  await expect(teEsperan(window)).toContainText("jkanime pide una verificación");
  await expect(teEsperan(window)).toContainText(
    "Pásala una vez y sigue solo. En cada Revisión miramos también si ya salió en AnimeAV1.",
  );
  await expect
    .poll(() => notifications(app))
    .toEqual([
      ["Hay que pasar la verificación de jkanime", "1 Episodio la espera. Lo demás sigue bajando."],
    ]);

  // El que baja termina sin esperarlo.
  video.resolve();
  await expect(casillas(window)).toHaveText([
    /^Episodio 11, Te espera/,
    /^Episodio 12, Descargado/,
  ]);
  await expect(window.getByRole("region", { name: "Fallidas" })).toHaveCount(0);
  const files = join(folder, "One Piece");
  expect(readdirSync(files)).toEqual(["12.mp4"]);
  // A 1080p en AnimeAV1, jkanime no se visita: la única página es la del que espera.
  expect(site.requests.filter((url) => url !== "/favicon.ico")).toEqual(["/one-piece/"]);

  await teEsperan(window).getByRole("button", { name: "Pasar verificación" }).click();
  const verification = await verificationPage(app, jkanimeUrl);
  await verification.getByText("Verifique que es un ser humano").click();
  await expect(casillas(window)).toHaveText([
    /^Episodio 11, Descargado/,
    /^Episodio 12, Descargado/,
  ]);
  await expect(teEsperan(window)).toHaveCount(0);
  // A la misma carpeta, y cada uno dice de dónde salió.
  expect(readdirSync(files)).toEqual(["11.mp4", "12.mp4"]);
  expect(readFileSync(join(files, "11.mp4"))).toHaveLength(servidor.size);
  await casillas(window).first().click();
  await expect(inspection(window)).toContainText("de jkanime con VOE.");
  await casillas(window).last().click();
  await expect(inspection(window)).toContainText("de AnimeAV1 con MP4Upload.");

  // Y lleva a su página en los dos Sitios, con el nombre que tiene en cada uno.
  await app.evaluate(({ shell }) => {
    const urls: string[] = [];
    Object.assign(globalThis, { urls });
    shell.openExternal = async (url) => {
      urls.push(url);
    };
  });
  for (const sitio of ["AnimeAV1", "jkanime"]) {
    await button(window, `Ver el Episodio 12 en ${sitio}, en el navegador`).click();
  }
  await expect
    .poll(() => app.evaluate(() => (globalThis as unknown as { urls: string[] }).urls))
    .toEqual(["https://animeav1.com/media/one-piece/12", "https://jkanime.net/one-piece/12/"]);
});

test("si no está claro cuál es en jkanime no se baja nada, y al elegir la Ficha siguen sus Episodios", async ({
  opened: { animeav1, site, app, window },
  startApi,
}) => {
  const servidor = fakeServidor();
  const player = await startApi(servidor.listener);
  animeav1.result = busqueda(1);
  // En jkanime hay 12, y puede ser otra temporada.
  animeav1.anime = onePiece(15);
  animeav1.episodio = episodioWith({ MP4Upload: `${player}/borrado` });
  site.episodio = episodioPage({ Mp4upload: `${player}/directo` });
  await catchNotifications(app);
  await setFocused(app, false);
  const folder = await activateDownloads(app, window);
  await searchAndFollow(window, 14);

  await button(window, "Ver Descargas").click();
  await expect(
    teEsperan(window).getByRole("heading", { name: "¿Cuál es One Piece en jkanime?" }),
  ).toBeVisible();
  await expect(teEsperan(window)).toContainText(
    "Hay varios parecidos y no queremos bajar otro Anime. Al elegirlo siguen solos sus 2 Episodios.",
  );
  expect(servidor.downloads).toBe(0);
  expect(site.requests).not.toContain("/one-piece/14/");
  const asked = "Elige cuál es One Piece";
  await expect
    .poll(() => notifications(app))
    .toEqual([[asked, "En jkanime hay varios parecidos, y su Episodio 14 espera."]]);

  // Al pulsarla se abre la elección.
  await clickNotification(app, asked);
  const elegir = window.getByRole("dialog", { name: "Elegir la Ficha de jkanime" });
  await expect(
    elegir.getByRole("heading", { name: "¿Cuál es este Anime en jkanime?" }),
  ).toBeVisible();
  await elegir.getByRole("radiogroup").getByRole("radio").first().click();
  await button(window, "Usar esta Ficha").click();
  await window.getByRole("radio", { name: "Episodio 12", exact: true }).click();
  await button(window, "Guardar desde el 12").click();
  await expect(panel(window).getByRole("heading", { name: "Fichas" })).toBeFocused();
  await panel(window).getByRole("button", { name: "Cerrar" }).click();
  await expect(teEsperan(window)).toHaveCount(0);
  await expect.poll(() => filesIn(folder)).toEqual(["12.mp4", "13.mp4", "14.mp4", "15.mp4"]);
});

test("lo que AnimeAV1 lleva 2 días sin publicar lo trae la Revisión de jkanime, y se baja de ahí", async ({
  opened: { animeav1, site, api, app, window },
  startApi,
}) => {
  const servidor = fakeServidor();
  const player = await startApi(servidor.listener);
  // Tocaba hace 3 días.
  Object.assign(animeav1, enEmision(11, 10), { result: busqueda(1) });
  site.episodio = episodioPage({ Mp4upload: `${player}/directo` });
  const folder = await activateDownloads(app, window);
  await search(window, "one piece");
  await card(window).click();
  await button(window, "Estoy viendo").click();
  await button(window, "Solo nuevos").click();
  await button(window, "Seguir desde el 12").click();
  await expect(button(window, "Dejar de ver")).toBeVisible();
  await panel(window).getByRole("button", { name: "Cerrar" }).click();
  expect(site.requests).toEqual([]);

  api.failing = null;
  await button(window, "Revisar ahora").click();
  await expect.poll(() => servidor.downloads).toBe(1);
  await expect.poll(() => filesIn(folder)).toEqual(["12.mp4"]);
  await expect.poll(() => api.requests).toContain("POST /revision/end");

  // El Detalle es el de AnimeAV1, que no lo tiene, y también lo muestra.
  await button(window, "Volver a Estoy viendo").click();
  await window.getByRole("button", { name: /^One Piece Desde el 12/ }).click();
  await expect(panel(window)).toContainText("AnimeAV1");
  await expect(
    panel(window).getByRole("button", { name: /^Episodio 12, Descargado/ }),
  ).toBeVisible();
});

test("si para lo atrasado no está claro cuál es en jkanime, el Detalle lo dice y deja elegirlo", async ({
  opened: { animeav1, api, window },
}) => {
  // En jkanime hay 12, y puede ser otra temporada.
  Object.assign(animeav1, enEmision(8, 10), { result: busqueda(1) });
  await search(window, "one piece");
  await card(window).click();
  await button(window, "Estoy viendo").click();
  await button(window, "Solo nuevos").click();
  await button(window, "Seguir desde el 9").click();
  await expect(button(window, "Dejar de ver")).toBeVisible();
  const notice = panel(window).getByText("AnimeAV1 va atrasado con este Anime");
  await expect(notice).toHaveCount(0);
  await panel(window).getByRole("button", { name: "Cerrar" }).click();

  api.failing = null;
  await button(window, "Revisar ahora").click();
  await expect.poll(() => api.requests).toContain("POST /revision/end");
  await button(window, "One Piece Estoy viendo").click();
  await expect(notice).toBeVisible();
  await expect(panel(window)).toContainText(
    /Esperábamos el Episodio 9 el \d+ \w+( \d+)? y todavía no lo tiene\. Elige cuál es en jkanime y lo buscamos también ahí\./,
  );
  await button(window, "Elegir Ficha").click();
  await expect(
    window.getByRole("heading", { name: "¿Cuál es este Anime en jkanime?" }),
  ).toBeFocused();
});
