import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import type { RequestListener } from "node:http";
import { join } from "node:path";
import { type ElectronApplication, expect, type Locator, type Page } from "@playwright/test";
import { colaRecheckMs } from "@rice-anime/shared";
import { bmp, inspect, sampleHls, sampleMp4 } from "../src/main/descargas/testing.ts";
import {
  activateDownloads,
  card,
  follow,
  newFolder,
  type Opened,
  panel,
  pickFolder,
  skipToNextCheck,
  test,
} from "./anime-fixtures.ts";
import { episodioPage } from "./fake-jkanime.ts";
import { fakeServidor } from "./fake-servidor.ts";
import {
  answerImages,
  catchNotifications,
  clickNotification,
  closeWindow,
  focusLater,
  freeBytesReads,
  home,
  notifications,
  quitFromTray,
  setFocused,
  setFreeBytes,
  trayImage,
  trayText,
  verificationPage,
} from "./fixtures.ts";
import { board, button, casillas, dock, searchInJkanime, teEsperan } from "./pantalla.ts";

const title = (window: Page) => window.getByRole("heading", { name: "Descargas", exact: true });

const enCurso = (window: Page) => window.getByRole("region", { name: "Descarga en curso" });

const upload = (...numbers: number[]) => ({
  title: "One Piece",
  imageUrl: null,
  description: null,
  tipo: null,
  estado: null,
  episodios: numbers.map((number) => ({ number })),
});

test("al seguir un Anime sus Episodios entran en la cola, del más antiguo al más nuevo", async ({
  opened: { site, app, window, reopen },
}) => {
  // La primera se queda leyendo la página de su Episodio.
  site.heldEpisodio = new Promise(() => {});
  const folder = await activateDownloads(app, window);
  await expect(dock(window)).toContainText("Al día");
  await follow(window, 9);

  await expect(dock(window)).toContainText("One Piece");
  await expect(dock(window)).toContainText("3 en cola");
  await expect(dock(window)).toContainText("Episodio 9, Bajando, Episodio de inicio");
  // Con unos resultados a la vista, los reemplaza.
  await button(window, "Ver Descargas").click();
  await expect(title(window)).toBeVisible();
  await expect(dock(window)).toHaveCount(0);
  const main = window.getByRole("main");
  await expect(main).toContainText(`En ${folder}, `);
  await expect(main).toContainText("libres. Actualizado ahora. Ajustes");
  await expect(casillas(window)).toHaveText([
    /^Episodio 9, Bajando, Episodio de inicio/,
    /^Episodio 10, En cola/,
    /^Episodio 11, En cola/,
    /^Episodio 12, En cola/,
  ]);

  await casillas(window).nth(1).click();
  await expect(casillas(window).nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(board(window).getByRole("status")).toHaveText(
    "Episodio 10. En cola Baja en cuanto terminen los anteriores.",
  );
  await board(window).getByRole("button", { name: "One Piece", exact: true }).click();
  await panel(window).getByRole("button", { name: "Dejar de ver" }).click();
  await panel(window).getByRole("button", { name: "Cerrar" }).click();
  await expect(main).toContainText("Todavía no hay nada que descargar");
  await button(window, "Volver a Estoy viendo").click();
  await expect(home(window)).toBeVisible();
  await expect(dock(window)).toContainText("Al día");

  await searchInJkanime(window, "one piece");
  await follow(window, 12);
  const reopened = await reopen();
  await expect(dock(reopened)).toContainText("Episodio 12, Bajando");
});

test("la línea de lo que lleva no se sale de su casilla, ni en las esquinas", async ({
  opened: { site, app, window },
}) => {
  site.heldEpisodio = new Promise(() => {});
  await activateDownloads(app, window);
  await follow(window, 9);
  const bajando = (region: Locator) =>
    region.locator("[style*='--percent']").filter({ hasText: "Bajando" });

  await expect(bajando(dock(window))).toBeVisible();
  expect(await lineaFuera(app, window, bajando(dock(window)))).toEqual([]);
  await button(window, "Ver Descargas").click();
  await expect(bajando(enCurso(window))).toBeVisible();
  expect(await lineaFuera(app, window, bajando(enCurso(window)))).toEqual([]);
});

/** Lo que pinta la línea fuera de la forma de su casilla, con lo que lleve de 1 a 100, como "2 %: 4,55" (x, y). */
async function lineaFuera(app: ElectronApplication, window: Page, casilla: Locator) {
  // Sin los pétalos, ni nada a medio animar.
  await window.emulateMedia({ reducedMotion: "reduce" });
  const box = await casilla.boundingBox();
  if (!box) throw new Error("La casilla no está a la vista");
  const margin = 4;
  const clip = {
    x: Math.floor(box.x) - margin,
    y: Math.floor(box.y) - margin,
    width: Math.ceil(box.width) + 2 * margin,
    height: Math.ceil(box.height) + 2 * margin,
  };
  /** La casilla con ese estilo, píxel a píxel. */
  const draw = async (style: Record<string, string>) => {
    await casilla.evaluate((element: HTMLElement, style) => {
      for (const [name, value] of Object.entries(style)) element.style.setProperty(name, value);
    }, style);
    const png = (await window.screenshot({ clip })).toString("base64");
    const pixels = await app.evaluate(
      ({ nativeImage }, png) =>
        nativeImage.createFromBuffer(Buffer.from(png, "base64")).toBitmap().toString("base64"),
      png,
    );
    return Buffer.from(pixels, "base64");
  };
  // Dibujar dos veces lo mismo puede cambiar un poco un borde: eso no se ve, y arriba no hay línea.
  const visible = 16;
  const base = clip.height - margin - 12;
  /** Los píxeles de la base que se ven distintos, como "4,55". */
  const changed = (one: Buffer, other: Buffer) => {
    const width = one.length / 4 / clip.height;
    const found = new Set<string>();
    for (const [at, value] of one.entries()) {
      const pixel = Math.floor(at / 4);
      const y = Math.floor(pixel / width);
      if (y < base || Math.abs(value - (other[at] ?? 0)) < visible) continue;
      found.add(`${pixel % width},${y}`);
    }
    return found;
  };

  // Su forma: lo que cambia al rellenarla.
  const empty = await draw({ "--percent": "0%", "box-shadow": "none" });
  const shape = changed(empty, await draw({ background: "magenta" }));
  await draw({ background: "none" });
  const outside: string[] = [];
  for (const percent of [1, 2, 5, 50, 99, 100]) {
    const line = changed(empty, await draw({ "--percent": `${percent}%` }));
    if (percent >= 5) expect(line.size).toBeGreaterThan(0);
    const beyond = [...line].filter((pixel) => !shape.has(pixel));
    if (beyond.length > 0) outside.push(`${percent} %: ${beyond.join(" ")}`);
  }
  return outside;
}

test("Actualizar y la Sincronización periódica refrescan la cola sin abrir jkanime", async ({
  opened: { site, api, app, window, otherDispositivo },
}) => {
  await activateDownloads(app, window);
  await follow(window, 12);
  await button(window, "Ver Descargas").click();
  await expect(casillas(window)).toHaveCount(1);
  // La Revisión que empieza al abrir puede leer jkanime: que termine antes de contar.
  await expect.poll(() => api.requests).toContain("POST /revision/end");
  // Las páginas de Episodio son de las Descargas, no de la Sincronización.
  const visits = () => site.requests.filter((url) => !/\/\d[\d.]*\/$/.test(url)).length;
  const before = visits();

  await otherDispositivo("PUT", "/fichas/jkanime/one-piece", upload(13));
  await button(window, "Actualizar").click();
  await expect(casillas(window)).toHaveCount(2);
  await expect(button(window, "Actualizar")).toBeEnabled();

  await otherDispositivo("PUT", "/fichas/jkanime/one-piece", upload(14, 14.5));
  const restoreClock = await skipToNextCheck(app);
  await expect(casillas(window)).toHaveCount(3, { timeout: 15_000 });
  await restoreClock();

  expect(visits()).toBe(before);
});

test("al actualizar con el teclado, el foco no se pierde", async ({
  opened: { api, app, window },
}) => {
  await activateDownloads(app, window);
  await button(window, "Ver Descargas").click();
  await expect(button(window, "Actualizar")).toBeEnabled();
  const { promise, resolve } = Promise.withResolvers<void>();
  // Solo se retienen las que fallan.
  api.failing = "GET /descargas";
  api.held = promise;
  await button(window, "Actualizar").press("Enter");
  await expect(button(window, "Actualizando")).toBeDisabled();
  await expect(button(window, "Actualizando")).toBeFocused();
  // Lo de la última vez sigue a la vista.
  await expect(window.getByText(/^Actualizado /)).toBeVisible();
  await expect(window.getByText("Buscando qué le toca a esta PC")).toHaveClass("visually-hidden");
  resolve();
  await expect(button(window, "Actualizar")).toBeEnabled();
  await expect(button(window, "Actualizar")).toBeFocused();
});

test("sin conexión conserva la cola y lo dice; si la API falla, deja actualizar", async ({
  opened: { site, api, app, window },
}) => {
  // La primera se queda leyendo la página de su Episodio.
  site.heldEpisodio = new Promise(() => {});
  await activateDownloads(app, window);
  await follow(window, 11);
  await button(window, "Ver Descargas").click();
  await expect(casillas(window)).toHaveCount(2);
  const main = window.getByRole("main");

  api.failing = "GET /descargas";
  await button(window, "Actualizar").click();
  await expect(main).toContainText("No sabemos si hay Episodios nuevos.");
  api.failing = null;
  await button(window, "Actualizar").click();
  await expect(main).toContainText("Actualizado ahora.");

  api.offline = true;
  await focusLater(app);
  await expect(main).toContainText("Lo que ya está en cola sigue bajando.");
  await expect(main).toContainText("No sabemos si hay Episodios nuevos.");
  await expect(button(window, "Actualizar")).toBeDisabled();
  await expect(casillas(window)).toHaveCount(2);
});

test("mientras carga muestra Skeletons, y si no se pudo cargar lo dice", async ({
  opened: { api, app, window, reopen },
}) => {
  await activateDownloads(app, window);
  const { promise, resolve } = Promise.withResolvers<void>();
  api.held = promise;
  api.failing = "GET /descargas";

  const reopened = await reopen();
  await expect(home(reopened)).toBeVisible();
  await expect(dock(reopened)).toHaveCount(0);
  resolve();
  await expect(dock(reopened)).toContainText("No pudimos comprobar qué le toca a esta PC.");
  await button(reopened, "Ver Descargas").click();
  await expect(reopened.getByRole("alert")).toHaveText(
    "No pudimos comprobar qué le toca a esta PC.",
  );

  api.failing = null;
  await button(reopened, "Actualizar").click();
  await expect(reopened.getByRole("main")).toContainText("Todavía no hay nada que descargar");
});

test("si se desactiva la descarga, Descargas ofrece activarla", async ({
  opened: { site, app, window },
}) => {
  // Se queda en la cola, leyendo la página de su Episodio.
  site.heldEpisodio = new Promise(() => {});
  await activateDownloads(app, window);
  await follow(window, 12);
  await button(window, "Ver Descargas").click();
  await button(window, "Ajustes").click();
  await window.getByRole("switch", { name: "Esta PC descarga episodios" }).click();
  await window.keyboard.press("Escape");

  await expect(title(window)).toBeVisible();
  await expect(window.getByRole("main")).toContainText("Esta PC no descarga episodios");
  await expect(casillas(window)).toHaveCount(0);
  await pickFolder(app, newFolder("Series"));
  await button(window, "Activar en Ajustes").click();
  await expect(window.getByRole("dialog", { name: "Ajustes" })).toBeVisible();
});

test("baja sola lo que le toca, avisa, y no lo vuelve a bajar aunque se borre", async ({
  opened: { site, api, app, window, reopen },
  startApi,
}) => {
  const servidor = fakeServidor();
  const player = await startApi(servidor.listener);
  site.episodio = episodioPage({ Mp4upload: `${player}/directo` });
  const page = Promise.withResolvers<void>();
  const video = Promise.withResolvers<void>();
  site.heldEpisodio = page.promise;
  servidor.held = video.promise;
  await catchNotifications(app);
  const folder = await activateDownloads(app, window);
  await follow(window, 11);

  await expect(dock(window)).toContainText("Buscando el enlace");
  await expect(dock(window)).toContainText("1 en cola");
  await button(window, "Ver Descargas").click();
  await expect(enCurso(window)).toContainText("Buscando el enlace del video");
  page.resolve();
  await expect(enCurso(window)).toContainText("50 %");
  await expect(enCurso(window)).toContainText("1,5 MB de 3 MB.");
  await expect(enCurso(window)).toContainText("Episodio 11, Bajando, Episodio de inicio");
  await expect(board(window)).toContainText("1 bajando, 1 en cola");
  await casillas(window).first().click();
  await expect(board(window).getByRole("status")).toHaveText("Episodio 11. Bajando");
  await button(window, "Volver a Estoy viendo").click();
  await expect(dock(window)).toContainText("Bajando, 50 %");
  video.resolve();

  await expect(dock(window)).toContainText("Al día Lo último: One Piece, Episodio 12");
  const files = join(folder, "One Piece");
  expect(readdirSync(files)).toEqual(["11.mp4", "12.mp4"]);
  expect(readFileSync(join(files, "11.mp4"))).toHaveLength(servidor.size);
  expect(await notifications(app)).toEqual([
    ["Episodio descargado", "One Piece, Episodio 11"],
    ["Episodio descargado", "One Piece, Episodio 12"],
  ]);
  await expect
    .poll(() => api.requests.filter((request) => request === "POST /descargas/terminadas"))
    .toHaveLength(2);

  await clickNotification(app, "Episodio descargado");
  await expect(title(window)).toBeVisible();
  await expect(board(window)).toContainText("Al día");
  await casillas(window).first().click();
  await expect(board(window).getByRole("status")).toContainText("Episodio 11. Descargado Bajó");
  // Su dirección abre la carpeta, con el video seleccionado.
  await app.evaluate(({ shell }) => {
    const shown: string[] = [];
    Object.assign(globalThis, { shown });
    shell.showItemInFolder = (path) => void shown.push(path);
  });
  const path = join(files, "11.mp4");
  await button(window, `Abrir la carpeta del Episodio 11: ${path}`).click();
  await expect
    .poll(() => app.evaluate(() => (globalThis as unknown as { shown: string[] }).shown))
    .toEqual([path]);

  rmSync(join(files, "11.mp4"));
  const reopened = await reopen();
  await expect(dock(reopened)).toContainText("Al día Lo último: One Piece, Episodio 12");
  await button(reopened, "Ver Descargas").click();
  await button(reopened, "Actualizar").click();
  await expect(button(reopened, "Actualizar")).toBeEnabled();
  expect(servidor.downloads).toBe(2);
  expect(existsSync(join(files, "11.mp4"))).toBe(false);

  // Lo dice sin abrirse en él, porque borrar lo ya visto es normal, y solo lo baja si se le pide.
  await expect(board(reopened)).toContainText("1 no está");
  await expect(board(reopened).getByRole("status")).toHaveCount(0);
  await board(reopened)
    .getByRole("button", { name: /^Episodio 11, No está en la carpeta/ })
    .click();
  await expect(board(reopened).getByRole("status")).toHaveText(
    "Episodio 11. No está en la carpeta Se borró o se movió. No se baja solo otra vez.",
  );
  await button(reopened, "Volver a descargar").click();
  await expect(board(reopened).getByRole("status")).toContainText("Episodio 11. Descargado Bajó");
  expect(servidor.downloads).toBe(3);
  expect(readFileSync(join(files, "11.mp4"))).toHaveLength(servidor.size);
});

test("el Detalle dice qué hay de cada Episodio en esta PC, y ahí se vuelve a descargar", async ({
  opened,
  startApi,
}) => {
  const { api, app, window } = opened;
  const { servidor, release, files } = await openHalfway(opened, startApi);
  release();
  await follow(window, 11);
  await expect(dock(window)).toContainText("Al día Lo último: One Piece, Episodio 12");
  const followed = window.getByRole("button", { name: "One Piece Estoy viendo", exact: true });
  const status = panel(window).locator("[aria-pressed=true]");
  const told = panel(window)
    .getByRole("status")
    .filter({ hasText: /^Episodio / });
  const casilla = (name: RegExp) => panel(window).getByRole("button", { name });
  const again = panel(window).getByRole("button", { name: "Volver a descargar" });

  // Al abrirlo se comprueba el disco, sin esperar a una Sincronización.
  writeFileSync(join(files, "11.mp4"), "otra cosa");
  await followed.click();
  await expect(panel(window)).toContainText("En esta PC: 1 descargado");
  await expect(status).toHaveText("Episodio 11, El archivo cambió, Episodio de inicio11");
  // La leyenda explica las familias que hay a la vista: "En camino" no está.
  await expect(
    panel(window).getByText("Episodio de inicioDescargadoNecesita atenciónNo se descarga"),
  ).toBeVisible();
  await expect(told).toHaveText(
    "Episodio 11. El archivo cambió Ya no pesa lo mismo que cuando lo bajamos.",
  );
  await casilla(/^Episodio 10, Sin descargar/).click();
  await expect(told).toHaveText(
    "Episodio 10. Sin descargar Es anterior al 11, tu Episodio de inicio.",
  );
  await casilla(/^Episodio 11/).click();
  expect(servidor.downloads).toBe(2);
  await again.click();
  await expect(told).toContainText("Episodio 11. Descargado Bajó");
  await expect(window.locator(":focus")).toHaveText(/^Episodio 11\. /);
  await expect(panel(window)).toContainText("En esta PC: 2 descargados");
  expect(servidor.downloads).toBe(3);
  expect(readFileSync(join(files, "11.mp4"))).toHaveLength(servidor.size);

  // Uno que no creó la app no se toca, y se explica.
  rmSync(join(files, "12.mp4"));
  writeFileSync(join(files, "Episodio 12.mkv"), "del Usuario");
  await casilla(/^Episodio 12/).click();
  await again.click();
  await expect(told).toHaveText(
    "Episodio 12. Ya hay un archivo que no creó la app Es Episodio 12.mkv y no lo vamos a sobrescribir. Muévelo o cámbiale el nombre, y reintenta.",
  );
  await expect(panel(window)).toContainText("En esta PC: 1 descargado, 1 falló");
  expect(readdirSync(files).toSorted()).toEqual(["11.mp4", "Episodio 12.mkv"]);
  expect(readFileSync(join(files, "Episodio 12.mkv"), "utf8")).toBe("del Usuario");
  expect(servidor.downloads).toBe(3);

  // Al dejar de seguirlo y volver a seguirlo, lo que ya bajó no se repite.
  rmSync(join(files, "Episodio 12.mkv"));
  await panel(window).getByRole("button", { name: "Dejar de ver" }).click();
  await panel(window).getByRole("button", { name: "Cerrar" }).click();
  await follow(window, 11);
  await followed.click();
  await expect(casilla(/^Episodio 11, Descargado/)).toBeVisible();
  expect(servidor.downloads).toBe(3);

  // Sin conexión no se puede pedir.
  api.offline = true;
  await skipToNextCheck(app);
  await expect(panel(window)).toContainText(
    "Para seguir, cambiar el inicio, dejar de ver, cambiar una Ficha, pedir una Descarga o validar hace falta conexión con la API.",
  );
  await casilla(/^Episodio 11/).click();
  await expect(again).toBeDisabled();
});

test("pasa al siguiente Servidor de video sin pulsar en el que pide una persona", async ({
  opened: { site, app, window },
  startApi,
}) => {
  test.setTimeout(60_000);
  const servidor = fakeServidor();
  const player = await startApi(servidor.listener);
  site.episodio = episodioPage({
    Mp4upload: `${player}/no-existe`,
    VOE: `${player}/persona`,
    Streamwish: `${player}/con-clic`,
  });
  const folder = await activateDownloads(app, window);
  await follow(window, 12);

  await expect(dock(window)).toContainText("Buscando el enlace en jkanime");
  await expect(dock(window)).toContainText("Lo último: One Piece, Episodio 12", {
    timeout: 20_000,
  });
  expect(readdirSync(join(folder, "One Piece"))).toEqual(["12.mp4"]);
  expect(servidor.personClicks).toBe(0);
  // Las ventanas de los reproductores ya se cerraron.
  const count = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
  await expect.poll(count).toBe(1);
});

test("si el reproductor dice que el video se eliminó, pasa enseguida al siguiente", async ({
  opened: { site, app, window },
  startApi,
}) => {
  const servidor = fakeServidor();
  const player = await startApi(servidor.listener);
  site.episodio = episodioPage({ Mp4upload: `${player}/eliminado`, VOE: `${player}/directo` });
  const folder = await activateDownloads(app, window);
  await follow(window, 12);

  // Sin reconocerlo se esperaría un minuto, y otro al reintentar.
  await expect(dock(window)).toContainText("Lo último: One Piece, Episodio 12", {
    timeout: 25_000,
  });
  expect(readdirSync(join(folder, "One Piece"))).toEqual(["12.mp4"]);
});

test("compara los Servidores y baja el de más calidad, aunque sea HLS y de un reproductor de jkanime", async ({
  opened: { site, app, window },
  startApi,
}, testInfo) => {
  test.setTimeout(60_000);
  const dir = testInfo.outputPath("videos");
  mkdirSync(dir);
  const disguised = Object.entries(sampleHls(dir, "mejor", { size: "1280x720" })).map(
    ([path, file]) => [path, path.endsWith(".ts") ? Buffer.concat([bmp, file]) : file] as const,
  );
  const files: Record<string, Buffer> = {
    "/v.mp4": sampleMp4(dir, "640x360"),
    ...sampleHls(dir, "peor"),
    ...Object.fromEntries(disguised),
  };
  const rest = Promise.withResolvers<void>();
  const origin = await startApi(async ({ url = "" }, response) => {
    const player = /^\/ver(\/.*)$/.exec(url)?.[1];
    if (player) {
      const html = player.endsWith(".mp4")
        ? `<video src="${player}" autoplay muted></video>`
        : `<script>fetch("${player}")</script>`;
      return response.setHeader("content-type", "text/html").end(html);
    }
    // Sin el último segmento, la Descarga queda a la vista.
    if (url === "/mejor-3.ts") await rest.promise;
    response.setHeader("access-control-allow-origin", "*");
    response.writeHead(files[url] ? 200 : 404).end(files[url]);
  });
  const players = { Mp4upload: `${origin}/ver/v.mp4`, VOE: `${origin}/ver/peor.m3u8` };
  site.episodio = episodioPage(players, "0.01 MB");
  // Magi pide la verificación: como los demás ya dan el video, no se espera.
  site.players = { um: `<script>fetch("${origin}/mejor.m3u8")</script>`, umv: null };
  const folder = await activateDownloads(app, window);
  await follow(window, 12);

  await button(window, "Ver Descargas").click();
  await expect(enCurso(window)).toContainText("no dice cuánto pesa el archivo", {
    timeout: 20_000,
  });
  await expect(enCurso(window)).not.toContainText("%");
  rest.resolve();
  await expect(board(window)).toContainText("Al día", { timeout: 20_000 });
  const saved = join(folder, "One Piece", "12.mp4");
  expect(inspect(saved)).toMatchObject({ height: 720, seconds: 4, frames: 96 });
  const userData = testInfo.outputPath("user-data");
  const registro = readdirSync(userData).find((name) => name.startsWith("descargas-")) ?? "";
  expect(JSON.parse(readFileSync(join(userData, registro), "utf8"))).toMatchObject([
    { status: "completed", videoServer: "Desu" },
  ]);
  await expect(button(window, "Pasar verificación")).toHaveCount(0);
  // Una para leer los Servidores, y otra con los reproductores.
  expect(site.requests.filter((url) => url === "/one-piece/12/")).toHaveLength(2);
});

test("sin internet la cola espera sin fallar ni avisar, y sigue sola cuando vuelve", async ({
  opened,
  startApi,
}) => {
  const { app, window, internet } = opened;
  const { release, files } = await openHalfway(opened, startApi);
  release();
  await card(window).click();
  await expect(panel(window).getByRole("button", { name: "Estoy viendo" })).toBeEnabled();
  await panel(window).getByRole("button", { name: "Cerrar" }).click();
  internet.isDown = true;
  await follow(window, 11);

  await expect(dock(window)).toContainText(
    "No hay conexión a internet La cola sigue sola cuando vuelva",
  );
  await expect(dock(window)).toContainText("1 en cola");
  await button(window, "Ver Descargas").click();
  await expect(enCurso(window)).toContainText("No hay conexión a internet");
  await expect(enCurso(window)).toContainText("La cola sigue sola cuando vuelva");
  await enCurso(window).getByRole("button", { name: "Comprobar de nuevo" }).click();
  await expect(enCurso(window)).toContainText("No hay conexión a internet");
  expect(await notifications(app)).toEqual([]);

  internet.isDown = false;
  // Sin pulsar nada.
  await expect(casillas(window)).toHaveText(
    [/^Episodio 11, Descargado/, /^Episodio 12, Descargado/],
    { timeout: colaRecheckMs + 15_000 },
  );
  expect(readdirSync(files)).toEqual(["11.mp4", "12.mp4"]);
  expect(await notifications(app)).toHaveLength(2);
});

test("con menos de 10 GB libres la cola espera, avisa una vez y dice cuánto falta, y sigue sola", async ({
  opened,
  startApi,
}) => {
  const { site, app, window } = opened;
  const servidor = fakeServidor();
  site.episodio = episodioPage({ Mp4upload: `${await startApi(servidor.listener)}/directo` });
  await catchNotifications(app);
  await setFreeBytes(app, 6.2 * 1024 ** 3);
  const folder = await activateDownloads(app, window);
  await follow(window, 12);

  // En Windows dice de qué disco se trata.
  const drive = /^[a-z]:/i.exec(folder)?.[0] ?? "el disco";
  const missing = "Faltan 3,8 GB para llegar a 10 GB libres";
  await expect(dock(window)).toContainText(`Queda poco espacio en ${drive}`);
  await button(window, "Ver Descargas").click();
  await expect(enCurso(window)).toContainText(missing);
  const reads = await freeBytesReads(app);
  await enCurso(window).getByRole("button", { name: "Comprobar de nuevo" }).click();
  // Si aún no lo hubiera mirado, vería el espacio de después y la cola seguiría antes de pulsar otra vez.
  await expect.poll(() => freeBytesReads(app)).toBeGreaterThan(reads);
  await expect(enCurso(window)).toContainText(missing);
  expect(site.requests).not.toContain("/one-piece/12/");
  expect(readdirSync(folder)).toEqual([]);

  await setFreeBytes(app, 10 * 1024 ** 3);
  await enCurso(window).getByRole("button", { name: "Comprobar de nuevo" }).click();
  await expect(casillas(window)).toHaveText([/^Episodio 12, Descargado/]);
  expect(readdirSync(join(folder, "One Piece"))).toEqual(["12.mp4"]);
  expect(await notifications(app)).toEqual([
    [`Queda poco espacio en ${drive}`, `${missing}. La cola sigue sola cuando los haya.`],
    ["Episodio descargado", "One Piece, Episodio 12"],
  ]);
});

test("con la verificación pendiente lo demás sigue bajando, y al pasarla siguen los que esperaban", async ({
  opened: { site, app, window, jkanimeUrl, reopenApp },
  startApi,
}) => {
  test.setTimeout(60_000);
  const servidor = fakeServidor();
  const video = Promise.withResolvers<void>();
  servidor.held = video.promise;
  const origin = await startApi(servidor.listener);
  site.episodio = episodioPage({ Mp4upload: `${origin}/directo` });
  // Del primero solo sirve un reproductor de jkanime, que pide la verificación.
  const { status, html } = episodioPage({ Mp4upload: `${origin}/no-existe` });
  site.otherEpisodios[9] = { status, html: html.replace("/jkplayer/um?", "/jkplayer/propio?") };
  site.players = { propio: `<video src="${origin}/video.mp4" autoplay muted></video>` };
  site.protectsPlayers = true;
  await catchNotifications(app);
  await setFocused(app, false);
  const folder = await activateDownloads(app, window);
  await follow(window, 9);

  await expect(dock(window)).toContainText("Episodio 10, Bajando", { timeout: 20_000 });
  await expect(dock(window)).toContainText("2 en cola1 te espera");
  await expect(window.getByRole("status").first()).toHaveText(
    "jkanime pide una verificación 1 Episodio la espera. Lo demás sigue bajando.",
  );
  const asked = async () =>
    (await notifications(app)).filter(([title]) => title?.includes("verificación"));
  await expect
    .poll(asked)
    .toEqual([
      ["Hay que pasar la verificación de jkanime", "1 Episodio la espera. Lo demás sigue bajando."],
    ]);
  await button(window, "Ver Descargas").click();
  await expect(teEsperan(window)).toContainText(
    "Los demás siguen bajando, y estos no cuentan como fallidos.",
  );
  await expect(teEsperan(window)).toContainText("Pásala una vez y sigue solo.");
  await expect(board(window)).toContainText("Los que te esperan no la detienen.");

  // Ahora la pide todo jkanime. El que baja termina, y los que siguen también esperan.
  site.protected = true;
  video.resolve();
  await expect(casillas(window)).toHaveText(
    [
      /^Episodio 9, Te espera, Episodio de inicio/,
      /^Episodio 10, Descargado/,
      /^Episodio 11, Te espera/,
      /^Episodio 12, Te espera/,
    ],
    { timeout: 20_000 },
  );
  await expect(teEsperan(window)).toContainText("No hay nada más en cola.");
  await expect(teEsperan(window)).toContainText("Pásala una vez y siguen solos los 3.");
  await expect(region(window, "Fallidas")).toHaveCount(0);
  await casillas(window).nth(3).click();
  await expect(board(window).getByRole("status")).toHaveText(
    "Episodio 12. Espera la verificación de jkanime Al pasarla baja solo.",
  );
  // Con la verificación ya pendiente, el último no abrió jkanime, y no se insistió.
  const visits = (number: number) =>
    site.requests.filter((url) => url === `/one-piece/${number}/`).length;
  expect([visits(11), visits(12)]).toEqual([1, 0]);
  expect(await asked()).toHaveLength(1);
  const files = join(folder, "One Piece");
  expect(readdirSync(files)).toEqual(["10.mp4"]);

  // Al cerrar y abrir la app siguen en la cola.
  const reopenedApp = await reopenApp();
  const reopened = await reopenedApp.firstWindow();
  await answerImages(reopened);
  await expect(dock(reopened)).toContainText("3 Episodios te esperanNo hay nada más en cola.");
  await button(reopened, "Ver Descargas").click();
  await teEsperan(reopened).getByRole("button", { name: "Pasar verificación" }).click();
  const verification = await verificationPage(reopenedApp, jkanimeUrl);
  await verification.getByRole("link", { name: "Verifique que es un ser humano" }).click();
  await expect(teEsperan(reopened)).toHaveCount(0);
  await expect(title(reopened)).toBeFocused();
  await expect(reopened.getByRole("main")).toContainText("Esta PC tiene todos los Episodios", {
    timeout: 20_000,
  });
  expect(readdirSync(files)).toEqual(["09.mp4", "10.mp4", "11.mp4", "12.mp4"]);
  expect(servidor.downloads).toBe(4);
});

test("al desactivar la descarga se detiene la que está en curso", async ({
  opened: { site, app, window },
  startApi,
}) => {
  const servidor = fakeServidor();
  servidor.held = new Promise(() => {});
  site.episodio = episodioPage({ Mp4upload: `${await startApi(servidor.listener)}/directo` });
  const folder = await activateDownloads(app, window);
  await follow(window, 11);
  await button(window, "Ver Descargas").click();
  await expect(enCurso(window)).toContainText("50 %");
  await button(window, "Ajustes").click();
  await window.getByRole("switch", { name: "Esta PC descarga episodios" }).click();
  await window.keyboard.press("Escape");

  await expect(window.getByRole("main")).toContainText("Esta PC no descarga episodios");
  await expect(enCurso(window)).toHaveCount(0);
  expect(readdirSync(join(folder, "One Piece"))).toEqual(["11.part"]);
  expect(servidor.downloads).toBe(1);
});

/** Un Servidor de video que entrega la mitad y espera, con la app ya descargando en `folder`. */
async function openHalfway(
  { site, app, window }: Pick<Opened, "site" | "app" | "window">,
  startApi: (listener: RequestListener) => Promise<string>,
) {
  const servidor = fakeServidor();
  const video = Promise.withResolvers<void>();
  servidor.held = video.promise;
  site.episodio = episodioPage({ Mp4upload: `${await startApi(servidor.listener)}/directo` });
  await catchNotifications(app);
  const folder = await activateDownloads(app, window);
  return { servidor, release: video.resolve, folder, files: join(folder, "One Piece") };
}

const region = (window: Page, name: string) => window.getByRole("region", { name });

test("Cancelar detiene la Descarga, que no vuelve sola; Reintentar la sigue donde quedó", async ({
  opened,
  startApi,
}) => {
  const { app, window, api } = opened;
  const { servidor, release, files } = await openHalfway(opened, startApi);
  await follow(window, 12);
  await button(window, "Ver Descargas").click();
  await expect(enCurso(window)).toContainText("50 %");
  await enCurso(window).getByRole("button", { name: "Cancelar" }).click();

  await expect(enCurso(window)).toHaveCount(0);
  await expect(board(window)).toContainText("1 cancelada");
  await casillas(window).first().click();
  await expect(board(window).getByRole("status")).toHaveText(
    "Episodio 12. Descarga cancelada La cancelaste. No se baja sola otra vez.",
  );
  expect(readdirSync(files)).toEqual(["12.part"]);
  await expect.poll(() => api.requests).toContain("POST /descargas/terminadas");
  await button(window, "Actualizar").click();
  await expect(button(window, "Actualizar")).toBeEnabled();
  await expect(board(window)).toContainText("1 cancelada");
  expect(servidor.downloads).toBe(1);

  release();
  await button(window, "Reintentar").click();
  await expect(casillas(window)).toHaveText([/^Episodio 12, Descargado/]);
  expect(servidor.starts).toEqual([0, servidor.resumeAt]);
  expect(readFileSync(join(files, "12.mp4"))).toHaveLength(servidor.size);
  expect(await notifications(app)).toEqual([["Episodio descargado", "One Piece, Episodio 12"]]);
});

test("una fallida avisa y dice por qué; al arreglarlo, Reintentar la baja", async ({
  opened,
  startApi,
}) => {
  const { app, window } = opened;
  const { release, files } = await openHalfway(opened, startApi);
  release();
  mkdirSync(files);
  writeFileSync(join(files, "12.part"), "del Usuario");
  await follow(window, 12);

  await expect(dock(window)).toContainText("1 falló");
  expect(await notifications(app)).toEqual([
    ["Descarga fallida", "One Piece, Episodio 12. Ya hay un archivo que no creó la app."],
  ]);
  await button(window, "Ver Descargas").click();
  const fallidas = region(window, "Fallidas");
  await expect(fallidas).toContainText(
    "Se intentan otra vez cuando muevas el archivo y pulses su botón.",
  );
  await expect(fallidas).toContainText("Episodio 12, Descarga fallida");
  await expect(fallidas).toContainText(
    "Ya hay un archivo que no creó la app. Es 12.part y no lo vamos a sobrescribir.",
  );
  await expect(board(window)).toContainText("1 falló");
  await expect(window.getByRole("main")).not.toContainText("Al día");
  expect(readFileSync(join(files, "12.part"), "utf8")).toBe("del Usuario");

  renameSync(join(files, "12.part"), join(files, "mio.txt"));
  await fallidas.getByRole("button", { name: "Reintentar" }).click();
  await expect(casillas(window)).toHaveText([/^Episodio 12, Descargado/]);
  await expect(fallidas).toHaveCount(0);
  await expect(window.getByRole("main")).toBeFocused();
  expect(readdirSync(files).toSorted()).toEqual(["12.mp4", "mio.txt"]);
});

test("con la ventana cerrada la Descarga sigue, y el icono de la bandeja lo dice", async ({
  opened,
  startApi,
}) => {
  const { app, window } = opened;
  const { release, files } = await openHalfway(opened, startApi);
  const icon = await trayImage(app);
  await follow(window, 12);
  await expect(dock(window)).toContainText("Bajando, 50 %");

  await closeWindow(app);
  expect(await trayText(app)).toBe("Bajando One Piece, Episodio 12");
  expect(await trayImage(app)).not.toBe(icon);
  release();

  await expect.poll(() => trayText(app)).toBe("rice-anime");
  expect(readdirSync(files)).toEqual(["12.mp4"]);
  expect(await notifications(app)).toContainEqual([
    "Episodio descargado",
    "One Piece, Episodio 12",
  ]);
});

test("al salir desde la bandeja y reabrir la app, la Descarga sigue donde se quedó", async ({
  opened,
  startApi,
}) => {
  const { app, window, reopen } = opened;
  const { servidor, release, files } = await openHalfway(opened, startApi);
  await follow(window, 12);
  await expect(dock(window)).toContainText("Bajando, 50 %");
  await quitFromTray(app);

  const reopened = await reopen();
  await button(reopened, "Ver Descargas").click();
  await expect(enCurso(reopened)).toContainText(
    "Siguió desde el 50 %, donde se quedó al cerrar la app.",
  );
  release();
  await expect(casillas(reopened)).toHaveText([/^Episodio 12, Descargado/]);
  expect(servidor.starts).toEqual([0, servidor.resumeAt]);
  expect(readdirSync(files)).toEqual(["12.mp4"]);
  expect(readFileSync(join(files, "12.mp4"))).toHaveLength(servidor.size);
});

test("sin la Carpeta raíz la cola espera, avisa una vez y sigue sola cuando vuelve", async ({
  opened,
  startApi,
}) => {
  const { app, window } = opened;
  const { release, folder, files } = await openHalfway(opened, startApi);
  release();
  renameSync(folder, `${folder} desconectada`);
  await follow(window, 11);

  await expect(dock(window)).toContainText(`No encontramos la Carpeta raíz ${folder} no está`);
  await expect(dock(window)).toContainText("1 en cola");
  await button(window, "Ver Descargas").click();
  await expect(enCurso(window)).toContainText(
    "Si es un disco externo, conéctalo y la cola sigue sola.",
  );
  await expect(enCurso(window).getByRole("button", { name: "Cambiar carpeta" })).toBeVisible();
  await expect(board(window)).toContainText("La cola espera a la Descarga en curso.");
  await button(window, "Actualizar").click();
  await expect(button(window, "Actualizar")).toBeEnabled();
  expect(await notifications(app)).toEqual([
    ["No encontramos la Carpeta raíz", `${folder} no está. Si es un disco externo, conéctalo.`],
  ]);

  renameSync(`${folder} desconectada`, folder);
  await button(window, "Actualizar").click();
  await expect(casillas(window)).toHaveText([
    /^Episodio 11, Descargado/,
    /^Episodio 12, Descargado/,
  ]);
  expect(readdirSync(files)).toEqual(["11.mp4", "12.mp4"]);
  expect(await notifications(app)).toHaveLength(3);
});
