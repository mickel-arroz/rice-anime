import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { expect } from "@playwright/test";
import { fakeApi } from "./fake-api.ts";
import { home, test } from "./fixtures.ts";

/* Lo que tarda la ventana en abrirse: el código que carga y lo que la para. */

const compiled = resolve(import.meta.dirname, "../out/renderer");
const assets = join(compiled, "assets");
const sizeOf = (extension: string) =>
  readdirSync(assets)
    .filter((file) => file.endsWith(extension))
    .reduce((sum, file) => sum + statSync(join(assets, file)).size, 0);

test("la ventana carga poco código, y no el que valida lo que llega de la API", () => {
  // Con margen para crecer, pero no para volver a ir sin comprimir.
  expect(sizeOf(".js")).toBeLessThan(500_000);
  expect(sizeOf(".css")).toBeLessThan(65_000);

  const libraries: { name: string }[] = JSON.parse(
    readFileSync(join(compiled, "licencias.json"), "utf8"),
  );
  expect(libraries.map(({ name }) => name)).not.toContain("zod");
});

test("un título de un tamaño nuevo se dibuja sin parar la ventana", async ({
  openApp,
  startApi,
}) => {
  const apiUrl = await startApi(fakeApi().listener);
  const window = await (await openApp(apiUrl, { sessionToken: "ana" })).firstWindow();
  await expect(home(window)).toBeVisible();

  const fastest = await window.evaluate(async () => {
    await document.fonts.ready;
    // La primera vez de cada tamaño, Chromium prepara sus letras. La más rápida, por si la PC está ocupada.
    const times = [41, 43, 45, 47, 49].map((size) => {
      const title = document.createElement("h1");
      title.style.fontSize = `${size}px`;
      title.textContent = "Estoy viendo";
      const startedAt = performance.now();
      document.body.append(title);
      title.getBoundingClientRect();
      const time = performance.now() - startedAt;
      title.remove();
      return time;
    });
    return Math.min(...times);
  });

  // Unos 3 ms. Con los contornos sin simplificar, unos 70.
  expect(fastest).toBeLessThan(25);
});

test("la sesión guardada se comprueba sin esperar a que cargue la ventana", async ({
  openApp,
  startApi,
}) => {
  const { api, listener } = fakeApi();
  const apiUrl = await startApi(listener);
  const first = await openApp(apiUrl, { sessionToken: "ana" });
  await expect(home(await first.firstWindow())).toBeVisible();
  await first.close();
  const before = api.syncs;

  await openApp(apiUrl, { hasPage: false });

  await expect.poll(() => api.syncs).toBeGreaterThan(before);
});
