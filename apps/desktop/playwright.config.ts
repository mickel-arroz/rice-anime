import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  // Varios tests arrancan Electron más de una vez; en una máquina cargada pasan de 30 s.
  timeout: 90_000,
  // Algunos esperan a que bajen varios Episodios. Los que pasan no tardan más.
  expect: { timeout: 20_000 },
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
});
