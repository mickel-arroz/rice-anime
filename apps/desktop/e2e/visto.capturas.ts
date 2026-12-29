import { DatabaseSync } from "node:sqlite";
import { expect } from "@playwright/test";
import { card, casilla, inPanel, panel, test } from "./anime-fixtures.ts";
import { capture, prepareWindow } from "./capturas.ts";
import { busqueda, onePiece } from "./fake-animeav1.ts";
import { focusLater } from "./fixtures.ts";
import { search } from "./pantalla.ts";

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
  api.failing = "PUT /vistos";
  await panel(window).getByRole("button", { name: "Ya lo terminé" }).click();
  await expect(window.getByText("No se pudo guardar.")).toBeVisible();
  await capture(opened, "no-se-pudo-terminar");
  api.failing = null;
  const db = new DatabaseSync(test.info().outputPath("api.db"), { timeout: 5000 });
  db.exec("delete from visto");
  db.close();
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
