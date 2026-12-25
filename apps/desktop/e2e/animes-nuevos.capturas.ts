import { join } from "node:path";
import { expect, type Page } from "@playwright/test";
import type { DesktopApi } from "../src/shared/ipc.ts";
import { activateDownloads, type Opened, skipToNextCheck, test } from "./anime-fixtures.ts";
import { type AnimeAgregado, busqueda, paginaDe } from "./fake-animeav1.ts";
import { mainWindow } from "./fixtures.ts";
import { button, results, search } from "./pantalla.ts";

// Los números y los nombres son los de `docs/design/f7/capturas/`.
test.use({ failingAtOpen: "POST /revision/lock", searchedAtOpen: false });

const folder = join(import.meta.dirname, "../../../docs/design/f7/implementado");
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
const [gravedad, , farero, , lluvia, orbita] = nuevos as [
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

/** Otro Dispositivo ya siguió unos cuantos y completó una Revisión, con esos Animes nuevos. */
async function prepare({ animeav1, app, window, otherDispositivo }: Opened, own: AnimeAgregado[]) {
  await window.route(/^https:\/\/cdn\.animeav1\.com\//, (route) => {
    const id = Number(/(\d+)\.jpg$/.exec(route.request().url())?.[1]);
    if (id === lluvia.id) return route.abort();
    return route.fulfill({ contentType: "image/svg+xml", body: paisaje(id) });
  });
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
  await activateDownloads(app, window);
  const restoreClock = await skipToNextCheck(app);
  await expect(window.getByRole("complementary").getByRole("listitem")).toHaveCount(
    seguidos.length + own.length,
  );
  await expect(cards(window)).toHaveCount(own.length);
  await restoreClock();
}

const cards = (window: Page) =>
  window.getByRole("list", { name: "Animes nuevos" }).getByRole("listitem");

/** Guarda lo que se ve, en los dos temas; con `estrecha`, también con la ventana pequeña. */
async function capture({ app, window }: Opened, name: string, { estrecha = false } = {}) {
  const own = await mainWindow(app);
  const shoot = async (width: number, height: number, suffix: string) => {
    await own.evaluate((own, [width, height]) => own.setContentSize(width, height), [
      width,
      height,
    ] as const);
    await expect
      .poll(() => window.evaluate(() => [innerWidth, innerHeight]))
      .toEqual([width, height]);
    await window.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(
        [...document.images]
          .filter((image) => image.getBoundingClientRect().top < innerHeight)
          .map((image) => image.decode().catch(() => {})),
      );
    });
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
  const { animeav1, api, app, window } = opened;
  await prepare(opened, nuevos);
  await capture(opened, "01-inicio", { estrecha: true });

  const row = window.getByRole("list", { name: "Animes nuevos" });
  await row.evaluate((row) => row.scrollTo({ left: 350 }));
  await capture(opened, "02-en-medio");
  await row.evaluate((row) => row.scrollTo({ left: row.scrollWidth }));
  await capture(opened, "03-al-final");
  await row.evaluate((row) => row.scrollTo({ left: 0 }));

  await button(window, "Ver Descargas").click();
  await capture(opened, "23-descargas");
  animeav1.result = busqueda(4);
  await search(window, "one piece");
  await expect(results(window)).toHaveCount(4);
  await capture(opened, "22-busqueda");
  await button(window, "rice-anime, ir a Estoy viendo").click();

  const detail = window.getByRole("dialog", { name: gravedad.title });
  await button(window, gravedad.title).click();
  await expect(detail.getByRole("button", { name: "Estoy viendo" })).toBeEnabled();
  await capture(opened, "19-detalle");
  await detail.getByRole("button", { name: "Estoy viendo" }).click();
  await detail.getByRole("button", { name: "Seguir desde el 1" }).click();
  await expect(detail.getByRole("button", { name: "Dejar de ver" })).toBeEnabled();
  await detail.getByRole("button", { name: "Cerrar" }).click();
  await expect(cards(window)).toHaveCount(nuevos.length - 1);
  await capture(opened, "20-ya-lo-sigo");

  api.offline = true;
  await skipToNextCheck(app, 2);
  await expect(window.getByText("Sin conexión", { exact: true })).toBeVisible();
  await capture(opened, "15-sin-conexion", { estrecha: true });
});

test("con tres, uno de nombre muy largo y otro sin carátula", async ({ opened }) => {
  await prepare(opened, [farero, lluvia, orbita]);
  await capture(opened, "06-titulo-largo-y-sin-caratula", { estrecha: true });
});

test("con uno", async ({ opened }) => {
  await prepare(opened, [gravedad]);
  await capture(opened, "05-una-sola");
});

test("sin ninguno", async ({ opened }) => {
  await prepare(opened, []);
  await capture(opened, "14-sin-animes-nuevos");
});
