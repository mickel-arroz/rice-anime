import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["{apps,packages}/*/{src,scripts}/**/*.test.ts"],
    globalSetup: "apps/api/src/testing-setup.ts",
  },
});
