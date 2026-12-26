import { expect, type Page } from "@playwright/test";
import { type Opened, skipToNextCheck, test } from "./anime-fixtures.ts";
import { busqueda, onePiece, paginaDe } from "./fake-animeav1.ts";
import { focusLater, openAccountMenu } from "./fixtures.ts";
import { button, dock, results, search } from "./pantalla.ts";
import {
  cards,
  deshacer,
  noMeInteresa,
  nombres,
  revisarEnOtro,
  seccion,
  titulos,
} from "./seccion-animes-nuevos.ts";

// La primera Revisión la hace otro Dispositivo, con los Animes nuevos de cada test.
test.use({ failingAtOpen: "POST /revision/lock", searchedAtOpen: false });

const descartes = "PUT /animes-nuevos/descartes";

// En el orden de su slug: su primer Episodio sale a la vez en todos.
const gravedad = { id: 9001, slug: "a-cero-gravedad", title: "Cero Gravedad", daysAgo: 1 };
const sastre = { id: 9002, slug: "b-sastre", title: "El Sastre de Nubes", daysAgo: 1 };
const farero = {
  ...{ id: 9003, slug: "c-farero", daysAgo: 1 },
  title: "Reencarné como el farero más débil del reino, ".repeat(5).trim(),
};
const piece = { id: 9004, slug: "one-piece", title: "One Piece", daysAgo: 1 };

/** La app, con esos Animes nuevos y nada bajo el ratón. */
async function abrir(opened: Opened, animes: (typeof gravedad)[]) {
  const { animeav1, api, reopenApp } = opened;
  for (const anime of animes) animeav1.otherAnimes[anime.slug] = paginaDe(anime, 1);
  await revisarEnOtro(opened, animes);
  api.failing = null;
  const app = await reopenApp();
  const window = await app.firstWindow();
  await expect(cards(window)).toHaveCount(animes.length);
  // Solo importa el plazo de la oferta: así no hay que esperarlo.
  await window.clock.install();
  return { app, window };
}

const soltar = (window: Page) => window.mouse.move(0, 0);
/** Los que ve otro Dispositivo del Usuario. */
const enOtro = async ({ otherDispositivo }: Opened) =>
  ((await otherDispositivo("GET", "/animes-nuevos")) as { title: string }[]).map(
    ({ title }) => title,
  );
/** Pasa ese tiempo, y lo que tenía que pasar en él. */
const pasar = async (window: Page, seconds: number) => {
  await window.clock.fastForward(seconds * 1000);
  // Lo que quede por pintar.
  await window.waitForTimeout(100);
};

test("“No me interesa” deja su hueco en el momento, y “Deshacer” devuelve la card a su sitio", async ({
  opened,
}) => {
  const { api } = opened;
  const { window } = await abrir(opened, [gravedad, sastre, farero]);
  const left = (await cards(window).last().boundingBox())?.x;

  // La API todavía no contestó.
  await noMeInteresa(window, sastre.title).click();
  await expect(cards(window).nth(1)).toHaveText(`Quitaste ${sastre.title}Deshacer`);
  await expect(cards(window)).toHaveCount(3);
  expect((await cards(window).last().boundingBox())?.x).toBe(left);
  await expect(deshacer(window, sastre.title)).toBeFocused();
  await expect.poll(() => enOtro(opened)).toEqual([gravedad.title, farero.title]);

  await deshacer(window, sastre.title).click();
  await expect(nombres(window)).toHaveText([gravedad.title, sastre.title, farero.title]);
  await expect(noMeInteresa(window, sastre.title)).toBeFocused();
  await expect.poll(() => enOtro(opened)).toEqual([gravedad.title, sastre.title, farero.title]);

  // Los dos seguidos, sin esperar: llegan en orden.
  api.requests.length = 0;
  await noMeInteresa(window, gravedad.title).click();
  await deshacer(window, gravedad.title).click();
  await expect(titulos(window)).toHaveCount(3);
  await expect.poll(() => api.requests.filter((one) => one === descartes)).toHaveLength(2);
  await expect.poll(() => enOtro(opened)).toHaveLength(3);

  // Uno de nombre muy largo no agranda el hueco.
  await noMeInteresa(window, farero.title).click();
  const box = await cards(window).last().boundingBox();
  expect([box?.width, box?.height]).toEqual([300, 100]);
  await expect(deshacer(window, farero.title)).toBeVisible();
});

test("un solo plazo de 10 segundos para todos los huecos, que se para con el ratón en la fila", async ({
  opened,
}) => {
  const { window } = await abrir(opened, [gravedad, sastre, farero]);
  await noMeInteresa(window, gravedad.title).click();
  await soltar(window);
  await pasar(window, 8);
  await noMeInteresa(window, sastre.title).click();
  await soltar(window);
  // Con el segundo, el plazo volvió a empezar.
  await pasar(window, 8);
  await expect(cards(window)).toHaveCount(3);

  await cards(window).last().hover();
  await pasar(window, 60);
  await expect(cards(window)).toHaveCount(3);
  await soltar(window);
  await pasar(window, 8);
  await expect(cards(window)).toHaveCount(3);
  await pasar(window, 3);
  await expect(nombres(window)).toHaveText([farero.title]);
  await expect(cards(window)).toHaveCount(1);
  // El foco estaba en "Deshacer", tras el clic: pasa a la card que queda.
  await expect(titulos(window)).toBeFocused();
});

test("con el teclado se quita y se deshace, y mientras el foco está en la fila la oferta no termina", async ({
  opened,
}) => {
  const { window } = await abrir(opened, [gravedad, sastre]);
  await soltar(window);
  await button(window, "Revisar ahora").focus();
  for (const _ of Array(2)) await window.keyboard.press("Tab");
  await expect(noMeInteresa(window, gravedad.title)).toBeFocused();
  await window.keyboard.press("Enter");
  await expect(deshacer(window, gravedad.title)).toBeFocused();
  await window.keyboard.press("Space");
  await expect(noMeInteresa(window, gravedad.title)).toBeFocused();
  await window.keyboard.press("Enter");
  await expect(deshacer(window, gravedad.title)).toBeFocused();

  await pasar(window, 60);
  await expect(deshacer(window, gravedad.title)).toBeFocused();
  // Dentro de la fila también, y al salir quedan otros 10 segundos.
  await window.keyboard.press("Tab");
  await expect(titulos(window)).toBeFocused();
  await pasar(window, 60);
  await expect(cards(window)).toHaveCount(2);
  await button(window, "Revisar ahora").focus();
  await pasar(window, 8);
  await expect(cards(window)).toHaveCount(2);
  await pasar(window, 3);
  await expect(nombres(window)).toHaveText([sastre.title]);
  await expect(cards(window)).toHaveCount(1);

  await expect(seccion(window)).toMatchAriaSnapshot(`
    - region "Animes nuevos":
      - heading "Animes nuevos" [level=2]
      - list "Animes nuevos":
        - /children: equal
        - listitem:
          - button "${sastre.title}"
          - 'button "No me interesa: ${sastre.title}"'
  `);
});

test("si era el último, la sección sigue a la vista hasta que termina la oferta", async ({
  opened,
}) => {
  const { window } = await abrir(opened, [gravedad]);
  await noMeInteresa(window, gravedad.title).click();
  await expect(cards(window)).toHaveCount(1);
  await expect(deshacer(window, gravedad.title)).toBeVisible();
  await expect.poll(() => enOtro(opened)).toEqual([]);

  await soltar(window);
  await pasar(window, 11);
  await expect(seccion(window)).toHaveCount(0);
  await expect(window.getByRole("main")).toBeFocused();
});

test("si el foco ya no estaba en el hueco, al terminar la oferta no pasa a otra card", async ({
  opened,
}) => {
  const { window } = await abrir(opened, [gravedad, sastre]);
  await noMeInteresa(window, gravedad.title).click();
  await expect(deshacer(window, gravedad.title)).toBeFocused();
  // Pulsa donde no hay nada que lo reciba.
  await seccion(window).getByRole("heading").click();
  await expect(window.locator("body")).toBeFocused();
  await soltar(window);
  await pasar(window, 11);
  await expect(cards(window)).toHaveCount(1);
  await expect(window.locator("body")).toBeFocused();
});

test("si la API falla, todo vuelve a como estaba y se dice, también con otra vista abierta", async ({
  opened,
}) => {
  const { api } = opened;
  const { app, window } = await abrir(opened, [gravedad, sastre]);
  const alert = window.getByRole("main").getByRole("alert");
  let { promise, resolve } = Promise.withResolvers<void>();
  api.failing = descartes;
  api.held = promise;
  await noMeInteresa(window, sastre.title).click();
  await expect(deshacer(window, sastre.title)).toBeFocused();

  // Llega una lista que todavía lo trae: el hueco sigue ahí.
  const loads = () => api.requests.filter((one) => one === "GET /animes-nuevos").length;
  const loaded = loads();
  await focusLater(app);
  await expect.poll(loads).toBeGreaterThan(loaded);
  await expect(nombres(window)).toHaveText([gravedad.title]);

  resolve();
  await expect(nombres(window)).toHaveText([gravedad.title, sastre.title]);
  await expect(noMeInteresa(window, sastre.title)).toBeFocused();
  await expect(alert).toHaveText(
    `No pudimos quitar “${sastre.title}” de los Animes nuevos. Inténtalo de nuevo.`,
  );

  // Al volver a intentarlo se quita el aviso.
  api.failing = null;
  await noMeInteresa(window, sastre.title).click();
  await expect(alert).toHaveCount(0);
  await expect.poll(() => enOtro(opened)).toEqual([gravedad.title]);

  api.failing = descartes;
  await deshacer(window, sastre.title).click();
  await expect(alert).toHaveText(
    `No pudimos deshacerlo: “${sastre.title}” sigue fuera de los Animes nuevos. Inténtalo de nuevo, o búscalo.`,
  );
  await expect(deshacer(window, sastre.title)).toBeFocused();
  await button(window, "Entendido").click();
  await expect(alert).toHaveCount(0);

  // El hueco vuelve con otros 10 segundos.
  await soltar(window);
  await pasar(window, 11);
  await expect(cards(window)).toHaveCount(1);

  ({ promise, resolve } = Promise.withResolvers<void>());
  api.held = promise;
  await noMeInteresa(window, gravedad.title).click();
  await openAccountMenu(window);
  await button(window, "Dispositivos").click();
  await expect(seccion(window)).toHaveCount(0);
  resolve();
  await expect(alert).toContainText(`No pudimos quitar “${gravedad.title}”`);
  await button(window, "rice-anime, ir a Estoy viendo").click();
  await expect(nombres(window)).toHaveText([gravedad.title]);
});

test("en una ventana pequeña, el aviso de un fallo queda entero sobre el pie", async ({
  opened,
}) => {
  const { window } = await abrir(opened, [gravedad, farero]);
  await window.setViewportSize({ width: 700, height: 600 });
  opened.api.failing = descartes;
  await noMeInteresa(window, farero.title).click();
  const alert = window.getByRole("main").getByRole("alert");
  await expect(alert).toBeVisible();

  const bottom = async () => {
    const box = await alert.boundingBox();
    return box ? box.y + box.height : Number.POSITIVE_INFINITY;
  };
  const top = (await dock(window).boundingBox())?.y ?? 0;
  await expect.poll(bottom, { timeout: 3000 }).toBeLessThanOrEqual(top);
});

test("salir de “Estoy viendo” termina la oferta, y abrir un Detalle no", async ({ opened }) => {
  const { window } = await abrir(opened, [gravedad, sastre]);
  await noMeInteresa(window, sastre.title).click();
  await button(window, gravedad.title).click();
  const detail = window.getByRole("dialog", { name: gravedad.title });
  await expect(detail).toBeVisible();
  await pasar(window, 5);
  await window.keyboard.press("Escape");
  await expect(deshacer(window, sastre.title)).toBeVisible();

  await search(window, "one piece");
  await expect(seccion(window)).toHaveCount(0);
  await button(window, "rice-anime, ir a Estoy viendo").click();
  await expect(cards(window)).toHaveCount(1);
  await expect(nombres(window)).toHaveText([gravedad.title]);
  expect(await enOtro(opened)).toEqual([gravedad.title]);
});

test("sin conexión se desactivan y se dice por qué, y las cards se abren", async ({ opened }) => {
  const { api } = opened;
  const { app, window } = await abrir(opened, [gravedad, sastre]);
  const why = seccion(window).getByText("Para quitar uno hace falta conexión con la API.");
  await expect(why).toHaveCount(0);
  await noMeInteresa(window, sastre.title).click();
  await expect.poll(() => enOtro(opened)).toEqual([gravedad.title]);

  api.offline = true;
  await skipToNextCheck(app);
  await expect(why).toBeVisible();
  await expect(noMeInteresa(window, gravedad.title)).toBeDisabled();
  await expect(deshacer(window, sastre.title)).toBeDisabled();
  await noMeInteresa(window, gravedad.title).click({ force: true });
  await expect(nombres(window)).toHaveText([gravedad.title]);
  await button(window, gravedad.title).click();
  await expect(window.getByRole("dialog", { name: gravedad.title })).toBeVisible();
  await window.keyboard.press("Escape");
  await window.getByRole("searchbox").focus();
  // La cuenta sigue.
  await soltar(window);
  await pasar(window, 11);
  await expect(cards(window)).toHaveCount(1);
});

test("el descartado sale en la búsqueda y en los Últimos agregados, y se puede seguir; lo de otro Dispositivo se ve al sincronizar", async ({
  opened,
}) => {
  const { animeav1, otherDispositivo } = opened;
  const { app, window } = await abrir(opened, [gravedad, piece]);
  animeav1.otherAnimes[piece.slug] = onePiece(3);
  animeav1.result = busqueda(1);
  await noMeInteresa(window, piece.title).click();
  await expect.poll(() => enOtro(opened)).toEqual([gravedad.title]);
  const ultimos = window.getByRole("complementary");
  await expect(ultimos.getByRole("button", { name: piece.title })).toBeVisible();

  await search(window, "one piece");
  await results(window).getByRole("button", { name: piece.title }).click();
  const detail = window.getByRole("dialog", { name: piece.title });
  await detail.getByRole("button", { name: "Estoy viendo" }).click();
  await detail.getByRole("button", { name: /^Seguir desde el/ }).click();
  await expect(detail.getByRole("button", { name: "Dejar de ver" })).toBeEnabled();
  await window.keyboard.press("Escape");
  await button(window, "rice-anime, ir a Estoy viendo").click();
  await expect(nombres(window)).toHaveText([gravedad.title]);

  await otherDispositivo("PUT", "/animes-nuevos/descartes", {
    ...{ fichas: [{ sitio: "animeav1", slug: gravedad.slug }], isDiscarded: true },
  });
  const restoreClock = await skipToNextCheck(app);
  await expect(seccion(window)).toHaveCount(0);
  await restoreClock();
});
