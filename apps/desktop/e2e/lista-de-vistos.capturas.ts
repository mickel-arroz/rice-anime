import { expect } from "@playwright/test";
import { readElsewhere, test } from "./anime-fixtures.ts";
import { capture, prepareWindow } from "./capturas.ts";
import { coverUrl } from "./fake-animeav1.ts";

/* La lista "Vistos": llena, entera, vacía, cargando, sin poder cargarse, con su orden y sus filtros, y por tandas. */

const revision = "POST /revision/lock";
test.use({ failingAtOpen: revision, searchedAtOpen: false });

const vistos: [title: string, calificacion: number][] = [
  ["Mar de Vidrio", 1.5],
  ["El Tranvía de Medianoche", 3],
  ["Luna Prestada: Segunda Temporada", 4],
  ["El Caballero de Papel", 2.5],
  ["Luna Prestada", 5],
  ["Cobre", 3.5],
  ["Reencarné como el Farero Más Débil del Reino, y Ahora la Princesa Dragón me Debe un Favor", 4],
  ["La Cartógrafa de Sueños", 4.5],
  ["Invernadero en Órbita", 5],
  ["Jardín de Luciérnagas", 4],
];

test("Vistos", async ({ opened }) => {
  const { api, window, reopen, otherDispositivo } = opened;
  await prepareWindow(window);
  const lista = (page = window) => page.getByRole("region", { name: "Vistos", exact: true });
  const ir = (page = window) => page.getByRole("button", { name: "Ver vistos" }).click();
  await capture(opened, "boton", { estrecha: true });
  await ir();
  await expect(lista()).toContainText("Todavía no has marcado ninguno");
  await capture(opened, "vacia", { estrecha: true });

  for (const [index, [title, calificacion]] of vistos.entries()) {
    const ficha = { sitio: "animeav1", slug: `visto-${index}` } as const;
    const leida = { ...ficha, title, imageUrl: coverUrl(index + 1), episodios: [{ number: 1 }] };
    await readElsewhere(opened, { ...leida, tipo: "series", estado: "finished" });
    await otherDispositivo("PUT", `/vistos/${ficha.sitio}/${ficha.slug}`, { calificacion });
    // Uno volvió a emisión.
    if (index === 4) await readElsewhere(opened, { ...leida, tipo: "series", estado: "airing" });
  }
  let release = () => {};
  api.held = new Promise((resolve) => {
    release = resolve;
  });
  api.failing = [revision, "GET /vistos"];
  const later = await reopen();
  await prepareWindow(later);
  await ir(later);
  const abierta = { app: opened.app, window: later };
  await expect(lista(later).getByRole("status")).toBeAttached();
  await capture(abierta, "cargando");
  release();
  await expect(lista(later).getByRole("alert")).toBeVisible();
  await capture(abierta, "no-se-pudo-cargar");
  api.failing = revision;
  await lista(later).getByRole("button", { name: "Reintentar" }).click();
  await expect(lista(later).getByRole("listitem")).toHaveCount(10);
  await capture(abierta, "lista", { estrecha: true });
  await capture(abierta, "lista", { completa: true });

  const pulsar = (name: RegExp) => lista(later).getByRole("button", { name }).click();
  const marcarOpcion = (name: string) =>
    later.getByRole("menuitemcheckbox", { name, exact: true }).click();
  await pulsar(/^Ordenar: /);
  await later.getByRole("menuitemradio", { name: "Mejor calificados" }).click();
  // Cada tamaño empieza con el menú cerrado.
  const abrirMenu = (name: RegExp) => async () => {
    await later.keyboard.press("Escape");
    await pulsar(name);
  };
  await capture(abierta, "orden", { estrecha: true, before: abrirMenu(/^Ordenar: /) });
  await later.keyboard.press("Escape");
  await pulsar(/^Filtrar/);
  await marcarOpcion("4 y 4,5");
  await marcarOpcion("Serie");
  await capture(abierta, "filtros", { estrecha: true, before: abrirMenu(/^Filtrar/) });
  await later.keyboard.press("Escape");
  await capture(abierta, "filtrada");
  await pulsar(/^Filtrar/);
  await marcarOpcion("4 y 4,5");
  await marcarOpcion("Serie");
  await marcarOpcion("OVA");
  await later.keyboard.press("Escape");
  await capture(abierta, "ninguno-pasa", { estrecha: true });
});

test("Vistos, por tandas", async ({ opened }) => {
  const { api, reopen, otherDispositivo } = opened;
  for (let index = 0; index < 45; index++) {
    const [title, calificacion] = vistos[index % vistos.length] ?? ["Cobre", 3.5];
    const ficha = { sitio: "animeav1", slug: `visto-${index}` } as const;
    const leida = { ...ficha, title, imageUrl: coverUrl(index + 1), episodios: [{ number: 1 }] };
    await readElsewhere(opened, { ...leida, tipo: "series", estado: "finished" });
    await otherDispositivo("PUT", `/vistos/${ficha.sitio}/${ficha.slug}`, { calificacion });
  }
  const window = await reopen();
  await prepareWindow(window);
  await window.setViewportSize({ width: 1100, height: 720 });
  const lista = window.getByRole("region", { name: "Vistos", exact: true });
  await window.getByRole("button", { name: "Ver vistos" }).click();
  const cards = lista.getByRole("listitem").getByRole("button");
  await expect(cards).toHaveCount(20);
  let release = () => {};
  api.held = new Promise((resolve) => {
    release = resolve;
  });
  api.slow = "GET /vistos/tanda";
  const bajar = { estrecha: true, before: () => cards.last().scrollIntoViewIfNeeded() };
  await bajar.before();
  await expect(lista.getByRole("status")).toHaveText("Cargando más Animes vistos");
  const abierta = { app: opened.app, window };
  await capture(abierta, "tanda-cargando", bajar);
  api.slow = null;
  api.failing = [revision, "GET /vistos/tanda"];
  release();
  await expect(cards).toHaveCount(40);
  await cards.last().scrollIntoViewIfNeeded();
  await expect(lista.getByRole("alert")).toBeVisible();
  await capture(abierta, "tanda-no-se-pudo-cargar", {
    estrecha: true,
    before: () => lista.getByRole("alert").scrollIntoViewIfNeeded(),
  });
});
