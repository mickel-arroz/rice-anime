import { expect } from "@playwright/test";
import { followElsewhere, type Opened, readElsewhere, test } from "./anime-fixtures.ts";
import { capture, prepareWindow } from "./capturas.ts";
import { conRelacionados, encontrados, paginaDe } from "./fake-animeav1.ts";
import { focusLater } from "./fixtures.ts";
import { button, results, search } from "./pantalla.ts";
import { abrirConNuevos } from "./seccion-animes-nuevos.ts";

/* La marca de Visto en la búsqueda, en Relacionados y en Animes nuevos, con nombres inventados. */

test.use({ failingAtOpen: "POST /revision/lock", searchedAtOpen: false });

const obra = (id: number, slug: string, title: string, year: number, tipo = "TV Anime") => ({
  ...{ id, slug, title, tipo, startDate: `${year}-04-05`, daysAgo: id - 9400 },
  description:
    "Un farero cuida la última luz de la costa, y nadie sabe para quién. Cada invierno llega un barco sin nombre, y él anota en su libreta lo que trae.",
});
const faro = obra(9401, "faro", "Faro de Sal", 2019);
const marea = obra(
  ...([9402, "marea", "Faro de Sal: La Marea que Nunca Volvió", 2021, "Película"] as const),
);
const segunda = obra(9403, "faro-2", "Faro de Sal: Segunda Temporada", 2023);
const tercera = obra(9404, "faro-3", "Faro de Sal: Tercera Temporada", 2025);
const obras = [faro, marea, segunda, tercera];
const vistas = [
  [faro, 4.5],
  [marea, 3],
] as const;

async function marcar(opened: Opened) {
  for (const [{ slug, title, id }, calificacion] of vistas) {
    await readElsewhere(opened, {
      ...{ sitio: "animeav1", slug, title, imageUrl: `https://cdn.animeav1.com/covers/${id}.jpg` },
      ...{ tipo: id === marea.id ? "movie" : "series", estado: "finished" },
      episodios: Array.from({ length: 12 }, (_, index) => ({ number: index + 1 })),
    });
    await opened.otherDispositivo("PUT", `/vistos/animeav1/${slug}`, { calificacion });
  }
}

test("en la búsqueda y en Relacionados", async ({ opened }) => {
  const { animeav1, app, window } = opened;
  await prepareWindow(window);
  await marcar(opened);
  // Uno que se ve otra vez.
  await followElsewhere(opened, {
    ...{ sitio: "animeav1", slug: marea.slug, title: marea.title, estado: "finished" },
    ...{ tipo: "movie", episodios: [{ number: 1 }], start: 1 },
  });
  await focusLater(app);
  animeav1.otherAnimes[segunda.slug] = conRelacionados(paginaDe(segunda, 12), segunda.startDate, [
    { ...faro, relation: 1 },
    { ...marea, relation: 5 },
    { ...tercera, relation: 2 },
  ]);
  animeav1.result = encontrados(obras);
  await search(window, "faro de sal");
  await expect(results(window).nth(1)).toContainText("Estoy viendo");
  await expect(results(window).nth(1)).toContainText("Visto");
  await capture(opened, "busqueda", { estrecha: true });

  await button(window, segunda.title).click();
  const linea = window.getByRole("region", { name: "Relacionados" });
  await expect(linea).toContainText("Película");
  await capture(opened, "relacionados", {
    estrecha: true,
    before: () => linea.evaluate((section) => section.scrollIntoView({ block: "end" })),
  });
});

test("en Animes nuevos", async ({ opened }) => {
  await marcar(opened);
  const { app, window } = await abrirConNuevos(opened, [faro, marea, tercera]);
  await prepareWindow(window);
  await expect(button(window, faro.title)).toHaveAccessibleDescription(/Visto 4,5/);
  await capture({ app, window }, "animes-nuevos", { estrecha: true });
});
