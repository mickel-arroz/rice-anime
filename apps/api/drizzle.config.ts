import { defineConfig } from "drizzle-kit";

/** `drizzle-kit generate` crea una migración nueva a partir de los cambios del esquema. */
export default defineConfig({
  dialect: "turso",
  schema: "./src/db/schema.ts",
  out: "./migrations",
});
