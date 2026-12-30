import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import type { RequestListener } from "node:http";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";
import { descargasVisiblesMs } from "@rice-anime/shared";
import { activateDownloads, follow, type Opened, panel, test } from "./anime-fixtures.ts";
import { episodioPage } from "./fake-jkanime.ts";
import { fakeServidor } from "./fake-servidor.ts";
import { board, button, casillas, dock } from "./pantalla.ts";

const title = (window: Page) => window.getByRole("heading", { name: "Descargas", exact: true });
const enCurso = (window: Page) => window.getByRole("region", { name: "Descarga en curso" });
const inspected = (window: Page) => board(window).getByRole("status");
const inBoard = (window: Page, name: string) =>
  board(window).getByRole("button", { name, exact: true });

/** Baja One Piece desde ese Episodio, con el primero a la mitad, y abre Descargas. */
async function openHalfway(
  { site, app, window }: Pick<Opened, "site" | "app" | "window">,
  startApi: (listener: RequestListener) => Promise<string>,
  start: number,
) {
  const servidor = fakeServidor();
  const video = Promise.withResolvers<void>();
  servidor.held = video.promise;
  site.episodio = episodioPage({ Mp4upload: `${await startApi(servidor.listener)}/directo` });
  const folder = await activateDownloads(app, window);
  await follow(window, start);
  await button(window, "Ver Descargas").click();
  await expect(enCurso(window)).toContainText("50 %");
  return { servidor, release: video.resolve, files: join(folder, "One Piece") };
}

test("la que está en curso se pausa sola y la cola sigue; al reanudarla sigue donde iba", async ({
  opened,
  startApi,
}) => {
  const { window, api } = opened;
  const { servidor, release, files } = await openHalfway(opened, startApi, 11);
  await expect.poll(() => api.requests).toContain("POST /revision/end");
  const before = api.requests.length;
  await enCurso(window).getByRole("button", { name: "Pausar" }).click();

  await expect(casillas(window)).toHaveText([/^Episodio 11, En pausa/, /^Episodio 12, Bajando/]);
  await expect(board(window)).toContainText("1 en pausa");
  expect(api.requests.slice(before)).toEqual([]);
  release();
  await expect(casillas(window)).toHaveText([/^Episodio 11, En pausa/, /^Episodio 12, Descargado/]);
  await expect(enCurso(window)).toHaveCount(0);

  await casillas(window).first().click();
  await expect(inspected(window)).toHaveText(
    "Episodio 11. En pausa No baja hasta que lo reanudes. Sigue donde iba, si su Servidor de video lo permite.",
  );
  await inBoard(window, "Reanudar").click();
  await expect(casillas(window)).toHaveText([/^Episodio 11, Descargado/, /^Episodio 12/]);
  expect(servidor.starts).toEqual([0, 0, servidor.resumeAt]);
  expect(readdirSync(files)).toEqual(["11.mp4", "12.mp4"]);
});

test("Pausar todo dura al cerrar la app, y ahí Descargar ahora baja solo ese", async ({
  opened,
  startApi,
}) => {
  const { window } = opened;
  const { release, files } = await openHalfway(opened, startApi, 10);
  // Con el teclado: es el mismo botón, y conserva el foco.
  await button(window, "Pausar todo").press("Enter");
  await expect(button(window, "Reanudar todo")).toBeFocused();
  await expect(enCurso(window)).toHaveCount(0);
  await expect(window.getByRole("main")).toContainText("Todo en pausa");
  await expect(board(window)).toContainText("3 en pausa");
  release();

  const reopened = await opened.reopen();
  await expect(dock(reopened)).toContainText("Todo en pausa");
  await expect(dock(reopened)).toContainText("3 en pausa");
  await button(reopened, "Ver Descargas").click();
  await casillas(reopened).nth(1).click();
  // Reanudar uno sería lo mismo que descargarlo ahora.
  await expect(inBoard(reopened, "Reanudar")).toHaveCount(0);
  await inBoard(reopened, "Descargar ahora").click();
  await expect(casillas(reopened)).toHaveText([
    /^Episodio 10, En pausa/,
    /^Episodio 11, Descargado/,
    /^Episodio 12, En pausa/,
  ]);
  expect(readdirSync(files).toSorted()).toEqual(["10.part", "11.mp4"]);

  await button(reopened, "Reanudar todo").click();
  await expect(casillas(reopened)).toHaveText([
    /^Episodio 10, Descargado/,
    /^Episodio 11, Descargado/,
    /^Episodio 12, Descargado/,
  ]);
  await expect(button(reopened, "Pausar todo")).toHaveCount(0);
});

test("Descargar ahora se adelanta: la que estaba en curso vuelve a la cola y sigue donde iba", async ({
  opened,
  startApi,
}) => {
  const { window } = opened;
  const { servidor, release } = await openHalfway(opened, startApi, 10);
  await casillas(window).nth(2).click();
  await expect(inBoard(window, "Pausar")).toBeVisible();
  await inBoard(window, "Descargar ahora").click();
  await expect(casillas(window)).toHaveText([
    /^Episodio 10, En cola/,
    /^Episodio 11, En cola/,
    /^Episodio 12, Bajando/,
  ]);
  await expect(enCurso(window)).toContainText("Episodio 12");
  await expect(window.locator(":focus")).toHaveText(/^Episodio 12\. /);
  release();
  await expect(casillas(window)).toHaveText([
    /^Episodio 10, Descargado/,
    /^Episodio 11, Descargado/,
    /^Episodio 12, Descargado/,
  ]);
  expect(servidor.starts).toEqual([0, 0, servidor.resumeAt, 0]);
});

test("Descargar ahora trae de vuelta una cancelada y la pone la primera", async ({
  opened,
  startApi,
}) => {
  const { window } = opened;
  const { servidor, release } = await openHalfway(opened, startApi, 11);
  await enCurso(window).getByRole("button", { name: "Cancelar" }).click();
  await expect(casillas(window)).toHaveText([/^Episodio 11, Descarga c/, /^Episodio 12, Bajando/]);
  await expect(enCurso(window)).toContainText("50 %");
  await casillas(window).first().click();
  await inBoard(window, "Descargar ahora").click();
  await expect(casillas(window)).toHaveText([/^Episodio 11, Bajando/, /^Episodio 12, En cola/]);
  release();
  await expect(casillas(window)).toHaveText([/^Episodio 11, Desc/, /^Episodio 12, Descargado/]);
  expect(servidor.starts).toEqual([0, 0, servidor.resumeAt, servidor.resumeAt]);
});

test("pulsar el Episodio elegido lo cierra, también con el teclado", async ({
  opened: { site, app, window },
}) => {
  site.heldEpisodio = new Promise(() => {});
  await activateDownloads(app, window);
  await follow(window, 11);
  await button(window, "Ver Descargas").click();
  const last = casillas(window).nth(1);
  for (const press of [() => last.click(), () => last.press("Enter")]) {
    await press();
    await expect(last).toHaveAttribute("aria-pressed", "true");
    await expect(inspected(window)).toContainText("Episodio 12. En cola");
    await press();
    await expect(last).toHaveAttribute("aria-pressed", "false");
    await expect(last).toBeFocused();
    await expect(inspected(window)).toHaveCount(0);
  }
});

test("el título de la que está en curso abre su Detalle, y al volver el foco no se pierde", async ({
  opened,
  startApi,
}) => {
  const { window } = opened;
  const { release } = await openHalfway(opened, startApi, 12);
  const name = enCurso(window).getByRole("button", { name: "One Piece", exact: true });
  const close = panel(window).getByRole("button", { name: "Cerrar" });
  await name.press("Enter");
  await close.click();
  await expect(name).toBeFocused();

  // Termina con el Detalle abierto: ese título ya no está.
  await name.press("Enter");
  await expect(close).toBeVisible();
  release();
  await expect(panel(window)).toContainText("1 descargado");
  await close.click();
  await expect(title(window)).toBeFocused();
});

test("la lista deja de enseñar lo que terminó hace más de 7 días, y su leyenda va arriba a la derecha", async ({
  opened,
  startApi,
}, testInfo) => {
  const { window } = opened;
  const { release, files } = await openHalfway(opened, startApi, 11);
  release();
  await expect(casillas(window)).toHaveText([/^Episodio 11, Desc/, /^Episodio 12, Desc/]);
  const legend = await board(window)
    .getByText(/^Episodio de inicioDescargado$/)
    .boundingBox();
  const list = await board(window).getByRole("list").first().boundingBox();
  if (!legend || !list) throw new Error("No se ven la leyenda o la lista");
  expect(legend.y + legend.height).toBeLessThanOrEqual(list.y);
  expect(Math.round(legend.x + legend.width)).toBe(Math.round(list.x + list.width));

  /** Como si hubieran terminado ese tiempo antes. */
  const userData = testInfo.outputPath("user-data");
  const file = join(
    userData,
    readdirSync(userData).find((one) => /^descargas-(?!a-medias)/.test(one)) ?? "",
  );
  const backdate = async (numbers: number[]) => {
    await opened.reopenApp().then((app) => app.close());
    const all = JSON.parse(readFileSync(file, "utf8")) as { number: number; finishedAt: string }[];
    for (const one of all) {
      if (!numbers.includes(one.number)) continue;
      one.finishedAt = new Date(Date.now() - descargasVisiblesMs - 60_000).toISOString();
    }
    writeFileSync(file, JSON.stringify(all));
    return opened.reopen();
  };
  let reopened = await backdate([11]);
  await button(reopened, "Ver Descargas").click();
  await expect(casillas(reopened)).toHaveText([/^Episodio 12, Descargado/]);

  reopened = await backdate([11, 12]);
  await button(reopened, "Ver Descargas").click();
  await expect(board(reopened)).toContainText("Ninguna Descarga terminó en los últimos 7 días.");
  await expect(casillas(reopened)).toHaveCount(0);
  await expect(reopened.getByRole("main")).not.toContainText("Todavía no hay nada que descargar");
  // El Detalle sigue igual, y los archivos también.
  await button(reopened, "Volver a Estoy viendo").click();
  await reopened
    .getByRole("button", { name: /^One Piece/ })
    .first()
    .click();
  await expect(panel(reopened)).toContainText("En esta PC: 2 descargados");
  expect(readdirSync(files)).toEqual(["11.mp4", "12.mp4"]);
});
