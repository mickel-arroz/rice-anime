import { join } from "node:path";
import { expect, type Page } from "@playwright/test";
import type { DesktopApi } from "../src/shared/ipc.ts";
import type { Opened } from "./anime-fixtures.ts";

/* Lo que comparten las capturas de `docs/design/f7/implementado/`. */

const folder =
  process.env.CAPTURAS_DIR ?? join(import.meta.dirname, "../../../docs/design/f7/implementado");

/** Un paisaje inventado, distinto para cada número. */
function paisaje(id: number) {
  const hue = (id * 67) % 360;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 294">
    <rect width="200" height="294" fill="hsl(${hue} 65% 74%)"/>
    <circle cx="${70 + (id % 4) * 20}" cy="100" r="44" fill="hsl(${(hue + 150) % 360} 85% 78%)"/>
    <path d="M0 180 70 135 140 185 200 150V294H0Z" fill="hsl(${hue} 45% 32%)"/>
    <path d="M0 220Q100 195 200 220V294H0Z" fill="hsl(${hue} 50% 20%)"/>
  </svg>`;
}

export const coverUrl = (id: number) => `https://cdn.animeav1.com/covers/${id}.jpg`;

export type Abierta = Pick<Opened, "app" | "window">;

/** Sin nada que cambie de una captura a otra, y con carátulas inventadas. `withoutCover`: las que no cargan. */
export async function prepareWindow(window: Page, { withoutCover = [] as number[] } = {}) {
  // Los pétalos del fondo nunca caen igual: así dos capturas de lo mismo no se diferencian.
  await window.emulateMedia({ reducedMotion: "reduce" });
  await window.route(/^https:\/\/cdn\.animeav1\.com\//, (route) => {
    const id = Number(/(\d+)\.jpg$/.exec(route.request().url())?.[1]);
    if (withoutCover.includes(id)) return route.abort();
    return route.fulfill({ contentType: "image/svg+xml", body: paisaje(id) });
  });
}

export interface CaptureOptions {
  /** También con la ventana pequeña. */
  estrecha?: boolean;
  /** Con la ventana más alta. */
  completa?: boolean;
  /** Lo que hay que hacer con cada tamaño, antes de guardarla. */
  before?: () => Promise<void>;
}

/** Guarda lo que se ve, en los dos temas. */
export async function capture({ window }: Abierta, name: string, options: CaptureOptions = {}) {
  const { estrecha = false, completa = false, before } = options;
  const shoot = async (width: number, height: number, suffix: string) => {
    await window.setViewportSize({ width, height });
    // Sin nada bajo el ratón.
    await window.mouse.move(0, 0);
    await window.evaluate(async () => {
      scrollTo(0, 0);
      await document.fonts.ready;
    });
    await before?.();
    // Las que no se ven no se cargan.
    await expect
      .poll(() =>
        window.evaluate(() =>
          [...document.images].every((image) => {
            const { top, left, right, bottom } = image.getBoundingClientRect();
            // Lo que no cabe en una fila, o en el panel, se corta en su borde.
            const row = image.closest("ul, dialog")?.getBoundingClientRect();
            const isOutside =
              top >= innerHeight ||
              left >= Math.min(innerWidth, row?.right ?? innerWidth) ||
              right <= Math.max(0, row?.left ?? 0) ||
              bottom <= 0;
            return image.complete || isOutside;
          }),
        ),
      )
      .toBe(true);
    await window.waitForTimeout(300);
    await window.screenshot({ path: join(folder, `${name}${suffix}.png`) });
  };
  const setTheme = (theme: "light" | "dark") =>
    window.evaluate(
      (theme) => (globalThis as unknown as { riceAnime: DesktopApi }).riceAnime.setTheme(theme),
      theme,
    );
  await setTheme("light");
  if (completa) await shoot(1100, 1620, "-completa-claro");
  else await shoot(1100, 720, "-claro");
  if (completa) await shoot(700, 1620, "-completa-estrecha-claro");
  await setTheme("dark");
  if (estrecha) await shoot(700, 600, "-estrecha");
  if (completa) await shoot(700, 1620, "-completa-estrecha");
  await shoot(1100, completa ? 1620 : 720, completa ? "-completa" : "");
}
