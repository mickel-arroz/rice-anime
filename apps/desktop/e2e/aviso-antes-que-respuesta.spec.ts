import { type ElectronApplication, expect } from "@playwright/test";
import { type DescargaEnCurso, noDescargas } from "../src/shared/descargas.ts";
import type { DesktopEvents, DesktopRequests } from "../src/shared/ipc.ts";
import { noSeguimientos } from "../src/shared/seguimientos.ts";
import { card, panel, test as withAnime } from "./anime-fixtures.ts";
import { busqueda } from "./fake-animeav1.ts";
import { fakeApi } from "./fake-api.ts";
import { answerImages, home, mainWindow, test } from "./fixtures.ts";
import { dock, searchInJkanime } from "./pantalla.ts";

/**
 * Electron no promete que la respuesta a una pregunta llegue antes que un aviso enviado justo después. Aquí el
 * aviso llega siempre primero. La app ya no manda los suyos por `quiet`: taparían lo que se prueba.
 */
async function noticeBeforeAnswer<Name extends keyof DesktopEvents>(
  app: ElectronApplication,
  options: {
    request: keyof DesktopRequests;
    answer: unknown;
    event: Name;
    notice: DesktopEvents[Name];
    quiet: keyof DesktopEvents;
  },
) {
  await (await mainWindow(app)).evaluate(({ webContents }, { quiet }) => {
    const send = webContents.send.bind(webContents);
    Object.assign(globalThis, { sendNotice: send });
    webContents.send = (channel: string, ...args: unknown[]) => {
      if (channel !== quiet) send(channel, ...args);
    };
  }, options);
  await app.evaluate(({ ipcMain }, { request, answer, event, notice }) => {
    ipcMain.removeHandler(request);
    ipcMain.handle(request, () => {
      const { sendNotice } = globalThis as unknown as {
        sendNotice(channel: string, state: unknown): void;
      };
      sendNotice(event, notice);
      return answer;
    });
  }, options);
}

withAnime.describe("con un Anime", () => {
  withAnime.use({ searchedAtOpen: false });

  withAnime("una respuesta vieja no tapa el aviso que llegó antes", async ({ opened }) => {
    const { app, window, animeav1 } = opened;
    await noticeBeforeAnswer(app, {
      request: "getSeguimientos",
      answer: noSeguimientos,
      event: "onSeguimientosChange",
      notice: { seguimientos: [], failed: false },
      quiet: "onSeguimientosChange",
    });
    await window.reload();

    animeav1.result = busqueda(1);
    await searchInJkanime(window, "one piece");
    await card(window).click();
    await expect(panel(window).getByRole("button", { name: "Estoy viendo" })).toBeEnabled();
  });
});

test("el avance de una Descarga no cuenta como respuesta: no dice lo demás", async ({
  openApp,
  startApi,
}) => {
  const app = await openApp(await startApi(fakeApi().listener), { sessionToken: "t" });
  const window = await app.firstWindow();
  await answerImages(window);
  await expect(home(window)).toBeVisible();
  const current: DescargaEnCurso = {
    ...{ sitio: "jkanime", slug: "faro-de-sal", title: "Faro de Sal", number: 11 },
    startEpisodio: 9,
    stage: { name: "verifying" },
  };
  await noticeBeforeAnswer(app, {
    request: "getDescargas",
    answer: { ...noDescargas, current },
    event: "onDescargaProgress",
    notice: current,
    quiet: "onDescargasChange",
  });
  await window.reload();

  await expect(dock(window)).toContainText("Faro de Sal");
});
