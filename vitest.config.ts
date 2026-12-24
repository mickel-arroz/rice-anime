import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["{apps,packages}/*/{src,scripts}/**/*.test.ts"],
    globalSetup: "apps/api/src/testing-setup.ts",
    setupFiles: "./vitest.setup.ts",
    // Con la máquina ocupada todo tarda más. Solo se agotan si algo falla: los que pasan no esperan.
    testTimeout: 60_000,
    hookTimeout: 60_000,
    expect: { poll: { timeout: 20_000 } },
  },
});
