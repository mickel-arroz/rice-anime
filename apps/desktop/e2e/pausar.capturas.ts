import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect } from "@playwright/test";
import { activateDownloads, follow, test } from "./anime-fixtures.ts";
import { capture, prepareWindow } from "./capturas.ts";
import { episodioPage } from "./fake-jkanime.ts";
import { fakeServidor } from "./fake-servidor.ts";
import { board, button, casillas, dock } from "./pantalla.ts";

/* Descargas con pausas, y el apartado de un Episodio en cada estado. */
test("pausar", async ({ opened, startApi }) => {
  const { site, app, window } = opened;
  await prepareWindow(window);
  const servidor = fakeServidor();
  const origin = await startApi(servidor.listener);
  const good = episodioPage({ Mp4upload: `${origin}/directo` });
  site.episodio = good;
  // El 5 pide la verificación.
  const { status, html } = episodioPage({ Mp4upload: `${origin}/no-existe` });
  site.otherEpisodios[5] = { status, html: html.replace("/jkplayer/um?", "/jkplayer/propio?") };
  site.players = { propio: "<video></video>" };
  site.protectsPlayers = true;
  const folder = await activateDownloads(app, window);
  // El 6 falla: ya hay un archivo que no es de la app.
  mkdirSync(join(folder, "One Piece"));
  writeFileSync(join(folder, "One Piece", "06.part"), "del Usuario");
  const video = Promise.withResolvers<void>();
  await follow(window, 5);
  await button(window, "Ver Descargas").click();
  const enCurso = window.getByRole("region", { name: "Descarga en curso" });
  const cell = (number: number) =>
    board(window).getByRole("button", { name: new RegExp(`^Episodio ${number},`) });
  await expect(cell(7)).toContainText("Descargado");
  servidor.held = video.promise;
  await expect(enCurso).toContainText("50 %");
  const cancelled = Number(/Episodio (\d+)/.exec((await enCurso.textContent()) ?? "")?.[1]);
  await enCurso.getByRole("button", { name: "Cancelar" }).click();
  await expect(cell(cancelled)).toContainText("cancelada");
  await expect(enCurso).toContainText("50 %");
  await capture(opened, "1-bajando", { estrecha: true, completa: true });

  const inspect = async (number: number, name: string) => {
    await cell(number).click();
    await expect(cell(number)).toHaveAttribute("aria-pressed", "true");
    const status = board(window).getByRole("status");
    await capture(opened, name, {
      estrecha: true,
      before: () => status.evaluate((one) => one.scrollIntoView({ block: "center" })),
    });
  };
  await inspect(5, "2-te-espera");
  await inspect(6, "2-fallida");
  await inspect(7, "2-descargado");
  await inspect(cancelled, "2-cancelada");
  await inspect(cancelled + 1, "2-bajando");
  await inspect(12, "2-en-cola");
  // Con sitio, las acciones van a la derecha.
  await window.setViewportSize({ width: 1700, height: 900 });
  await board(window)
    .getByRole("status")
    .evaluate((one) => one.scrollIntoView({ block: "center" }));
  await window.waitForTimeout(300);
  await window.screenshot({
    path: join(process.env.CAPTURAS_DIR ?? "test-results", "2-en-cola-ancha.png"),
  });
  await board(window).getByRole("button", { name: "Pausar", exact: true }).click();
  await expect(cell(12)).toContainText("En pausa");
  await cell(12).click();
  await inspect(12, "2-en-pausa");
  await cell(12).click();
  await capture(opened, "3-una-en-pausa", { estrecha: true });
  await button(window, "Pausar todo").click();
  await expect(casillas(window).last()).toContainText("En pausa");
  await capture(opened, "4-todo-en-pausa", { estrecha: true });
  await button(window, "Volver a Estoy viendo").click();
  await expect(dock(window)).toContainText("Todo en pausa");
  await capture(opened, "5-pie", { estrecha: true });
});
