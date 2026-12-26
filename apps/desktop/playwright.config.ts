import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  // Varios tests arrancan Electron más de una vez; en una máquina cargada pasan de 30 s.
  timeout: 90_000,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
});
