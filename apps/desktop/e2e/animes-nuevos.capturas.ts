import { join } from "node:path";
import { expect } from "@playwright/test";
import type { DesktopApi } from "../src/shared/ipc.ts";
import { activateDownloads, type Opened, skipToNextCheck, test } from "./anime-fixtures.ts";
import { type AnimeAgregado, busqueda, paginaDe } from "./fake-animeav1.ts";
import { button, results, search } from "./pantalla.ts";
import { cards, deshacer, noMeInteresa } from "./seccion-animes-nuevos.ts";

// Los números y los nombres son los de `docs/design/f7/capturas/`.
test.use({ failingAtOpen: "POST /revision/lock", searchedAtOpen: false });

const folder =
  process.env.CAPTURAS_DIR ?? join(import.meta.dirname, "../../../docs/design/f7/implementado");
const dayMs = 24 * 60 * 60_000;

const titles = [
  "Cero Gravedad",
  "El Sastre de Nubes: Segunda Temporada",
  `Reencarné como el Farero Más Débil del Reino, ${"y Ahora la Princesa Dragón Quiere Aprender a Encender la Lámpara ".repeat(3)}`.trim(),
  "La Lintérnaga",
  "Tres Minutos de Lluvia",
  "Órbita Baja",
  "Cartas desde el Invernadero",
];
const nuevos: AnimeAgregado[] = titles.map((title, index) => ({
  ...{ id: 9000 + index, slug: `nuevo-${index}`, title },
  daysAgo: 0.5 + index / 2,
}));
const [gravedad, sastre, farero, , lluvia, orbita] = nuevos as [
  ...[AnimeAgregado, AnimeAgregado, AnimeAgregado],
  ...[AnimeAgregado, AnimeAgregado, AnimeAgregado],
];
const seguidos = [
  { id: 8000, slug: "faro-de-sal", title: "Faro de Sal", last: 12, start: 9 },
  { id: 8001, slug: "kitsune-express", title: "Kitsune Express: Entregas de Medianoche", last: 8 },
  { id: 8002, slug: "acero-y-ciruelo", title: "Acero y Ciruelo", last: 17 },
];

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

const coverUrl = (id: number) => `https://cdn.animeav1.com/covers/${id}.jpg`;

type Abierta = Pick<Opened, "app" | "window">;

/**
 * Otro Dispositivo ya siguió unos cuantos y completó una Revisión, con esos Animes nuevos. Devuelve la app,
 * que se abre después.
 */
async function prepare(opened: Opened, own: AnimeAgregado[]): Promise<Abierta> {
  const { animeav1, api, otherDispositivo, reopenApp } = opened;
  const upTo = (last: number) =>
    Array.from({ length: last }, (_, index) => ({ number: index + 1 }));
  for (const { id, slug, title, last, start = 1 } of seguidos) {
    await otherDispositivo("PUT", `/fichas/animeav1/${slug}`, {
      ...{ title, imageUrl: coverUrl(id), description: null, episodios: upTo(last) },
      listed: { count: last, last },
    });
    await otherDispositivo("PUT", `/seguimientos/animeav1/${slug}`, { startEpisodio: start });
  }
  await otherDispositivo("POST", "/revision/lock/manual");
  const ultimo = ({ id, slug, title }: Omit<AnimeAgregado, "daysAgo">, number: number) => ({
    ...{ sitio: "animeav1", slug, title, number },
    imageUrl: `https://cdn.animeav1.com/thumbnails/${id}.jpg`,
  });
  await otherDispositivo("PUT", "/revision/ultimos-agregados", {
    ultimos: [...seguidos.map((one) => ultimo(one, one.last)), ...own.map((one) => ultimo(one, 1))],
    nuevos: own.map(({ id, slug, title, daysAgo }) => ({
      ...{ sitio: "animeav1", slug, title, imageUrl: coverUrl(id) },
      addedAt: new Date(Date.now() - daysAgo * dayMs).toISOString(),
    })),
  });
  await otherDispositivo("POST", "/revision/end", { result: "completed" });
  for (const one of own) animeav1.otherAnimes[one.slug] = paginaDe(one, 1);
  api.failing = null;
  const app = await reopenApp();
  const window = await app.firstWindow();
  // Sin los pétalos del fondo, que nunca caen igual: así dos capturas de lo mismo no se diferencian.
  await window.emulateMedia({ reducedMotion: "reduce" });
  await window.route(/^https:\/\/cdn\.animeav1\.com\//, (route) => {
    const id = Number(/(\d+)\.jpg$/.exec(route.request().url())?.[1]);
    if (id === lluvia.id) return route.abort();
    return route.fulfill({ contentType: "image/svg+xml", body: paisaje(id) });
  });
  // Las que se pidieron antes ya fallaron.
  await window.reload();
  await expect(cards(window)).toHaveCount(own.length);
  await activateDownloads(app, window);
  return { app, window };
}

/** Guarda lo que se ve, en los dos temas; con `estrecha`, también con la ventana pequeña. */
async function capture({ window }: Abierta, name: string, { estrecha = false } = {}) {
  const shoot = async (width: number, height: number, suffix: string) => {
    await window.setViewportSize({ width, height });
    // Sin nada bajo el ratón.
    await window.mouse.move(0, 0);
    await window.evaluate(async () => {
      scrollTo(0, 0);
      await document.fonts.ready;
    });
    // Las que no se ven no se cargan.
    await expect
      .poll(() =>
        window.evaluate(() =>
          [...document.images].every((image) => {
            const { top, left } = image.getBoundingClientRect();
            return image.complete || top >= innerHeight || left >= innerWidth;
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
  await shoot(1100, 720, "-claro");
  await setTheme("dark");
  if (estrecha) await shoot(700, 600, "-estrecha");
  await shoot(1100, 720, "");
}

test("con muchos", async ({ opened }) => {
  const { animeav1, api } = opened;
  const abierta = await prepare(opened, nuevos);
  const { app, window } = abierta;
  await capture(abierta, "01-inicio", { estrecha: true });

  const row = window.getByRole("list", { name: "Animes nuevos" });
  await row.evaluate((row) => row.scrollTo({ left: 350, behavior: "instant" }));
  await capture(abierta, "02-en-medio");
  await row.evaluate((row) => row.scrollTo({ left: row.scrollWidth, behavior: "instant" }));
  await capture(abierta, "03-al-final");
  await row.evaluate((row) => row.scrollTo({ left: 0, behavior: "instant" }));

  animeav1.result = busqueda(4);
  await search(window, "one piece");
  await expect(results(window)).toHaveCount(4);
  await capture(abierta, "22-busqueda");
  await button(window, "rice-anime, ir a Estoy viendo").click();

  const detail = window.getByRole("dialog", { name: gravedad.title });
  await button(window, gravedad.title).click();
  await expect(detail.getByRole("button", { name: "Estoy viendo" })).toBeEnabled();
  await capture(abierta, "19-detalle");
  await detail.getByRole("button", { name: "Estoy viendo" }).click();
  await detail.getByRole("button", { name: "Seguir desde el 1" }).click();
  await expect(detail.getByRole("button", { name: "Dejar de ver" })).toBeEnabled();
  await detail.getByRole("button", { name: "Cerrar" }).click();
  await expect(cards(window)).toHaveCount(nuevos.length - 1);
  await capture(abierta, "20-ya-lo-sigo");

  api.offline = true;
  await skipToNextCheck(app);
  await expect(window.getByText("Sin conexión", { exact: true })).toBeVisible();
  await capture(abierta, "15-sin-conexion", { estrecha: true });
});

test("quitados, y lo que no se pudo guardar", async ({ opened }) => {
  const { api } = opened;
  const abierta = await prepare(opened, nuevos);
  const { window } = abierta;
  // Sin que pase el tiempo no termina la oferta de deshacer.
  await window.clock.install();
  await window.clock.pauseAt(Date.now() + 60_000);
  const alert = window.getByRole("main").getByRole("alert");
  const descartes = "PUT /animes-nuevos/descartes";
  const saved = () => api.requests.filter((one) => one === descartes).length;

  api.failing = descartes;
  await noMeInteresa(window, sastre.title).click();
  await expect(alert).toContainText("No pudimos quitar");
  await capture(abierta, "12-no-se-pudo-quitar", { estrecha: true });

  api.failing = null;
  const before = saved();
  await noMeInteresa(window, sastre.title).click();
  await expect.poll(saved).toBe(before + 1);
  await capture(abierta, "09-no-me-interesa", { estrecha: true });

  api.failing = descartes;
  await deshacer(window, sastre.title).click();
  await expect(alert).toContainText("No pudimos deshacerlo");
  await capture(abierta, "13-no-se-pudo-deshacer");
  await button(window, "Entendido").click();

  api.failing = null;
  await noMeInteresa(window, farero.title).click();
  await expect(deshacer(window, farero.title)).toBeVisible();
  await capture(abierta, "10-varios-quitados");
});

test("con tres, uno de nombre muy largo y otro sin carátula", async ({ opened }) => {
  const abierta = await prepare(opened, [farero, lluvia, orbita]);
  await capture(abierta, "06-titulo-largo-y-sin-caratula", { estrecha: true });
});

test("con uno", async ({ opened }) => {
  const abierta = await prepare(opened, [gravedad]);
  await capture(abierta, "05-una-sola");

  const { window } = abierta;
  await window.clock.install();
  await window.clock.pauseAt(Date.now() + 60_000);
  await noMeInteresa(window, gravedad.title).click();
  await expect(deshacer(window, gravedad.title)).toBeVisible();
  await capture(abierta, "11-quitado-el-ultimo", { estrecha: true });
});

test("sin ninguno", async ({ opened }) => {
  const abierta = await prepare(opened, []);
  await capture(abierta, "14-sin-animes-nuevos");
});
