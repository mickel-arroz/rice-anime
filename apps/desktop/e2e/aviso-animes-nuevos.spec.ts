import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type ElectronApplication, expect, type Page } from "@playwright/test";
import { hourMs } from "@rice-anime/shared";
import type { DesktopApi } from "../src/shared/ipc.ts";
import { backdateRevision, type Opened, skipToNextCheck, test } from "./anime-fixtures.ts";
import { type AnimeAgregado, busqueda } from "./fake-animeav1.ts";
import { fakeApi } from "./fake-api.ts";
import {
  catchNotifications,
  clickNotification,
  closeWindow,
  home,
  mainWindow,
  notifications,
  openAccountMenu,
  setFocused,
  visibleWindows,
} from "./fixtures.ts";
import { button, results, search } from "./pantalla.ts";
import { agregar, cards, nombres, seccion } from "./seccion-animes-nuevos.ts";

// La primera Revisión espera a que AnimeAV1 tenga lo que dice cada test.
test.use({ failingAtOpen: "POST /revision/lock", searchedAtOpen: false });
// Cada uno espera varias Revisiones, y la app mira si toca una cada 10 segundos.
test.describe.configure({ timeout: 180_000 });

const fila = (window: Page) => window.getByRole("list", { name: "Animes nuevos" });
const ajustes = (window: Page) => window.getByRole("dialog", { name: "Ajustes" });
const interruptor = (window: Page) =>
  ajustes(window).getByRole("switch", { name: "Avisar de Animes nuevos" });

const sastre = { id: 9002, slug: "sastre-de-nubes", title: "El Sastre de Nubes", daysAgo: 3 };
const gravedad = { id: 9001, slug: "cero-gravedad", title: "Cero Gravedad", daysAgo: 1 };
const orbita = { id: 9006, slug: "orbita-baja", title: "Órbita Baja", daysAgo: 0.5 };
const farero = { id: 9003, slug: "farero", title: "El Farero", daysAgo: 0.2 };

/**
 * La app recién abierta ya sabe cuándo fue la última Revisión: solo así nota que otro hizo una posterior. Si
 * comprobara si toca después de atrasarla, la haría ella, y la API se la negaría al otro.
 */
const sabeDeAlguna = (window: Page) => expect(window.getByText(/^Última Revisión: /)).toBeVisible();

/** Cómo va la Revisión, según la app. */
const revisionOf = async (app: ElectronApplication) =>
  (await app.firstWindow()).evaluate(() =>
    (globalThis as unknown as { riceAnime: DesktopApi }).riceAnime.getRevision(),
  );

/**
 * Las Revisiones de un test: cada una es 4 horas y media después de la anterior en la app, y para la API la
 * anterior fue hace 5.
 */
function revisiones(opened: Opened) {
  const { api, otherDispositivo } = opened;
  const requests = (name: string) => api.requests.filter((one) => one === name).length;
  /** En esa instancia de la app. Al reabrirla, su reloj está en hora. */
  let current: ElectronApplication | undefined;
  let count = 0;
  const later = (app: ElectronApplication) => {
    count = app === current ? count + 1 : 1;
    current = app;
    return skipToNextCheck(app, 17 * count);
  };
  return {
    /** La app hace una, con esos Animes recién añadidos y un Episodio en cada uno. */
    async aqui(app: ElectronApplication, animes: AnimeAgregado[]) {
      agregar(
        opened,
        animes.map((anime) => [anime, 1]),
      );
      backdateRevision(5 * hourMs);
      const ended = requests("POST /revision/end");
      api.failing = null;
      const restoreClock = await later(app);
      await expect.poll(() => requests("POST /revision/end"), { timeout: 60_000 }).toBe(ended + 1);
      await expect.poll(() => revisionOf(app)).toMatchObject({ running: null });
      await restoreClock();
    },
    /** La hizo otro Dispositivo, y la app se entera cuando le toca comprobar. Antes tiene que saber de alguna. */
    async enOtro(
      app: ElectronApplication,
      animes: AnimeAgregado[],
      /** Lo que hace después, antes de que la app se entere. */
      then = async () => {},
    ) {
      backdateRevision(5 * hourMs);
      await otherDispositivo("POST", "/revision/lock");
      const list = animes.map(({ id, slug, title, daysAgo }) => ({
        ...{ sitio: "animeav1", slug, title },
        imageUrl: `https://cdn.animeav1.com/covers/${id}.jpg`,
        addedAt: new Date(Date.now() - daysAgo * 24 * hourMs).toISOString(),
      }));
      await otherDispositivo("PUT", "/revision/ultimos-agregados", {
        ultimos: list.map(({ sitio, slug, title }) => ({
          ...{ sitio, slug, title },
          ...{ number: 1, imageUrl: null },
        })),
        nuevos: list,
      });
      await otherDispositivo("POST", "/revision/end", { result: "completed" });
      await then();
      const [asked, known] = [requests("POST /revision/lock"), await revisionOf(app)];
      const restoreClock = await later(app);
      await expect.poll(() => requests("POST /revision/lock")).toBeGreaterThan(asked);
      // Si no, la siguiente que haga el otro Dispositivo podría llegarle a la app junto con esta.
      await expect.poll(() => revisionOf(app)).not.toEqual(known);
      const lastOf = (name: string) => api.requests.lastIndexOf(name);
      await expect
        .poll(() => lastOf("GET /animes-nuevos") > lastOf("POST /revision/lock"))
        .toBe(true);
      await restoreClock();
    },
  };
}

test("en la bandeja avisa una vez por Revisión, y pulsarlo deja el Inicio en “Estoy viendo” aunque hubiera algo abierto", async ({
  opened,
}) => {
  const { app, window, reopenApp, animeav1 } = opened;
  const revisar = revisiones(opened);
  await catchNotifications(app);
  await setFocused(app, false);
  // La primera vez en esta PC: ya estaba.
  await revisar.aqui(app, [sastre]);
  await expect(nombres(window)).toHaveText([sastre.title]);

  animeav1.result = busqueda(1);
  await search(window, "one piece");
  await expect(results(window)).toHaveCount(1);
  await results(window).getByRole("button").first().click();
  await expect(window.getByRole("dialog", { name: "One Piece" })).toBeVisible();
  await closeWindow(app);
  await expect.poll(() => visibleWindows(app)).toBe(0);

  await revisar.aqui(app, [gravedad, sastre]);
  await expect
    .poll(() => notifications(app))
    .toEqual([
      ["rice-anime sigue abierta", expect.any(String)],
      ["Anime nuevo", gravedad.title],
    ]);

  await clickNotification(app, "Anime nuevo");
  await expect.poll(() => visibleWindows(app)).toBe(1);
  await expect(window.getByRole("dialog")).toHaveCount(0);
  await expect(home(window)).toBeVisible();
  await expect(window.getByRole("searchbox")).toHaveValue("");
  await expect(nombres(window)).toHaveText([gravedad.title, sastre.title]);

  // Reabierta como la arranca el sistema, los conoce. Su ventana todavía no la abrió nadie.
  const reopened = await reopenApp({ isHiddenStart: true });
  await catchNotifications(reopened);
  await expect(cards(await reopened.firstWindow())).toHaveCount(2);
  await sabeDeAlguna(await reopened.firstWindow());
  await revisar.enOtro(reopened, [farero, orbita]);
  await expect
    .poll(() => notifications(reopened))
    .toEqual([["2 Animes nuevos", `${farero.title} y ${orbita.title}`]]);
  expect(await visibleWindows(reopened)).toBe(0);
  await clickNotification(reopened, "2 Animes nuevos");
  await expect.poll(() => visibleWindows(reopened)).toBe(1);
  await expect(seccion(await reopened.firstWindow())).toBeVisible();
});

test("al pulsarlo se cierran Ajustes y el Detalle, y la página y la fila vuelven al principio", async ({
  opened,
}) => {
  const { app, window } = opened;
  const revisar = revisiones(opened);
  await catchNotifications(app);
  await setFocused(app, false);
  const varios = Array.from({ length: 6 }, (_, index) => ({
    ...{ id: 9100 + index, slug: `nuevo-${index}`, title: `Nuevo ${index}` },
    daysAgo: 2 + index / 10,
  }));
  await revisar.aqui(app, varios);
  await expect(cards(window)).toHaveCount(6);
  await revisar.enOtro(app, [gravedad]);
  await expect.poll(() => notifications(app)).toEqual([["Anime nuevo", gravedad.title]]);

  await (await mainWindow(app)).evaluate((own) => own.setContentSize(900, 420));
  await fila(window).evaluate((row) => row.scrollTo({ left: 600 }));
  await cards(window).nth(3).getByRole("button").first().click();
  await expect(window.getByRole("dialog", { name: "Nuevo 2" })).toBeVisible();
  await window.evaluate(() => scrollTo(0, 200));
  await clickNotification(app, "Anime nuevo");
  await expect(window.getByRole("dialog")).toHaveCount(0);
  expect(await window.evaluate(() => scrollY)).toBe(0);
  expect(await fila(window).evaluate((row) => row.scrollLeft)).toBe(0);

  await openAccountMenu(window);
  await button(window, "Ajustes").click();
  await expect(ajustes(window)).toBeVisible();
  await clickNotification(app, "Anime nuevo");
  await expect(ajustes(window)).toHaveCount(0);

  await openAccountMenu(window);
  await button(window, "Dispositivos").click();
  await expect(seccion(window)).toHaveCount(0);
  await clickNotification(app, "Anime nuevo");
  await expect(seccion(window)).toBeVisible();
});

test("en primer plano no avisa, y los que se vieron ahí no se avisan después", async ({
  opened,
}) => {
  const { app, window } = opened;
  const revisar = revisiones(opened);
  await catchNotifications(app);
  await revisar.aqui(app, [sastre]);
  await setFocused(app, true);
  await revisar.enOtro(app, [gravedad]);
  await expect(nombres(window)).toHaveText([gravedad.title, sastre.title]);

  await setFocused(app, false);
  await revisar.enOtro(app, [orbita]);
  await expect.poll(() => notifications(app)).toEqual([["Anime nuevo", orbita.title]]);
});

test("no avisa de los que se descartaron en otro Dispositivo, tampoco si allí se deshizo", async ({
  opened,
}) => {
  const { app, window, otherDispositivo } = opened;
  const revisar = revisiones(opened);
  await catchNotifications(app);
  await setFocused(app, false);
  await revisar.aqui(app, [sastre]);
  /** Antes de que esta PC sepa que existen. */
  const descartar = async ({ slug }: AnimeAgregado, isDiscarded: boolean) =>
    otherDispositivo("PUT", "/animes-nuevos/descartes", {
      ...{ fichas: [{ sitio: "animeav1", slug }], isDiscarded },
    });
  await revisar.enOtro(app, [orbita, gravedad, farero], async () => {
    await descartar(orbita, true);
    await descartar(gravedad, true);
    await descartar(gravedad, false);
  });

  await expect(cards(window)).toHaveCount(3);
  await expect.poll(() => notifications(app)).toEqual([["Anime nuevo", farero.title]]);
  await expect(button(window, orbita.title)).toHaveCount(0);
});

test("se apaga en Ajustes, sin carpeta ni conexión, y al encenderlo no avisa de los que llegaron", async ({
  opened,
}) => {
  const { api, app, window, reopenApp } = opened;
  const revisar = revisiones(opened);
  await revisar.aqui(app, [sastre]);
  api.offline = true;
  const openAjustes = async (window: Page) => {
    await openAccountMenu(window);
    await button(window, "Ajustes").click();
  };
  await openAjustes(window);
  await expect(ajustes(window)).toContainText("Sin elegir");
  await expect(interruptor(window)).toBeChecked();
  await expect(ajustes(window)).toContainText(
    "Cuando salga alguno y la app esté en segundo plano, te lo dice una notificación. Solo vale para esta PC.",
  );
  await interruptor(window).click();
  await expect(interruptor(window)).not.toBeChecked();
  await expect(interruptor(window)).toBeFocused();
  await expect(ajustes(window)).toContainText(
    "Los sigues viendo en el Inicio. Si lo activas, avisará de los que salgan desde ese momento.",
  );
  api.offline = false;

  const reopened = await reopenApp({ isHiddenStart: true });
  const hidden = await reopened.firstWindow();
  await catchNotifications(reopened);
  await expect(home(hidden)).toBeVisible();
  await sabeDeAlguna(hidden);
  await revisar.enOtro(reopened, [gravedad]);
  await expect(nombres(hidden)).toHaveText([gravedad.title, sastre.title]);

  await openAjustes(hidden);
  await expect(interruptor(hidden)).not.toBeChecked();
  await interruptor(hidden).click();
  await expect(interruptor(hidden)).toBeChecked();
  await revisar.enOtro(reopened, [gravedad]);
  await revisar.enOtro(reopened, [orbita]);
  await expect.poll(() => notifications(reopened)).toEqual([["Anime nuevo", orbita.title]]);
});

test("los ajustes que dejó F6 en la computadora se conservan", async ({
  openApp,
  startApi,
}, testInfo) => {
  const folder = testInfo.outputPath("Anime");
  mkdirSync(folder);
  // Tal como los escribe F6 (`feat/f6-multisitio`).
  const deF6 = {
    "theme.json": '{"theme":"light"}',
    "carpeta-raiz.json": JSON.stringify({ path: folder }),
    "bandeja.json": '{"stillOpen":true,"noTray":true}',
    "dispositivo.json": '{"id":"7f3b1c52-9d0e-4c57-8a44-2f6f0f1f7a21","usuarios":{}}',
  };
  const data = testInfo.outputPath("user-data");
  mkdirSync(data);
  for (const [name, content] of Object.entries(deF6)) writeFileSync(join(data, name), content);

  const app = await openApp(await startApi(fakeApi().listener), { sessionToken: "t" });
  const window = await app.firstWindow();
  await catchNotifications(app);
  await expect(home(window)).toBeVisible();
  expect(await window.evaluate(() => matchMedia("(prefers-color-scheme: light)").matches)).toBe(
    true,
  );
  await openAccountMenu(window);
  await button(window, "Ajustes").click();
  await expect(ajustes(window)).toContainText(folder);
  await expect(interruptor(window)).toBeChecked();
  await interruptor(window).click();
  await expect(interruptor(window)).not.toBeChecked();

  // Ya se le había dicho que sigue en la bandeja.
  await closeWindow(app);
  await expect.poll(() => visibleWindows(app)).toBe(0);
  expect(await notifications(app)).toEqual([]);
  for (const [name, content] of Object.entries(deF6)) {
    expect(readFileSync(join(data, name), "utf8"), name).toBe(content);
  }
});
