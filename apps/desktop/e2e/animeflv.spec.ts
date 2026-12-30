import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect } from "@playwright/test";
import type { SitioId } from "@rice-anime/shared";
import {
  activateDownloads,
  card,
  casilla,
  newFolder,
  type Opened,
  panel,
  readElsewhere,
  test,
} from "./anime-fixtures.ts";
import { busqueda, onePiece } from "./fake-animeav1.ts";
import { busquedaEnFlv, episodioEnFlv, onePieceEnFlv } from "./fake-animeflv.ts";
import { fakeServidor, goodVideo } from "./fake-servidor.ts";
import { focusLater } from "./fixtures.ts";
import {
  button,
  cardOf,
  otrosSitios,
  recorrido,
  results,
  search,
  sitioQueSeVe,
  strip,
} from "./pantalla.ts";

/* AnimeFLV entre AnimeAV1 y jkanime, como en la lista de verdad. */

const losTres: readonly SitioId[] = ["animeav1", "animeflv", "jkanime"];
test.use({ failingAtOpen: "POST /revision/lock", searchedAtOpen: false, activos: losTres });

const down = { status: 503, html: "" };

function tenerEnFlv({ animeflv }: Opened, last: number) {
  animeflv.result = busquedaEnFlv();
  animeflv.animes = { "one-piece": onePieceEnFlv(last) };
}

test("el buscador pasa por los tres, por orden", async ({ opened }) => {
  const { animeflv, site, window } = opened;
  tenerEnFlv(opened, 3);

  await search(window, "one piece");
  await expect(recorrido(window)).toHaveCount(3);
  expect(animeflv.requests).toEqual([]);
  await otrosSitios(window).click();
  await expect(results(window)).toHaveCount(1);
  await expect(sitioQueSeVe(window)).toContainText("AnimeFLV");
  expect(site.requests).toEqual([]);
  // La app deja pasar sus carátulas.
  await expect(results(window).locator("img")).toHaveJSProperty("naturalWidth", 1);

  // De ahí se abre su Detalle, con todos sus Episodios.
  await card(window).click();
  await expect(casilla(window, 3)).toBeVisible();
  await expect(panel(window).getByRole("region", { name: "Fichas" })).toContainText("AnimeFLV");
  await button(window, "Cerrar").click();

  await otrosSitios(window).click();
  await expect(results(window)).toHaveCount(22);
  await expect(sitioQueSeVe(window)).toContainText("jkanime");
});

test("con AnimeAV1 caído se busca y se descarga en AnimeFLV, sin pasar por jkanime", async ({
  opened,
  startApi,
}) => {
  const { app, window, animeav1, animeflv, site, otherDispositivo } = opened;
  tenerEnFlv(opened, 2);
  Object.assign(animeav1, { home: down, result: down, anime: down, episodio: down });
  await search(window, "one piece");
  await expect(sitioQueSeVe(window)).toContainText("AnimeFLV");
  await expect(strip(window)).toContainText("AnimeAV1 no responde: usamos AnimeFLV");
  await button(window, "Volver a Estoy viendo").click();

  const folder = await activateDownloads(app, window);
  const servidor = fakeServidor(goodVideo(newFolder("video")));
  animeflv.episodio = episodioEnFlv(2, `${await startApi(servidor.listener)}/directo`);
  await readElsewhere(opened, {
    ...{ sitio: "animeflv", slug: "one-piece", title: "One Piece" },
    episodios: [{ number: 1 }, { number: 2 }],
  });
  await otherDispositivo("PUT", "/seguimientos/animeflv/one-piece", { startEpisodio: 2 });
  await focusLater(app);

  await expect
    .poll(() => existsSync(join(folder, "One Piece", "02.mp4")), { timeout: 30_000 })
    .toBe(true);
  expect(animeflv.requests).toContain("/ver/one-piece-2/");
  expect(site.requests).toEqual([]);
});

test("al apagar AnimeFLV no se le nombra ni se le visita, y lo suyo sigue en AnimeAV1", async ({
  opened,
}) => {
  const { app, window, animeav1, animeflv, deploy, otherDispositivo } = opened;
  tenerEnFlv(opened, 2);
  Object.assign(animeav1, { result: busqueda(1), anime: onePiece(2) });
  for (const sitio of ["animeav1", "animeflv"] as const) {
    await readElsewhere(opened, {
      ...{ sitio, slug: "one-piece", title: "One Piece" },
      episodios: [{ number: 1 }, { number: 2 }],
    });
  }
  await otherDispositivo("PUT", "/seguimientos/animeflv/one-piece", { startEpisodio: 1 });
  await otherDispositivo("PUT", "/emparejamientos/animeflv/one-piece/animeav1", {
    ...{ found: "one", slug: "one-piece" },
  });
  await focusLater(app);
  await expect(cardOf(window, "One Piece")).toHaveCount(1);

  await deploy(["animeav1", "jkanime"]);
  await focusLater(app);
  await search(window, "one piece");
  await expect(recorrido(window)).toHaveCount(2);
  const { length } = animeflv.requests;
  await button(window, "Volver a Estoy viendo").click();
  await cardOf(window, "One Piece").click();
  await expect(casilla(window, 2)).toBeVisible();
  await expect(window.locator("body")).not.toContainText("AnimeFLV");
  expect(animeflv.requests).toHaveLength(length);
});
