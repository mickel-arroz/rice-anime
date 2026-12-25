import { readdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, type Page } from "@playwright/test";
import { minuteMs } from "@rice-anime/shared";
import { episodiosUpTo } from "../src/main/sitios/jkanime/testing.ts";
import {
  activateDownloads,
  card,
  type Opened,
  panel,
  skipToNextCheck,
  test,
} from "./anime-fixtures.ts";
import { busqueda, enEmision, episodioWith, onePiece } from "./fake-animeav1.ts";
import { fakeServidor } from "./fake-servidor.ts";
import {
  focusLater,
  home,
  loginButton,
  openAccountMenu,
  setFocused,
  verificationPage,
} from "./fixtures.ts";
import { board, button, casillas, dock, search, searchInJkanime, strip } from "./pantalla.ts";

// Al abrir la app no hay nada que seguir: sin esto, la primera Revisión terminaría en ese momento
// y la siguiente no tocaría hasta 4 horas después.
test.use({ failingAtOpen: "POST /revision/lock", searchedAtOpen: false });

/** La Revisión hace pausas de 4 segundos: tras los Últimos agregados, y tras el horario. */
const afterPause = { timeout: 15_000 };

const reviseNow = (window: Page) => window.getByRole("button", { name: "Revisar ahora" });
const revising = (window: Page) => window.getByRole("button", { name: "Revisando", exact: true });
const row = (window: Page) => home(window).getByRole("button", { name: /^One Piece/ });

/** Como si la última Revisión hubiera sido ese tiempo antes, con lo que leyó: el reloj de la API no se toca. */
function backdateRevision(ms: number) {
  const db = new DatabaseSync(test.info().outputPath("api.db"));
  db.prepare("update revision set last_completed_at = last_completed_at - ?").run(ms);
  db.prepare("update ficha set revised_at = revised_at - ?").run(ms);
  db.close();
}

/** Sigue One Piece, que tiene 12 Episodios, en AnimeAV1. */
async function follow({ animeav1, window }: Pick<Opened, "animeav1" | "window">) {
  animeav1.result = busqueda(1);
  animeav1.anime = onePiece(12);
  await search(window, "one piece");
  await followFound(window);
}

/** Sigue el One Piece de los resultados. */
async function followFound(window: Page) {
  await card(window).click();
  const button = (name: string) => panel(window).getByRole("button", { name, exact: true });
  await button("Estoy viendo").click();
  await button("Seguir desde el 12").click();
  await expect(button("Dejar de ver")).toBeVisible();
  await button("Cerrar").click();
  await window.getByRole("button", { name: "Volver a Estoy viendo" }).click();
  await expect(row(window)).toContainText("Último conocido: 12");
}

test("al abrir revisa los Animes seguidos, y la lista se pone al día sola", async ({
  opened: { animeav1, site, api, window, reopen },
}) => {
  await follow({ animeav1, window });
  const { promise, resolve } = Promise.withResolvers<void>();
  animeav1.heldAnime = promise;
  animeav1.anime = onePiece(13);
  api.failing = null;

  const reopened = await reopen();
  await expect(strip(reopened)).toHaveText("Revisando AnimeAV1 0 de 1 Anime");
  await expect(row(reopened)).toContainText("Último conocido: 12");
  resolve();

  await expect(row(reopened)).toContainText("Último conocido: 13, ahora", afterPause);
  await expect(strip(reopened)).toHaveText("Revisión terminada La próxima es en 4 h.");
  await expect(reopened.getByText("Última Revisión: Ahora")).toBeVisible();
  // Nadie sigue un Anime que solo esté en jkanime.
  expect(site.requests).toEqual([]);
});

test("si revisa otro Dispositivo lo dice, y este no visita ningún Sitio", async ({
  opened: { animeav1, site, api, window, reopen, otherDispositivo },
}) => {
  await follow({ animeav1, window });
  expect((await otherDispositivo("POST", "/revision/lock")).fichas).toHaveLength(1);
  animeav1.requests = [];
  api.failing = null;

  const reopened = await reopen();

  await expect(strip(reopened)).toHaveText(
    "Otro Dispositivo está revisando Cuando termine verás aquí lo nuevo.",
  );
  await expect(row(reopened)).toBeVisible();
  await expect(reviseNow(reopened)).toBeDisabled();
  await expect(reviseNow(reopened)).toHaveAccessibleDescription("Ya revisa otro Dispositivo");
  expect([...animeav1.requests, ...site.requests]).toEqual([]);
});

test("si la piden los dos y nadie la pasa se cancela, y al pasar la de AnimeAV1 se reintenta sola", async ({
  opened: { animeav1, site, api, app, window, animeav1Url, otherDispositivo },
}) => {
  await follow({ animeav1, window });
  await setFocused(app, false);
  await app.evaluate(({ Notification }) => {
    Notification.prototype.show = () => {};
    // Los 10 minutos que se espera al Usuario, en un segundo. Es una sola espera: al llegar, el
    // temporizador vuelve a ser el de siempre. Mientras tanto, los demás conservan sus argumentos:
    // el `fetch` de Node los usa.
    const { setTimeout } = globalThis;
    const shorter = (run: (...args: unknown[]) => void, ms?: number, ...args: unknown[]) => {
      if (ms !== 600_000) return setTimeout(run, ms, ...args);
      Object.assign(globalThis, { setTimeout });
      return setTimeout(run, 1000, ...args);
    };
    Object.assign(globalThis, { setTimeout: shorter });
  });
  animeav1.protected = true;
  site.protected = true;
  animeav1.anime = onePiece(13);
  api.failing = null;
  const restoreClock = await skipToNextCheck(app);

  await expect(strip(window)).toHaveText(
    "AnimeAV1 pide una verificación jkanime también. Pasa primero esta: con ella casi nunca hace falta la otra.",
    { timeout: 20_000 },
  );
  await restoreClock();
  // Ya no retiene el candado, y la fecha no se movió.
  await expect.poll(() => api.requests, afterPause).toContain("POST /revision/end");
  await expect
    .poll(() => otherDispositivo("GET", "/revision"))
    .toMatchObject({ running: null, lastCompletedAt: null });
  await expect(reviseNow(window)).toBeDisabled();
  await expect(reviseNow(window)).toHaveAccessibleDescription("Antes, pasa la verificación");

  await window.getByRole("button", { name: "Pasar verificación" }).click();
  const verification = await verificationPage(app, animeav1Url);
  await verification.getByText("Verifique que es un ser humano").click();

  await expect(row(window)).toContainText("Último conocido: 13", afterPause);
  await expect
    .poll(() => otherDispositivo("GET", "/revision"))
    .toMatchObject({ running: null, lastCompletedAt: expect.any(String) });
});

test("si no responde ningún Sitio la Revisión se cancela, y lo guardado sigue a la vista", async ({
  opened: { animeav1, site, api, window, reopen, otherDispositivo },
}) => {
  await follow({ animeav1, window });
  animeav1.home = { status: 503, html: "" };
  site.home = { status: 503, html: "" };
  api.failing = null;

  const reopened = await reopen();

  await expect(strip(reopened)).toHaveText(
    "AnimeAV1 y jkanime no responden Lo intentaremos otra vez en unos 15 min. Lo que sigues está guardado.",
    afterPause,
  );
  await expect(row(reopened)).toContainText("Último conocido: 12");
  await expect
    .poll(() => otherDispositivo("GET", "/revision"))
    .toMatchObject({ running: null, lastCompletedAt: null });
});

test("si es jkanime quien la pide, la Revisión se completa, y al pasarla lee lo que faltó", async ({
  opened: { animeav1, site, api, app, window, jkanimeUrl, otherDispositivo },
}) => {
  animeav1.result = busqueda(1);
  await searchInJkanime(window, "one piece");
  await followFound(window);
  await setFocused(app, false);
  await app.evaluate(({ Notification }) => {
    Notification.prototype.show = () => {};
  });
  site.protected = true;
  site.episodios = episodiosUpTo(13);
  api.failing = null;
  const restoreClock = await skipToNextCheck(app);

  await expect(strip(window)).toHaveText(
    "jkanime pide una verificación Hace falta para lo que solo está en jkanime. Lo demás sigue con AnimeAV1.",
    { timeout: 20_000 },
  );
  await restoreClock();
  const completed = await otherDispositivo("GET", "/revision");
  expect(completed).toMatchObject({ running: null, lastCompletedAt: expect.any(String) });
  await expect(window.getByRole("complementary").getByRole("listitem")).toHaveCount(20);
  await expect(row(window)).toContainText("Último conocido: 12");

  await window.getByRole("button", { name: "Pasar verificación" }).click();
  const verification = await verificationPage(app, jkanimeUrl);
  await verification.getByText("Verifique que es un ser humano").click();

  await expect(row(window)).toContainText("Último conocido: 13", afterPause);
  await expect(strip(window)).toHaveText(/^(Revisión terminada|Próxima Revisión en)/);
  // El botón que se pulsó ya no está.
  await expect(revising(window).or(reviseNow(window))).toBeFocused();
  // No fue otra Revisión.
  expect(await otherDispositivo("GET", "/revision")).toMatchObject({
    lastCompletedAt: completed.lastCompletedAt,
  });
});

test("al cerrar la sesión o la app a mitad de una Revisión, suelta el candado", async ({
  opened: { animeav1, api, app, window, reopen, otherDispositivo },
}) => {
  const running = async () => (await otherDispositivo("GET", "/revision")).running;
  await follow({ animeav1, window });
  animeav1.heldAnime = new Promise(() => {});
  api.failing = null;
  const restoreClock = await skipToNextCheck(app);
  await expect.poll(running, { timeout: 20_000 }).toBe("elsewhere");
  await restoreClock();

  // `reopen` cierra la app antes de volver a abrirla. La Revisión empieza otra vez enseguida: lo último
  // que pidió la que se cerró se mira en ese momento.
  const lastRequests: (string | undefined)[] = [];
  app.once("close", () => {
    lastRequests.push(api.requests.findLast((one) => one.startsWith("POST /revision/")));
  });
  const reopened = await reopen();
  expect(lastRequests).toEqual(["POST /revision/end"]);

  await expect(strip(reopened)).toHaveText("Revisando AnimeAV1 0 de 1 Anime");
  await openAccountMenu(reopened);
  await reopened.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(loginButton(reopened)).toBeVisible();
  // Con la sesión cerrada ya no se puede preguntar: se mira lo que pidió la app, y en qué orden.
  const [end, session] = ["POST /revision/end", "DELETE /session"].map((name) =>
    api.requests.lastIndexOf(name),
  );
  expect(end).toBeGreaterThan(0);
  expect(session).toBeGreaterThan(end ?? 0);
});

test("“Revisar ahora” no espera las 4 horas, y al terminar lo nuevo empieza a bajar", async ({
  opened: { animeav1, api, app, window, reopen },
  startApi,
}) => {
  const player = await startApi(fakeServidor().listener);
  animeav1.episodio = episodioWith({ MP4Upload: `${player}/directo` });
  const folder = await activateDownloads(app, window);
  const downloaded = () => readdirSync(join(folder, "One Piece")).sort();
  await follow({ animeav1, window });
  await expect(window.getByRole("region", { name: "Descargas" })).toContainText("Lo último");
  api.failing = null;
  await reviseNow(window).click();
  await expect(strip(window)).toContainText("Revisión terminada", afterPause);
  await expect(reviseNow(window)).toBeDisabled();

  // Media hora después, la app se entera al abrir y no revisa sola.
  backdateRevision(30 * minuteMs);
  const later = await reopen();
  await expect(strip(later)).toHaveText(/^Próxima Revisión en 3 h (29|30) min$/);
  const { promise, resolve } = Promise.withResolvers<void>();
  animeav1.heldAnime = promise;
  // Salió hace una hora: ya no tiene que esperar.
  Object.assign(animeav1, enEmision(13, 1 / 24));
  await reviseNow(later).click();

  await expect(strip(later)).toHaveText("Revisando AnimeAV1 0 de 1 Anime");
  await expect(revising(later)).toBeDisabled();
  await expect(revising(later)).toBeFocused();
  resolve();
  await expect(row(later)).toContainText("Último conocido: 13, ahora", afterPause);
  await expect(strip(later)).toHaveText("Revisión terminada La próxima es en 4 h.");
  await expect(reviseNow(later)).toBeDisabled();
  await expect(reviseNow(later)).toHaveAccessibleDescription(
    /^Podrás revisar desde las \d\d:\d\d$/,
  );
  await expect(reviseNow(later)).toBeFocused();
  // Con la Sincronización de después, sin pulsar nada más.
  await expect.poll(downloaded).toEqual(["12.mp4", "13.mp4"]);
});

test("lo que acaba de salir espera media hora en la cola, y lo dice", async ({
  opened: { animeav1, api, app, window },
  startApi,
}) => {
  const player = await startApi(fakeServidor().listener);
  animeav1.episodio = episodioWith({ MP4Upload: `${player}/directo` });
  const folder = await activateDownloads(app, window);
  await follow({ animeav1, window });
  await expect(dock(window)).toContainText("Lo último");
  Object.assign(animeav1, enEmision(13, 0));
  api.failing = null;
  await reviseNow(window).click();

  await expect(dock(window)).toContainText(
    /Acaba de salir\. Bajará a partir de las \d\d:\d\d/,
    afterPause,
  );
  await expect(dock(window)).toContainText("1 en cola");
  await expect(strip(window)).toContainText("Revisión terminada", afterPause);
  await button(window, "Ver Descargas").click();
  await expect(board(window)).toContainText(
    "Lo que acaba de salir espera 30 minutos, para dar tiempo a que estén todos sus reproductores.",
  );
  await expect(casillas(window)).toHaveText([/^Episodio 12, Descargado/, /^Episodio 13, En cola/]);
  expect(readdirSync(join(folder, "One Piece"))).toEqual(["12.mp4"]);
});

test("si “Revisar ahora” no llega a la API lo dice, y se puede volver a pulsar", async ({
  opened: { animeav1, api, app, window },
}) => {
  await follow({ animeav1, window });
  // Nunca hubo ninguna: solo se sabe que la API falla.
  await reviseNow(window).click();

  await expect(strip(window)).toHaveText(
    "No pudimos empezar la Revisión La API no respondió. Inténtalo de nuevo.",
  );
  await expect(reviseNow(window)).toBeEnabled();
  animeav1.anime = onePiece(13);
  api.failing = null;
  await reviseNow(window).click();
  await expect(row(window)).toContainText("Último conocido: 13", afterPause);

  api.offline = true;
  await focusLater(app);
  await expect(reviseNow(window)).toHaveAccessibleDescription("Sin conexión no se puede revisar");
});
