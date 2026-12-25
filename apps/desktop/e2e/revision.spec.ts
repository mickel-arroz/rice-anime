import { expect, type Page } from "@playwright/test";
import { episodiosUpTo } from "../src/main/sitios/jkanime/testing.ts";
import { card, panel, skipToNextCheck, test } from "./anime-fixtures.ts";
import { setFocused, verificationPage } from "./fake-jkanime.ts";
import { home, loginButton, openAccountMenu } from "./fixtures.ts";

// Al abrir la app no hay nada que seguir: sin esto, la primera Revisión terminaría en ese momento
// y la siguiente no tocaría hasta 4 horas después.
test.use({ failingAtOpen: "POST /revision/lock" });

/** Entre los Últimos agregados y el primer Anime, la Revisión hace una pausa de 4 segundos. */
const afterPause = { timeout: 15_000 };

const strip = (window: Page) => window.getByRole("status").first();
const row = (window: Page) => home(window).getByRole("button", { name: /^One Piece/ });

/** Sigue One Piece, que tiene 12 Episodios. */
async function follow(window: Page) {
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
  opened: { site, api, window, reopen },
}) => {
  await follow(window);
  const { promise, resolve } = Promise.withResolvers<void>();
  site.heldAnime = promise;
  site.episodios = episodiosUpTo(13);
  api.failing = null;

  const reopened = await reopen();
  await expect(strip(reopened)).toHaveText("Revisando jkanime 0 de 1 Anime");
  await expect(row(reopened)).toContainText("Último conocido: 12");
  resolve();

  await expect(row(reopened)).toContainText("Último conocido: 13, ahora", afterPause);
  await expect(strip(reopened)).toHaveText("Próxima Revisión en 4 h");
  await expect(reopened.getByText("Última Revisión: Ahora")).toBeVisible();
});

test("si revisa otro Dispositivo lo dice, y este no visita jkanime", async ({
  opened: { site, api, window, reopen, otherDispositivo },
}) => {
  await follow(window);
  expect((await otherDispositivo("POST", "/revision/lock")).fichas).toHaveLength(1);
  site.episodioPages = [];
  api.failing = null;

  const reopened = await reopen();

  await expect(strip(reopened)).toHaveText("Otro Dispositivo está revisando jkanime");
  await expect(row(reopened)).toBeVisible();
  expect(site.episodioPages).toEqual([]);
});

test("si nadie pasa la verificación la Revisión se cancela, y al pasarla se reintenta sola", async ({
  opened: { site, api, app, window, jkanimeUrl, otherDispositivo },
}) => {
  await follow(window);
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
  site.protected = true;
  site.episodios = episodiosUpTo(13);
  api.failing = null;
  const restoreClock = await skipToNextCheck(app);

  await expect(strip(window)).toContainText("jkanime pide una verificación", { timeout: 20_000 });
  await restoreClock();
  await expect(strip(window)).toHaveText(
    "La Revisión se canceló: faltó pasar la verificación Lo intentaremos otra vez en unos 15 min, o pásala ahora.",
  );
  // Ya no retiene el candado, y la fecha no se movió.
  expect(await otherDispositivo("GET", "/revision")).toMatchObject({
    running: null,
    lastCompletedAt: null,
  });

  await window.getByRole("button", { name: "Pasar verificación" }).click();
  const verification = await verificationPage(app, jkanimeUrl);
  await verification.getByText("Verifique que es un ser humano").click();

  await expect(row(window)).toContainText("Último conocido: 13", afterPause);
  await expect(strip(window)).toHaveText("Próxima Revisión en 4 h");
});

test("si jkanime no responde la Revisión se cancela, y lo guardado sigue a la vista", async ({
  opened: { site, api, window, reopen, otherDispositivo },
}) => {
  await follow(window);
  site.anime = { status: 503, html: "" };
  api.failing = null;

  const reopened = await reopen();

  await expect(strip(reopened)).toHaveText(
    "jkanime no responde Lo intentaremos otra vez en unos 15 min. Lo que sigues está guardado.",
    afterPause,
  );
  await expect(row(reopened)).toContainText("Último conocido: 12");
  await expect
    .poll(() => otherDispositivo("GET", "/revision"))
    .toMatchObject({ running: null, lastCompletedAt: null });
});

test("al cerrar la sesión o la app a mitad de una Revisión, suelta el candado", async ({
  opened: { site, api, app, window, reopen, otherDispositivo },
}) => {
  const running = async () => (await otherDispositivo("GET", "/revision")).running;
  await follow(window);
  site.heldAnime = new Promise(() => {});
  api.failing = null;
  const restoreClock = await skipToNextCheck(app);
  await expect.poll(running, { timeout: 20_000 }).toBe("elsewhere");
  await restoreClock();

  // `reopen` cierra la app antes de volver a abrirla. La Revisión empieza otra vez enseguida.
  const locks: unknown[] = [];
  const closed = app.waitForEvent("close").then(async () => locks.push(await running()));
  const reopened = await reopen();
  await closed;
  expect(locks).toEqual([null]);

  await expect(strip(reopened)).toHaveText("Revisando jkanime 0 de 1 Anime");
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
