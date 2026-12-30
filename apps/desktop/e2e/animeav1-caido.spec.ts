import { expect, type Page } from "@playwright/test";
import { skipToNextCheck, test } from "./anime-fixtures.ts";
import { busqueda } from "./fake-animeav1.ts";
import { trayText, visibleWindows } from "./fixtures.ts";
import { otrosSitios, recorrido, results, search, sitioQueSeVe, strip } from "./pantalla.ts";

// Sin esto, la primera Revisión terminaría nada más abrir la app.
test.use({ failingAtOpen: "POST /revision/lock", searchedAtOpen: false });

const aside = (window: Page) => window.getByRole("complementary");
const down = { status: 503, html: "" };
/** Lo que tarda la app en ver que ya toca. */
const nextCheck = { timeout: 20_000 };

test("con AnimeAV1 caído se busca y se revisa en jkanime, y al volver se usa otra vez", async ({
  opened: { animeav1, site, api, app, window },
}) => {
  const { home } = animeav1;
  Object.assign(animeav1, { home: down, result: down });

  await search(window, "one piece");
  await expect(results(window)).toHaveCount(22);
  await expect(recorrido(window)).toHaveText(["AnimeAV1 no responde", "jkanime 22 resultados"]);
  await expect(sitioQueSeVe(window)).toContainText("jkanime");
  await expect(otrosSitios(window)).toHaveCount(0);
  await expect(strip(window)).toHaveText(
    "AnimeAV1 no responde: usamos jkanime Volvemos a probar en 15 min. No tienes que hacer nada.",
  );
  // Lo confirmó su inicio. La siguiente ya no lo prueba.
  expect(animeav1.homeVisits).toBe(1);
  const { length } = animeav1.requests;
  await search(window, "one piece");
  await expect.poll(() => site.searches).toHaveLength(2);
  await expect(results(window)).toHaveCount(22);
  expect(animeav1.requests).toHaveLength(length);

  // Pasados los 15 minutos lo prueba sola, y sigue caído. La Revisión se hace igual.
  api.failing = null;
  await skipToNextCheck(app);
  await expect(aside(window).getByRole("listitem")).not.toHaveCount(0, nextCheck);
  await expect(aside(window)).toContainText("De jkanime, mientras AnimeAV1 no está disponible.");
  await expect.poll(() => animeav1.homeVisits, nextCheck).toBe(2);
  await expect(strip(window)).toContainText("AnimeAV1 no responde: usamos jkanime");

  // Vuelve.
  Object.assign(animeav1, { home, result: busqueda(3) });
  await skipToNextCheck(app);
  await expect(strip(window)).not.toContainText("AnimeAV1", nextCheck);
  await expect(aside(window)).not.toContainText("De jkanime");
  await expect(recorrido(window)).toHaveText(["AnimeAV1 sin mirar", "jkanime 22 resultados"]);
  await otrosSitios(window).click();
  await expect(results(window)).toHaveCount(3);
  await search(window, "one piece");
  await expect(results(window)).toHaveCount(3);
  expect(site.searches).toHaveLength(2);
});

test("si en AnimeAV1 solo falla esa búsqueda no se le da por caído, y se puede buscar en jkanime", async ({
  opened: { animeav1, site, window },
}) => {
  animeav1.result = down;
  await search(window, "one piece");
  await expect(window.getByRole("alert")).toContainText("AnimeAV1 no respondió");
  await expect(strip(window)).not.toContainText("AnimeAV1");
  expect(site.requests).toEqual([]);

  await otrosSitios(window).click();
  await expect(results(window)).toHaveCount(22);
});

test("si AnimeAV1 pide la verificación cuenta como caído: se usa jkanime y no se ofrece pasarla", async ({
  opened: { animeav1, app, window },
}) => {
  animeav1.protected = true;
  await search(window, "one piece");
  await expect(results(window)).toHaveCount(22);
  // Es libre: no se ofrece pasarla.
  await expect(recorrido(window)).toHaveText(["AnimeAV1 no responde", "jkanime 22 resultados"]);
  await expect(window.getByRole("main")).not.toContainText("verificación");
  await expect(strip(window)).toHaveText(
    "AnimeAV1 no responde: usamos jkanime Volvemos a probar en 15 min. No tienes que hacer nada.",
  );
  await expect(window.getByRole("button", { name: "Pasar verificación" })).toHaveCount(0);
  const revisar = window.getByRole("button", { name: "Revisar ahora" });
  await expect(revisar).toBeEnabled();
  expect(await visibleWindows(app)).toBe(1);
  expect(await trayText(app)).not.toContain("verificación");

  // Se vuelve a probar como cualquier caído: mientras la pida sigue igual, y si deja de pedirla vuelve solo.
  const visits = () => animeav1.requests.filter((path) => path === "/").length;
  expect(visits()).toBe(1);
  await skipToNextCheck(app);
  await expect.poll(visits, nextCheck).toBe(2);
  await expect(strip(window)).toContainText("AnimeAV1 no responde: usamos jkanime");
  animeav1.protected = false;
  await skipToNextCheck(app);
  await expect(strip(window)).not.toContainText("AnimeAV1", nextCheck);
});
