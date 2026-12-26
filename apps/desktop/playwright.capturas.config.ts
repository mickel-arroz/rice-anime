import { defineConfig } from "@playwright/test";

/**
 * Hace las capturas de `docs/design/f7/implementado/` y las del README (`docs/imagenes/`), con datos
 * inventados y la ventana fuera de la vista. No son pruebas: hay que mirarlas. Uso, tras
 * `electron-vite build --mode smoke`: `playwright test --config playwright.capturas.config.ts`, con
 * `portada` al final para hacer solo las del README.
 */
export default defineConfig({
  testDir: "e2e",
  testMatch: "*.capturas.ts",
  outputDir: "test-results/capturas",
  timeout: 180_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: "list",
});
