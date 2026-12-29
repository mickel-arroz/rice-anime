import { readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";
import {
  activateDownloads,
  card,
  casilla,
  follow,
  inPanel,
  type Opened,
  panel,
  readElsewhere,
  test,
} from "./anime-fixtures.ts";
import { textosQueNoSeLeen } from "./contraste.ts";
import { busqueda, episodioWith, onePiece } from "./fake-animeav1.ts";
import { fakeServidor } from "./fake-servidor.ts";
import { focusLater, home, setTheme } from "./fixtures.ts";
import { boxOf, button, cardOf, results, search } from "./pantalla.ts";

/* Marcar un Anime como Visto desde su Detalle, y calificarlo. */

// La primera Revisión no hace falta, y ocuparía el Sitio.
test.use({ failingAtOpen: "POST /revision/lock", searchedAtOpen: false });

const boton = (window: Page) => inPanel(window, "¿Visto?");
const ventana = (window: Page) =>
  window.getByRole("dialog", { name: "¿Cuántas estrellas le das?" });
const estrellas = (window: Page) =>
  ventana(window).getByRole("slider", { name: "Tu calificación" });
/** Lo que dice el Detalle de la que ya le dio. */
const calificada = (window: Page, calificacion: string) =>
  panel(window).getByRole("img", { name: `${calificacion} de 5 estrellas`, exact: true });
/** El punto de las estrellas que da esa Calificación. */
const punto = (calificacion: number) => ({ x: calificacion * 48 - 12, y: 24 });
/** Cuánto se ve lleno de cada estrella, de 0 a 1. */
const llenas = (window: Page) =>
  estrellas(window)
    .locator(":scope > span")
    .evaluateAll((all) =>
      all.map((one) => {
        const filled = one.querySelector("span")?.getBoundingClientRect().width ?? 0;
        return filled / one.getBoundingClientRect().width;
      }),
    );

/** Abre One Piece, que tiene 12 Episodios. */
async function abrir({ animeav1, window }: Opened, { isFinished = true } = {}) {
  animeav1.anime = onePiece(12, { isFinished });
  animeav1.result = busqueda(1);
  await search(window, "one piece");
  await card(window).click();
  await expect(casilla(window, 12)).toBeVisible();
}

async function seguir(window: Page) {
  await inPanel(window, "Estoy viendo").click();
  await panel(window)
    .getByRole("button", { name: /^Seguir/ })
    .click();
  await expect(inPanel(window, "Dejar de ver")).toBeVisible();
}

test("un clic en una estrella lo marca, lo guarda y lo saca de Estoy viendo", async ({
  opened,
}) => {
  const { api, window, reopen } = opened;
  await abrir(opened);
  await seguir(window);

  await boton(window).click();
  await expect(estrellas(window)).toBeFocused();
  // Esta PC no descarga: en la cola no hay nada que contar.
  await expect(ventana(window).getByText("Sale de")).toHaveText("Sale de “Estoy viendo”.");
  // Debajo del botón y alineada con su borde derecho, sin salirse de la ventana de la app.
  const [abierta, suyo] = [await boxOf(ventana(window)), await boxOf(boton(window))];
  expect(abierta.width).toBe(300);
  expect(abierta.y).toBeGreaterThanOrEqual(suyo.y + suyo.height);
  expect(abierta.x + abierta.width).toBeCloseTo(suyo.x + suyo.width, 0);

  // Al pasar el ratón se ve la que quedaría, y al quitarlo, ninguna.
  await estrellas(window).hover({ position: punto(3.5) });
  expect(await llenas(window)).toEqual([1, 1, 1, 0.5, 0]);
  await window.mouse.move(5, 5);
  expect(await llenas(window)).toEqual([0, 0, 0, 0, 0]);
  expect(api.requests.some((one) => one.startsWith("PUT /vistos"))).toBe(false);

  await estrellas(window).click({ position: punto(4.5) });
  await expect(calificada(window, "4,5")).toBeVisible();
  await expect(ventana(window)).toHaveCount(0);
  await expect(boton(window)).toHaveCount(0);
  await expect(panel(window).getByRole("status")).toContainText([
    "Marcado como Visto, con 4,5 de 5 estrellas",
  ]);
  await expect(inPanel(window, "Estoy viendo")).toBeVisible();
  await inPanel(window, "Cerrar").click();
  await button(window, "Volver a Estoy viendo").click();
  await expect(home(window)).toBeVisible();
  await expect(cardOf(window, "One Piece")).toHaveCount(0);

  // Quedó guardado en la API.
  const later = await reopen();
  await abrir({ ...opened, window: later });
  await expect(calificada(later, "4,5")).toBeVisible();
  expect(api.requests.filter((one) => one.startsWith("PUT /vistos"))).toHaveLength(1);
});

test("lo que estaba en la cola termina de bajar, sin cortar la que está en curso, y antes dice cuántos son", async ({
  opened,
  startApi,
}) => {
  const { animeav1, app, window } = opened;
  const servidor = fakeServidor();
  const { promise, resolve } = Promise.withResolvers<void>();
  servidor.held = promise;
  animeav1.episodio = episodioWith({ MP4Upload: `${await startApi(servidor.listener)}/directo` });
  const folder = await activateDownloads(app, window);
  animeav1.anime = onePiece(12, { isFinished: true });
  animeav1.result = busqueda(1);
  await search(window, "one piece");
  await follow(window, 10);
  await results(window).getByRole("button").click();
  await expect(casilla(window, 10)).toContainText("Bajando");
  await expect.poll(() => servidor.downloads).toBe(1);

  await boton(window).click();
  await expect(ventana(window)).toContainText(
    "Sale de “Estoy viendo”. Los 3 Episodios que están en la cola terminan de bajar.",
  );
  await estrellas(window).click({ position: punto(4) });
  await expect(calificada(window, "4")).toBeVisible();
  await expect(inPanel(window, "Estoy viendo")).toBeVisible();
  await focusLater(app);
  await expect(casilla(window, 10)).toContainText("Bajando");
  for (const number of [11, 12]) await expect(casilla(window, number)).toContainText("En cola");

  resolve();
  await expect(casilla(window, 12)).toContainText("Descargado");
  // Una vez cada uno: la que estaba en curso no empezó de nuevo.
  expect(servidor.starts).toEqual([0, 0, 0]);
  expect(readdirSync(join(folder, "One Piece"))).toEqual(["10.mp4", "11.mp4", "12.mp4"]);
});

test("se marca sin seguirlo, solo con el teclado, y Escape no cierra el Detalle", async ({
  opened,
}) => {
  const { window } = opened;
  const { keyboard } = window;
  await abrir(opened);
  await boton(window).focus();
  await keyboard.press("Enter");
  await expect(estrellas(window)).toBeFocused();
  await expect(estrellas(window)).toHaveAttribute("aria-valuetext", "Sin elegir");
  await expect(ventana(window)).not.toContainText("Estoy viendo");
  // Sin elegir ninguna no guarda nada.
  await keyboard.press("Enter");
  await expect(ventana(window)).toBeVisible();

  for (const [key, text] of [
    ["ArrowRight", "1 de 5 estrellas"],
    ["ArrowUp", "1,5 de 5 estrellas"],
    ["End", "5 de 5 estrellas"],
    ["ArrowLeft", "4,5 de 5 estrellas"],
    ["Home", "1 de 5 estrellas"],
    ["3", "3 de 5 estrellas"],
  ] as const) {
    await keyboard.press(key);
    await expect(estrellas(window)).toHaveAttribute("aria-valuetext", text);
  }

  await keyboard.press("Escape");
  await expect(ventana(window)).toHaveCount(0);
  await expect(boton(window)).toBeFocused();
  await expect(panel(window)).toBeVisible();

  await keyboard.press("Enter");
  // La que no se guardó se olvida.
  await expect(estrellas(window)).toHaveAttribute("aria-valuetext", "Sin elegir");
  await keyboard.press("2");
  await keyboard.press("ArrowRight");
  await keyboard.press("Enter");
  await expect(calificada(window, "2,5")).toBeVisible();
  // El foco sigue ahí, en lo que ocupa el lugar del botón.
  await expect(panel(window).locator(":focus")).toContainText("Visto");
});

test("si no se pudo guardar lo dice, y la elección sigue ahí para intentarlo otra vez", async ({
  opened,
}) => {
  const { api, window } = opened;
  await abrir(opened);
  api.failing = "PUT /vistos";
  await boton(window).click();
  await estrellas(window).click({ position: punto(3.5) });
  await expect(ventana(window).getByRole("alert")).toHaveText(
    "No se pudo guardar. Tu calificación sigue aquí: inténtalo otra vez.",
  );
  await window.mouse.move(5, 5);
  expect(await llenas(window)).toEqual([1, 1, 1, 0.5, 0]);
  for (const theme of ["light", "dark"] as const) {
    await setTheme(window, theme);
    expect(await textosQueNoSeLeen(window)).toEqual([]);
  }

  api.failing = null;
  await estrellas(window).press("Enter");
  await expect(calificada(window, "3,5")).toBeVisible();
});

test("si falla con el Detalle ya cerrado, se dice en la pantalla", async ({ opened }) => {
  const { api, window } = opened;
  await abrir(opened);
  const { promise, resolve } = Promise.withResolvers<void>();
  api.failing = "PUT /vistos";
  api.held = promise;
  await boton(window).click();
  await estrellas(window).click({ position: punto(2) });
  await expect(estrellas(window)).toBeDisabled();
  await window.keyboard.press("Escape");
  await inPanel(window, "Cerrar").click();
  resolve();
  await expect(
    window.getByText("No pudimos marcar “One Piece” como Visto. Ábrelo e inténtalo de nuevo."),
  ).toBeVisible();
  await button(window, "Entendido").click();
  await card(window).click();
  await expect(boton(window)).toBeVisible();
  await expect(ventana(window)).toHaveCount(0);
});

test("en uno en emisión no sale el botón, y el pie dice por qué", async ({ opened }) => {
  const { window } = opened;
  await abrir(opened, { isFinished: false });
  await expect(panel(window)).toContainText(
    "Podrás marcarlo como Visto cuando termine: su Sitio dice que sigue en emisión.",
  );
  await expect(boton(window)).toHaveCount(0);
});

test("llega a los otros Dispositivos, y sin conexión se ve la Calificación y por qué no se puede cambiar", async ({
  opened,
}) => {
  const { api, app, window, otherDispositivo } = opened;
  await abrir(opened);
  await expect(boton(window)).toBeVisible();
  await readElsewhere(opened, {
    ...{ sitio: "animeav1", slug: "one-piece", title: "One Piece", estado: "finished" },
    episodios: [{ number: 12 }],
  });
  await otherDispositivo("PUT", "/vistos/animeav1/one-piece", { calificacion: 5 });
  await focusLater(app);
  await expect(calificada(window, "5")).toBeVisible();

  api.offline = true;
  await focusLater(app);
  await expect(panel(window)).toContainText("Sin conexión no se puede cambiar lo que has visto.");
  await expect(calificada(window, "5")).toBeVisible();
});

test("sin conexión, el botón está desactivado y el pie dice por qué", async ({ opened }) => {
  const { api, app, window } = opened;
  await abrir(opened);
  await expect(boton(window)).toBeEnabled();
  api.offline = true;
  await focusLater(app);
  await expect(boton(window)).toBeDisabled();
  await expect(panel(window)).toContainText("Sin conexión no se puede cambiar lo que has visto.");
  await boton(window).click({ force: true });
  await expect(ventana(window)).toHaveCount(0);
});
