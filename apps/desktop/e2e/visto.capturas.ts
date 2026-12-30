import { expect } from "@playwright/test";
import {
  activateDownloads,
  card,
  casilla,
  follow,
  inPanel,
  panel,
  test,
} from "./anime-fixtures.ts";
import { capture, prepareWindow } from "./capturas.ts";
import { busqueda, episodioWith, onePiece } from "./fake-animeav1.ts";
import { fakeServidor } from "./fake-servidor.ts";
import { focusLater } from "./fixtures.ts";
import { results, search } from "./pantalla.ts";

/* Marcar un Anime como Visto: el botón, la ventana, los fallos, lo marcado, cómo se cambia y sin conexión. */

test.use({ failingAtOpen: "POST /revision/lock", searchedAtOpen: false });

test("Visto, en el Detalle", async ({ opened }) => {
  const { animeav1, api, app, window } = opened;
  await prepareWindow(window);
  animeav1.result = busqueda(1);
  const abrir = async (isFinished: boolean) => {
    animeav1.anime = onePiece(12, { isFinished });
    await card(window).click();
    await expect(casilla(window, 12)).toBeVisible();
  };
  await search(window, "one piece");
  await abrir(false);
  await expect(panel(window)).toContainText("Podrás marcarlo como Visto");
  await capture(opened, "en-emision");
  await inPanel(window, "Cerrar").click();

  await abrir(true);
  await expect(inPanel(window, "¿Visto?")).toBeVisible();
  await inPanel(window, "Estoy viendo").click();
  await panel(window)
    .getByRole("button", { name: /^Seguir/ })
    .click();
  await expect(inPanel(window, "Dejar de ver")).toBeVisible();
  await capture(opened, "sin-marcar", { estrecha: true });

  const estrellas = window.getByRole("slider", { name: "Tu calificación" });
  await inPanel(window, "¿Visto?").click();
  await capture(opened, "ventana", {
    estrecha: true,
    before: () => estrellas.hover({ position: { x: 156, y: 24 } }),
  });
  api.failing = "PUT /vistos";
  await estrellas.click({ position: { x: 156, y: 24 } });
  await expect(window.getByText("No se pudo guardar.")).toBeVisible();
  await capture(opened, "no-se-pudo-guardar");
  api.failing = null;
  await estrellas.press("Enter");
  await expect(panel(window).getByRole("img", { name: "3,5 de 5 estrellas" })).toBeVisible();
  await capture(opened, "marcado", { estrecha: true });

  const marcado = panel(window).getByRole("button", { name: /^Visto/ });
  await marcado.click();
  await capture(opened, "cambiar");
  await window.keyboard.press("Escape");
  await inPanel(window, "Estoy viendo").click();
  await panel(window)
    .getByRole("button", { name: /^Seguir/ })
    .click();
  await expect(inPanel(window, "Dejar de ver")).toBeVisible();
  await marcado.click();
  await capture(opened, "cambiar-viendolo", { estrecha: true });
  api.failing = "POST /vistos";
  await panel(window).getByRole("button", { name: "Ya lo terminé" }).click();
  await expect(window.getByText("No se pudo guardar.")).toBeVisible();
  await capture(opened, "no-se-pudo-terminar");
  api.failing = null;
  await opened.otherDispositivo("DELETE", "/vistos/animeav1/one-piece");
  await estrellas.press("Enter");
  await expect(window.getByText("lo quitaste de Vistos en otro Dispositivo")).toBeVisible();
  await capture(opened, "quitado-en-otro");

  await inPanel(window, "¿Visto?").click();
  await estrellas.click({ position: { x: 156, y: 24 } });
  await expect(marcado).toBeVisible();
  api.offline = true;
  await focusLater(app);
  await expect(panel(window)).toContainText("Sin conexión no se puede cambiar");
  await capture(opened, "sin-conexion");
});

test("Visto, con Episodios en la cola", async ({ opened, startApi }) => {
  const { animeav1, app, window } = opened;
  await prepareWindow(window);
  // Los videos no terminan de llegar.
  const servidor = fakeServidor();
  servidor.held = new Promise(() => {});
  animeav1.episodio = episodioWith({ MP4Upload: `${await startApi(servidor.listener)}/directo` });
  await activateDownloads(app, window);
  animeav1.anime = onePiece(12, { isFinished: true });
  animeav1.result = busqueda(1);
  await search(window, "one piece");
  for (const [start, name] of [
    [10, "ventana-con-cola"],
    [12, "ventana-con-uno-en-cola"],
  ] as const) {
    await follow(window, start);
    await results(window).getByRole("button").click();
    await expect(casilla(window, 12)).toContainText(start === 12 ? "Bajando" : "En cola");
    await inPanel(window, "¿Visto?").click();
    const estrellas = window.getByRole("slider", { name: "Tu calificación" });
    await capture(opened, name, {
      estrecha: true,
      before: () => estrellas.hover({ position: { x: 156, y: 24 } }),
    });
    await estrellas.press("Escape");
    await inPanel(window, "Dejar de ver").click();
    await expect(inPanel(window, "Estoy viendo")).toBeVisible();
    await inPanel(window, "Cerrar").click();
  }
});

test("Quitar de Vistos", async ({ opened }) => {
  const { animeav1, api, window } = opened;
  await prepareWindow(window);
  animeav1.anime = onePiece(12, { isFinished: true });
  animeav1.result = busqueda(1);
  await search(window, "one piece");
  await follow(window, 3);
  await results(window).getByRole("button").click();
  await expect(casilla(window, 12)).toBeVisible();
  const marcar = async () => {
    await inPanel(window, "¿Visto?").click();
    await window
      .getByRole("slider", { name: "Tu calificación" })
      .click({ position: { x: 204, y: 24 } });
  };
  const marcado = panel(window).getByRole("button", { name: /^Visto/ });
  const boton = (name: string) => window.getByRole("button", { name, exact: true });
  await marcar();
  await marcado.click();
  await capture(opened, "quitar-estrellas", { estrecha: true });
  await boton("Quitar de Vistos").click();
  await capture(opened, "quitar-vuelve", { estrecha: true });
  api.failing = "DELETE /vistos";
  await boton("Sí, quitarlo").click();
  await expect(window.getByText("No se pudo quitar.")).toBeVisible();
  await capture(opened, "quitar-no-se-pudo");
  api.failing = null;
  await boton("Sí, quitarlo").click();
  await expect(inPanel(window, "Dejar de ver")).toBeVisible();
  await expect(marcado).toHaveCount(0);
  await capture(opened, "quitar-hecho");

  await inPanel(window, "Dejar de ver").click();
  await expect(inPanel(window, "Estoy viendo")).toBeVisible();
  await marcar();
  await marcado.click();
  await boton("Quitar de Vistos").click();
  await capture(opened, "quitar-no-vuelve");
  await boton("No, dejarlo").click();
  await window.keyboard.press("Escape");
  await inPanel(window, "Estoy viendo").click();
  await panel(window)
    .getByRole("button", { name: /^Seguir/ })
    .click();
  await expect(inPanel(window, "Dejar de ver")).toBeVisible();
  await marcado.click();
  await capture(opened, "quitar-viendolo-estrellas", { estrecha: true });
  await boton("Quitar de Vistos").click();
  await capture(opened, "quitar-viendolo");
});
