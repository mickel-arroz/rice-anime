import { join } from "node:path";
import { expect, type Page } from "@playwright/test";
import type { EstadoDeAnime, TipoDeAnime } from "@rice-anime/shared";
import { activateDownloads, type Opened, test } from "./anime-fixtures.ts";
import {
  type Alta,
  conRelacionados,
  encontrados,
  episodioWith,
  paginaDe,
} from "./fake-animeav1.ts";
import { fakeServidor, goodVideo } from "./fake-servidor.ts";
import { setTheme } from "./fixtures.ts";
import { button, dock, search } from "./pantalla.ts";
import { portada } from "./portadas.ts";
import { cards, inicioLeido } from "./seccion-animes-nuevos.ts";

/*
 * Las capturas del README, en `docs/imagenes/`. Los Animes y sus carátulas son inventados: las de verdad
 * tienen dueño.
 */

test.use({ failingAtOpen: "POST /revision/lock", searchedAtOpen: false });

const folder = process.env.PORTADA_DIR ?? join(import.meta.dirname, "../../../docs/imagenes");

interface Seguido extends Omit<Alta, "daysAgo"> {
  start: number;
  last: number;
  tipo: TipoDeAnime;
  estado: EstadoDeAnime;
}
/** Del que se siguió antes al último, que sale primero. */
const seguidos: Seguido[] = [
  {
    ...{ id: 3, slug: "acero-y-ciruelo", title: "Acero y Ciruelo", start: 4, last: 6 },
    ...{ tipo: "series", estado: "airing" },
  },
  {
    ...{ id: 2, slug: "kitsune-express", title: "Kitsune Express: Entregas de Medianoche" },
    ...{ start: 7, last: 8, tipo: "ona", estado: "airing" },
  },
  {
    ...{ id: 1, slug: "faro-de-sal", title: "Faro de Sal", start: 9, last: 12 },
    ...{ tipo: "series", estado: "finished" },
  },
];
const faro = seguidos[2] as Seguido;
const nuevos: Alta[] = [
  "Cero Gravedad",
  "El Sastre de Nubes",
  "La Lintérnaga",
  "Órbita Baja",
  "Cartas desde el Invernadero",
].map((title, index) => ({
  ...{ id: 4 + index, slug: `nuevo-${index}`, title },
  daysAgo: 0.5 + index / 2,
}));
const tiposDeNuevos: TipoDeAnime[] = ["series", "movie", "special", "ona", "series"];

const relacionados = [
  { id: 9, title: "Faro de Sal: Marea Baja", startDate: "2021-04-05", relation: 1, tipo: "OVA" },
  {
    ...{ id: 10, title: "Faro de Sal: La Última Lámpara", startDate: "2025-07-16" },
    ...{ relation: 5, tipo: "Película" },
  },
  {
    ...{ id: 11, title: "Faro de Sal: Segunda Temporada", startDate: "2026-10-04" },
    ...{ relation: 2, tipo: "TV Anime" },
  },
].map((one) => ({ ...one, slug: `faro-${one.id}` }));

/** Los Episodios que ya bajaron antes de la que se queda a la mitad. */
const bajados = 5;

function pagina(anime: Seguido) {
  const { status, html } = paginaDe({ ...anime, daysAgo: 0 }, anime.last);
  return anime.estado === "airing"
    ? { status, html }
    : { status, html: html.replace("status:2,", "status:0,") };
}

/** Otro Dispositivo dejó hecha una Revisión, con esos Animes nuevos y esos Últimos agregados. */
async function revisado({ otherDispositivo }: Opened) {
  await otherDispositivo("POST", "/revision/lock/manual");
  const inicio = inicioLeido(nuevos);
  await otherDispositivo("PUT", "/revision/inicio", {
    ultimos: [...seguidos.map((one) => ({ ...one, number: one.last })), ...inicio.ultimos].map(
      ({ slug, title, number }, index) => ({
        ...{ sitio: "animeav1", slug, title, number },
        imageUrl: `https://cdn.animeav1.com/thumbnails/${index < 3 ? 3 - index : index + 1}.jpg`,
      }),
    ),
    nuevos: inicio.nuevos.map((one, index) => ({ ...one, tipo: tiposDeNuevos[index] })),
  });
  await otherDispositivo("POST", "/revision/end", { result: "completed" });
}

async function seguir(window: Page, { title, start }: Seguido) {
  await search(window, title);
  await button(window, title).click();
  const dialog = window.getByRole("dialog", { name: title });
  await dialog.getByRole("button", { name: "Estoy viendo" }).click();
  await dialog.getByRole("radio", { name: `Episodio ${start}`, exact: true }).click();
  await dialog.getByRole("button", { name: `Seguir desde el ${start}` }).click();
  await expect(dialog.getByRole("button", { name: "Dejar de ver" })).toBeVisible();
  await dialog.getByRole("button", { name: "Cerrar" }).click();
}

/** La carpeta de los tests es muy larga, y dice de quién es la PC. */
const conOtraCarpeta = (window: Page, path: string) =>
  window.evaluate((path) => {
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const text = texts.currentNode as Text;
      if (text.data.includes(path)) text.data = text.data.replace(path, "D:\\Anime");
    }
  }, path);

async function capture(window: Page, name: string, path: string) {
  for (const [theme, suffix] of [["dark", "oscuro"] as const, ["light", "claro"] as const]) {
    await setTheme(window, theme);
    await window.setViewportSize({ width: 1180, height: 760 });
    await window.mouse.move(0, 0);
    // Que se repartan los pétalos.
    await window.waitForTimeout(2500);
    await conOtraCarpeta(window, path);
    await window.screenshot({ path: join(folder, `${name}-${suffix}.png`) });
  }
}

test("portada", async ({ opened, startApi }, testInfo) => {
  const { animeav1, api, reopenApp } = opened;
  const servidor = fakeServidor(goodVideo(testInfo.outputDir));
  const never = new Promise<void>(() => {});
  Object.defineProperty(servidor, "held", {
    get: () => (servidor.downloads > bajados ? never : Promise.resolve()),
  });
  animeav1.episodio = episodioWith({
    MP4Upload: `${await startApi(servidor.listener)}/directo`,
  });
  for (const one of seguidos) {
    animeav1.otherAnimes[one.slug] = pagina(one);
  }
  animeav1.otherAnimes[faro.slug] = conRelacionados(pagina(faro), "2024-01-10", relacionados);
  animeav1.result = encontrados([
    ...seguidos.map((one) => ({ ...one, tipo: "TV Anime" })),
    ...relacionados,
  ]);
  await revisado(opened);
  api.failing = null;
  const app = await reopenApp();
  const window = await app.firstWindow();
  await window.route(/^https:\/\/cdn\.animeav1\.com\//, (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: portada(Number(/(\d+)\.jpg$/.exec(route.request().url())?.[1])),
    }),
  );
  await window.reload();
  await expect(cards(window)).toHaveCount(nuevos.length);
  const path = await activateDownloads(app, window);
  for (const one of seguidos) await seguir(window, one);
  await button(window, "rice-anime, ir a Estoy viendo").click();
  await expect.poll(() => servidor.downloads, { timeout: 45_000 }).toBe(bajados + 1);
  await expect(dock(window)).toContainText("%");
  await capture(window, "inicio", path);

  await button(window, "Ver Descargas").click();
  await expect(window.getByRole("heading", { name: "Descargas", exact: true })).toBeVisible();
  await capture(window, "descargas", path);
  await button(window, "Volver a Estoy viendo").click();

  await window.getByRole("button", { name: /^Faro de Sal (Finalizado|En emisión)/ }).click();
  const region = window.getByRole("region", { name: "Relacionados" });
  await expect(region).toContainText("Película");
  await window
    .getByRole("heading", { name: "Fichas" })
    .evaluate((title) => title.scrollIntoView({ block: "start" }));
  await capture(window, "detalle", path);
});
