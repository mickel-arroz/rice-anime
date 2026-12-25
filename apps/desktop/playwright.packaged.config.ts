import { defineConfig } from "@playwright/test";

/** Prueba la app ya empaquetada (`pnpm package:desktop`), sin compilar nada ni usar los dobles de `e2e`. */
export default defineConfig({
  testDir: "e2e-packaged",
  outputDir: "test-results/packaged",
  // El primer arranque de un ejecutable sin firmar es lento: el antivirus lo revisa entero.
  timeout: 120_000,
  expect: { timeout: 30_000 },
  // Todas las pruebas del instalador cambian el mismo sistema.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
});
