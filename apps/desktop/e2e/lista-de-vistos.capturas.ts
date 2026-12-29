import { expect } from "@playwright/test";
import { readElsewhere, test } from "./anime-fixtures.ts";
import { capture, prepareWindow } from "./capturas.ts";
import { coverUrl } from "./fake-animeav1.ts";

/* La lista "Vistos": llena, entera, vacía, cargando y sin poder cargarse. */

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

test("Vistos, en el Inicio", async ({ opened }) => {
  const { api, window, reopen, otherDispositivo } = opened;
  await prepareWindow(window);
  const lista = (page = window) => page.getByRole("region", { name: "Vistos", exact: true });
  const bajar =
    (page = window) =>
    async () => {
      await page.getByRole("button", { name: "Vistos", exact: true }).click();
      await page.mouse.move(0, 0);
    };
  await expect(lista()).toContainText("Todavía no has marcado ninguno");
  await capture(opened, "vacia", { estrecha: true, before: bajar() });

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
  const abierta = { app: opened.app, window: later };
  await expect(lista(later).getByRole("status")).toBeAttached();
  await capture(abierta, "cargando", { before: bajar(later) });
  release();
  await expect(lista(later).getByRole("alert")).toBeVisible();
  await capture(abierta, "no-se-pudo-cargar", { before: bajar(later) });
  api.failing = revision;
  await lista(later).getByRole("button", { name: "Reintentar" }).click();
  await expect(lista(later).getByRole("listitem")).toHaveCount(8);
  await capture(abierta, "inicio", { estrecha: true });
  await capture(abierta, "lista", { estrecha: true, before: bajar(later) });
  await capture(abierta, "lista", { completa: true });
  await lista(later).getByRole("button", { name: "Ver los 10" }).click();
  await capture(abierta, "todos", { completa: true });
});
