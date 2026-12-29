import { expect, type Locator, type Page } from "@playwright/test";
import { type Opened, skipToNextCheck, test } from "./anime-fixtures.ts";
import { busqueda, onePiece } from "./fake-animeav1.ts";
import { accountItem, focusLater, openAccountMenu } from "./fixtures.ts";
import { button, dock, results, search } from "./pantalla.ts";
import {
  abrirConNuevos,
  cards,
  deshacer,
  noMeInteresa,
  nombres,
  quitada,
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
  const { app, window } = await abrirConNuevos(opened, animes);
  // En la fila caben dos cards enteras, junto a los Últimos agregados.
  await window.setViewportSize({ width: 1480, height: 720 });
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

/** Dónde está cada cosa de cada card. */
const lugares = (window: Page) =>
  cards(window).evaluateAll((cards) =>
    cards.map((card) =>
      [card, ...card.querySelectorAll("button, button :not(svg *)")].map((one) => {
        const { x, y, width, height } = one.getBoundingClientRect();
        return [x, y, width, height].map(Math.round).join(" ");
      }),
    ),
  );
/** Cómo se ven la portada y el texto de una card, y su borde. */
const aspecto = (card: Locator) =>
  card.evaluate((card) => {
    const button = card.querySelector("button");
    return {
      filters: [...(button?.children ?? [])].map((part) => getComputedStyle(part).filter),
      border: button && getComputedStyle(button).borderStyle,
    };
  });
/** Lo que Chromium le da de un Anime a un lector de pantalla, en esta sección. */
async function leido(window: Page, title: string) {
  const session = await window.context().newCDPSession(window);
  const { nodes } = await session.send("Accessibility.getFullAXTree");
  await session.detach();
  const parents = new Map(nodes.map((node) => [node.nodeId, node]));
  const isInRow = (node: (typeof nodes)[number] | undefined): boolean =>
    node !== undefined &&
    ((node.role?.value === "list" && node.name?.value === "Animes nuevos") ||
      isInRow(parents.get(node.parentId ?? "")));
  return (
    nodes
      .filter((node) => !node.ignored && node.name?.value.includes(title) && isInRow(node))
      .map(({ role, name }) => `${role?.value}: ${name?.value}`)
      // Chromium repite cada texto, por líneas.
      .filter((text) => !text.startsWith("InlineTextBox"))
      .sort()
  );
}
const nitida = { filters: ["none", "none"], border: "solid" };
const blur = "blur(6px) grayscale(0.6)";
const difuminada = { filters: [blur, blur], border: "dashed" };

test("“No me interesa” difumina la card en su sitio, sin que nada se mueva, y “Deshacer” la devuelve", async ({
  opened,
}) => {
  const { api } = opened;
  const { window } = await abrir(opened, [gravedad, sastre, farero]);
  const before = await lugares(window);
  await expect(noMeInteresa(window, sastre.title)).toHaveAttribute("title", "No me interesa");

  // La API todavía no contestó.
  await noMeInteresa(window, sastre.title).click();
  await expect.poll(() => aspecto(cards(window).nth(1))).toEqual(difuminada);
  expect(await lugares(window)).toEqual(before);
  await expect(deshacer(window, sastre.title)).toBeFocused();
  await expect(deshacer(window, sastre.title)).toHaveAttribute("title", "Deshacer");
  await expect.poll(() => enOtro(opened)).toEqual([gravedad.title, farero.title]);

  await deshacer(window, sastre.title).click();
  await expect(nombres(window)).toHaveText([gravedad.title, sastre.title, farero.title]);
  await expect.poll(() => aspecto(cards(window).nth(1))).toEqual(nitida);
  await expect(noMeInteresa(window, sastre.title)).toBeFocused();
  await expect.poll(() => enOtro(opened)).toEqual([gravedad.title, sastre.title, farero.title]);

  // Los dos seguidos, sin esperar: llegan en orden.
  api.requests.length = 0;
  await noMeInteresa(window, gravedad.title).click();
  await deshacer(window, gravedad.title).click();
  await expect(titulos(window)).toHaveCount(3);
  await expect.poll(() => api.requests.filter((one) => one === descartes)).toHaveLength(2);
  await expect.poll(() => enOtro(opened)).toHaveLength(3);

  // Uno de nombre muy largo tampoco mueve nada. No cabía entero: la fila se desplaza antes.
  await noMeInteresa(window, farero.title).hover();
  const scrolled = await lugares(window);
  await noMeInteresa(window, farero.title).click();
  await expect(deshacer(window, farero.title)).toBeVisible();
  expect(await lugares(window)).toEqual(scrolled);
});

test("de la card difuminada solo funciona el ojo, y un lector de pantalla oye qué Anime se quitó", async ({
  opened,
}) => {
  const { window } = await abrir(opened, [gravedad, sastre]);
  await noMeInteresa(window, gravedad.title).click();
  await expect(quitada(window, gravedad.title)).toHaveCount(1);
  await expect
    .poll(() => leido(window, gravedad.title))
    .toEqual([`StaticText: Quitaste ${gravedad.title}`, `button: Deshacer: ${gravedad.title}`]);
  // Ya estaba en la página: si llegara con su texto, puede que no lo dijera.
  const aviso = (index: number) => cards(window).nth(index).locator("[aria-live=polite]");
  await expect(aviso(0)).toHaveText(`Quitaste ${gravedad.title}`);
  await expect(aviso(1)).toHaveText("");

  const box = await cards(window).first().boundingBox();
  if (!box) throw new Error("No está a la vista");
  for (const [x, y] of [
    [60, 90],
    [200, 30],
  ] as const) {
    await window.mouse.click(box.x + x, box.y + y);
  }
  await expect(window.getByRole("dialog")).toHaveCount(0);
  await expect(deshacer(window, gravedad.title)).toBeVisible();

  // Con el teclado se pasa de una card a otra por el ojo.
  await titulos(window).focus();
  await window.keyboard.press("Shift+Tab");
  await expect(deshacer(window, gravedad.title)).toBeFocused();
  await window.keyboard.press("Shift+Tab");
  await expect(cards(window).locator(":focus")).toHaveCount(0);
});

test("se difumina poco a poco, y de golpe si se pide menos movimiento", async ({ opened }) => {
  const { window } = await abrir(opened, [gravedad]);
  /** Lo que se está moviendo nada más pulsar. */
  const moving = (button: Locator) =>
    button.evaluate(async (button: HTMLElement) => {
      button.click();
      await new Promise(requestAnimationFrame);
      return button.closest("li")?.getAnimations({ subtree: true }).length;
    });
  await window.emulateMedia({ reducedMotion: "no-preference" });
  expect(await moving(noMeInteresa(window, gravedad.title))).toBeGreaterThan(0);
  await expect.poll(() => aspecto(cards(window).first())).toEqual(difuminada);
  expect(await moving(deshacer(window, gravedad.title))).toBeGreaterThan(0);
  await expect.poll(() => aspecto(cards(window).first())).toEqual(nitida);

  await window.emulateMedia({ reducedMotion: "reduce" });
  expect(await moving(noMeInteresa(window, gravedad.title))).toBe(0);
  expect(await aspecto(cards(window).first())).toEqual(difuminada);
  expect(await moving(deshacer(window, gravedad.title))).toBe(0);
});

test("un solo plazo de 10 segundos para todas las difuminadas, que se para con el ratón en la fila", async ({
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

test("si el foco ya no estaba en la difuminada, al terminar la oferta no pasa a otra card", async ({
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

  // Llega una lista que todavía lo trae: sigue difuminada.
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

  // Vuelve a difuminarse con otros 10 segundos.
  await soltar(window);
  await pasar(window, 11);
  await expect(cards(window)).toHaveCount(1);

  ({ promise, resolve } = Promise.withResolvers<void>());
  api.held = promise;
  await noMeInteresa(window, gravedad.title).click();
  await openAccountMenu(window);
  await accountItem(window, "Dispositivos").click();
  await expect(seccion(window)).toHaveCount(0);
  resolve();
  await expect(alert).toContainText(`No pudimos quitar “${gravedad.title}”`);
  await button(window, "rice-anime, ir a Estoy viendo").click();
  await expect(nombres(window)).toHaveText([gravedad.title]);
});

test("si falla “Deshacer” con el foco ya en su card, pasa al ojo, también al cerrar su Detalle", async ({
  opened,
}) => {
  const { api } = opened;
  const { window } = await abrir(opened, [gravedad, sastre]);
  const card = button(window, gravedad.title);
  await noMeInteresa(window, gravedad.title).click();
  await expect.poll(() => enOtro(opened)).toEqual([sastre.title]);
  api.failing = descartes;
  /** Pulsa "Deshacer", hace eso, y entonces falla. */
  const fallarTras = async (action: () => Promise<void>) => {
    const { promise, resolve } = Promise.withResolvers<void>();
    api.held = promise;
    await deshacer(window, gravedad.title).click();
    await card.focus();
    await action();
    resolve();
    await expect(quitada(window, gravedad.title)).toHaveCount(1);
  };

  await fallarTras(() => expect(card).toBeFocused());
  await expect(deshacer(window, gravedad.title)).toBeFocused();

  const detail = window.getByRole("dialog", { name: gravedad.title });
  await fallarTras(async () => {
    await window.keyboard.press("Enter");
    await expect(detail).toBeVisible();
  });
  await window.keyboard.press("Escape");
  await expect(detail).toHaveCount(0);
  await expect(deshacer(window, gravedad.title)).toBeFocused();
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
  // Notar que no hay conexión puede tardar más que la oferta, que solo espera con el ratón en la fila.
  await window.clock.pauseAt(Date.now() + 60_000);
  await noMeInteresa(window, sastre.title).click();
  await soltar(window);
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
