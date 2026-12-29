import { isDeepStrictEqual } from "node:util";
import { type ElectronApplication, expect, type Page } from "@playwright/test";
import type { Theme } from "../src/shared/ipc.ts";
import { fakeApi } from "./fake-api.ts";
import {
  chooseInTray,
  closeWindow,
  home,
  loginButton,
  mainWindow,
  setFocused,
  setTheme,
  test,
  trayText,
  visibleWindows,
} from "./fixtures.ts";
import { dock } from "./pantalla.ts";

const petalos = (window: Page) => window.locator("canvas");

type Counted = { work: { frames: number; drawn: number } };

/** Cuenta desde ahora las imágenes que la página pide y lo que dibuja en un lienzo. */
const countWork = (window: Page) =>
  window.evaluate(() => {
    const work = { frames: 0, drawn: 0 };
    Object.assign(globalThis, { work });
    const { requestAnimationFrame } = globalThis;
    globalThis.requestAnimationFrame = (run) => {
      work.frames++;
      return requestAnimationFrame(run);
    };
    const { fill } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.fill = function (...args: unknown[]) {
      work.drawn++;
      Reflect.apply(fill, this, args);
    };
  });

/** Lo que hizo durante un segundo y medio. */
async function workDone(window: Page) {
  await window.evaluate(() => {
    Object.assign((globalThis as unknown as Counted).work, { frames: 0, drawn: 0 });
  });
  await window.waitForTimeout(1500);
  return window.evaluate(() => ({ ...(globalThis as unknown as Counted).work }));
}
const none = { frames: 0, drawn: 0 };

async function expectFalling(window: Page) {
  await expect.poll(async () => (await workDone(window)).drawn).toBeGreaterThan(100);
}

/** La luminancia de `--ink-secondary` en cada tema. */
const secondaryInk = { light: 0.0933, dark: 0.3916 };

/** Lo dibujado, como puntos de `[x, y, luminancia]`. */
const readPetalos = (window: Page) =>
  petalos(window).evaluate((canvas) => {
    const { width, height } = canvas as HTMLCanvasElement;
    const context = (canvas as HTMLCanvasElement).getContext("2d");
    const data = context?.getImageData(0, 0, width, height).data ?? [];
    const linear = (value = 0) => {
      const part = value / 255;
      return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
    };
    const points: [number, number, number][] = [];
    for (let index = 0; index < data.length; index += 4) {
      // Los bordes son medio transparentes, y quedan más cerca del color del fondo.
      if ((data[index + 3] ?? 0) < 255) continue;
      const [red, green, blue] = [data[index], data[index + 1], data[index + 2]];
      const luminance = 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
      points.push([(index / 4) % width, Math.floor(index / 4 / width), luminance]);
    }
    return { width, height, points };
  });

test.describe("con la sesión iniciada", () => {
  let app: ElectronApplication;
  let window: Page;
  test.beforeEach(async ({ openApp, startApi }) => {
    app = await openApp(await startApi(fakeApi().listener), { sessionToken: "t" });
    window = await app.firstWindow();
    await expect(home(window)).toBeVisible();
    await setTheme(window, "dark");
    await expect(petalos(window)).toBeAttached();
  });

  test("caen por toda la ventana, detrás de todo y sin cambiar el tamaño de nada", async () => {
    await window.setViewportSize({ width: 1100, height: 720 });
    const size = () =>
      window.evaluate(() => {
        const { scrollWidth, scrollHeight, clientWidth, clientHeight } = document.documentElement;
        return { scrollWidth, scrollHeight, clientWidth, clientHeight };
      });
    const withPetalos = await size();
    const quarters = async () => {
      const { width, height, points } = await readPetalos(window);
      return new Set(points.map(([x, y]) => `${x < width / 2} ${y < height / 2}`)).size;
    };
    // Desde el principio, y no solo por donde entran.
    expect(await quarters()).toBe(4);

    await expect(petalos(window).locator("..")).toHaveAttribute("aria-hidden", "true");
    const hit = await window.evaluate(() => {
      const tags = new Set<string | undefined>();
      for (let x = 5; x < innerWidth; x += 20) {
        for (let y = 5; y < innerHeight; y += 20) {
          tags.add(document.elementFromPoint(x, y)?.tagName);
        }
      }
      return [...tags];
    });
    expect(hit).not.toContain("CANVAS");

    // Un lienzo todo rojo se ve en el fondo, y no sobre el pie.
    const footer = dock(window);
    const before = await footer.screenshot();
    await petalos(window).evaluate((canvas) => {
      globalThis.requestAnimationFrame = () => 0;
      const context = (canvas as HTMLCanvasElement).getContext("2d");
      context?.setTransform(1, 0, 0, 1, 0, 0);
      Object.assign(context ?? {}, { globalAlpha: 1, fillStyle: "red" });
      context?.fillRect(0, 0, 9999, 9999);
    });
    const page = await window.screenshot({ path: test.info().outputPath("rojo.png") });
    expect((await footer.screenshot()).equals(before)).toBe(true);
    expect(page.equals(await window.screenshot())).toBe(true);

    await window.emulateMedia({ reducedMotion: "reduce" });
    await expect(petalos(window)).toHaveCount(0);
    expect(await size()).toEqual(withPetalos);
  });

  test("con la ventana oculta, minimizada o en la bandeja no hacen nada, y al volver siguen", async () => {
    await countWork(window);
    await expectFalling(window);
    // Con un límite: ni a la frecuencia de la pantalla, ni más de una petición por imagen.
    expect((await workDone(window)).frames).toBeLessThanOrEqual(60);

    await closeWindow(app);
    await expect.poll(() => visibleWindows(app)).toBe(0);
    await expect.poll(() => workDone(window)).toEqual(none);
    const before = await readPetalos(window);
    await window.waitForTimeout(3000);
    expect(await readPetalos(window)).toEqual(before);

    await chooseInTray(app, "Abrir rice-anime");
    await expect.poll(() => visibleWindows(app)).toBe(1);
    await expectFalling(window);

    await (await mainWindow(app)).evaluate((own) => own.minimize());
    await expect.poll(() => workDone(window)).toEqual(none);
    await (await mainWindow(app)).evaluate((own) => own.restore());
    await expectFalling(window);
    // Un solo bucle, aunque se haya parado y seguido dos veces.
    expect((await workDone(window)).frames).toBeLessThanOrEqual(60);
  });

  test("con otro programa delante siguen, y si la tapa del todo se paran donde estaban", async () => {
    await setFocused(app, false);
    await countWork(window);
    await expectFalling(window);

    // Playwright le dice a la página que siempre se ve: aquí se le dice lo que Chromium con la ventana tapada.
    const setCovered = (isCovered: boolean) =>
      window.evaluate(
        (state) => {
          Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
          document.dispatchEvent(new Event("visibilitychange"));
        },
        isCovered ? "hidden" : "visible",
      );
    await setCovered(true);
    const before = await readPetalos(window);
    expect(await workDone(window)).toEqual(none);
    expect(await readPetalos(window)).toEqual(before);
    await setCovered(false);
    await expectFalling(window);
  });

  test("al cambiar de tema son los mismos, donde estaban, con otros colores", async () => {
    // Se paran, para poder compararlos.
    await window.evaluate(() => {
      globalThis.requestAnimationFrame = () => 0;
    });
    let last = await readPetalos(window);
    /** Cambia el tema y espera a que se vuelvan a dibujar. */
    const repaint = async (theme: Theme) => {
      const before = last;
      await setTheme(window, theme);
      await expect
        .poll(async () => {
          last = await readPetalos(window);
          return isDeepStrictEqual(last, before);
        })
        .toBe(false);
      return last;
    };
    // Tras leer el lienzo varias veces, Chromium lo dibuja de otra forma y los bordes cambian un poco: se
    // compara lo dibujado después.
    await repaint("light");
    await repaint("dark");

    const inLight = await repaint("light");
    const inDark = await repaint("dark");
    const positions = ({ points }: typeof last) => points.map(([x, y]) => [x, y]);
    expect(inDark.points.length).toBeGreaterThan(100);
    expect(positions(inLight)).toEqual(positions(inDark));
    expect(await repaint("light")).toEqual(inLight);
  });

  for (const theme of ["light", "dark"] as const) {
    test(`reducir movimiento los quita y los pone en el momento (${theme})`, async () => {
      await setTheme(window, theme);
      await countWork(window);
      await expectFalling(window);
      await window.emulateMedia({ reducedMotion: "reduce" });
      await expect(petalos(window)).toHaveCount(0);
      expect(await workDone(window)).toEqual(none);
      await window.emulateMedia({ reducedMotion: "no-preference" });
      await expectFalling(window);
    });
  }

  for (const theme of ["light", "dark"] as const) {
    test(`detrás de un texto se atenúan, y el texto se sigue leyendo (${theme})`, async () => {
      await setTheme(window, theme);
      /** El contraste, en el peor punto, del texto secundario: es el más flojo de los que van sobre el fondo. */
      const contrast = async () => {
        const { points } = await readPetalos(window);
        const text = secondaryInk[theme] + 0.05;
        return Math.min(
          ...points.map(([, , luminance]) => {
            const behind = luminance + 0.05;
            return Math.max(text, behind) / Math.min(text, behind);
          }),
        );
      };
      await expect.poll(contrast).toBeLessThan(4.5);

      // La ventana entera, llena de texto. Sin espacios: cada línea llega al borde, y no queda fondo sin texto.
      await window.evaluate(() => {
        const text = document.createElement("p");
        text.textContent = "texto".repeat(5000);
        text.style.cssText =
          "position: fixed; inset: 0; overflow: hidden; line-height: 1; word-break: break-all";
        document.getElementById("root")?.append(text);
      });
      await expect.poll(contrast).toBeGreaterThanOrEqual(4.5);
      for (let time = 0; time < 5; time++) {
        await window.waitForTimeout(300);
        expect(await contrast()).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});

test("arrancada por el sistema, sin ventana a la vista, tampoco hacen nada hasta que se abre", async ({
  openApp,
  startApi,
}) => {
  const app = await openApp(await startApi(fakeApi().listener), {
    sessionToken: "t",
    isHiddenStart: true,
  });
  await expect.poll(() => trayText(app)).toBe("rice-anime");
  const window = await app.firstWindow();
  await setTheme(window, "dark");
  await expect(petalos(window)).toBeAttached();
  await countWork(window);
  expect(await visibleWindows(app)).toBe(0);
  await expect.poll(() => workDone(window)).toEqual(none);

  await chooseInTray(app, "Abrir rice-anime");
  await expectFalling(window);
});

test("antes de iniciar sesión no hay pétalos", async ({ openApp }) => {
  const window = await (await openApp("http://127.0.0.1:1")).firstWindow();
  await expect(loginButton(window)).toBeVisible();
  await setTheme(window, "dark");
  await expect(window.getByRole("button", { name: "Cambiar a tema claro" })).toBeVisible();
  await expect(petalos(window)).toHaveCount(0);
});
