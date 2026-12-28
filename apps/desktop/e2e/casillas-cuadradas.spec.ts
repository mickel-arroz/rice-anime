import { randomUUID } from "node:crypto";
import { expect, type Locator } from "@playwright/test";
import { followElsewhere, type Opened, test } from "./anime-fixtures.ts";
import { paginaDe } from "./fake-animeav1.ts";
import { cardOf } from "./pantalla.ts";

test.use({ searchedAtOpen: false });

const title = "Faro de Sal";
const ficha = { sitio: "animeav1", slug: "faro-de-sal" } as const;
const otros = ["Laptop", "PC de la sala", "Portátil del trabajo", "Mini PC"];

/** Lo sigue en esta PC y en cuatro más, y cada una bajó unos cuantos Episodios. */
async function seguirEnCinco(opened: Opened) {
  // Lo mismo que lee esta PC al abrir su Detalle.
  opened.animeav1.otherAnimes[ficha.slug] = paginaDe(
    { id: 1, slug: ficha.slug, title, daysAgo: 0 },
    28,
  );
  const episodios = Array.from({ length: 28 }, (_, index) => ({ number: index + 1 }));
  await followElsewhere(opened, { ...ficha, title, episodios, start: 20 });
  for (const [index, name] of otros.entries()) {
    const dispositivo = opened.createDispositivo(randomUUID());
    await dispositivo("PUT", "/dispositivo", { name, os: "Windows 11" });
    for (let number = 1; number <= 28 - index * 6; number++) {
      await dispositivo("POST", "/descargas", {
        ...{ ...ficha, number, result: "completed", reason: null, videoServer: null },
        ...{ attempts: 1, sizeBytes: null, startedAt: new Date().toISOString() },
      });
    }
  }
}

/** Las que no miden lo mismo de ancho que de alto. */
const sinCuadrar = (casillas: Locator) =>
  casillas.evaluateAll((all) =>
    all
      .map((one) => one.getBoundingClientRect())
      .filter(({ width, height }) => width < 40 || Math.abs(width - height) > 0.5)
      .map(({ width, height }) => `${width} x ${height}`),
  );

test("las casillas son cuadradas en cualquier ventana, también con cinco Dispositivos", async ({
  opened,
}) => {
  await seguirEnCinco(opened);
  const window = await opened.reopen();
  const card = cardOf(window, title);
  await expect(card).toBeVisible();
  for (const width of [1920, 1366, 1100, 700, 480]) {
    await window.setViewportSize({ width, height: 1000 });
    const enCard = card.locator("[aria-hidden]:has([aria-hidden]) > span");
    expect(await enCard.count()).toBeGreaterThan(3);
    expect(await sinCuadrar(enCard)).toEqual([]);
  }

  await card.click();
  const panel = window.getByRole("dialog", { name: title });
  const quinta = panel.getByRole("button", { name: /^Episodio 5,/ });
  await expect(quinta).toContainText(/también en .+, .+, .+ y .+/);
  await quinta.click();
  const elsewhere = panel.getByRole("list", { name: "En tus otros Dispositivos" });
  await expect(elsewhere.getByRole("listitem")).toHaveCount(4);
  for (const width of [480, 700, 1100, 1366, 1920]) {
    await window.setViewportSize({ width, height: 1000 });
    const enDetalle = panel.getByRole("button", { name: /^Episodio \d+,/ });
    await expect(enDetalle).toHaveCount(28);
    expect(await sinCuadrar(enDetalle)).toEqual([]);
    // Las cuatro marcas caben dentro de su casilla, sin tocar el icono.
    const overlaps = await quinta.evaluate((one) => {
      const marks = one.lastElementChild as HTMLElement;
      const icon = one.querySelector("svg") as SVGElement;
      return (
        marks.scrollWidth > marks.clientWidth ||
        icon.getBoundingClientRect().bottom > marks.getBoundingClientRect().top
      );
    });
    expect(overlaps).toBe(false);
  }
  if (process.env.FOTOS) await window.screenshot({ path: `${process.env.FOTOS}/cinco.png` });
});
