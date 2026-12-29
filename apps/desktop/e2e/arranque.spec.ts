import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { expect, test } from "@playwright/test";

/* Lo que la ventana carga al abrirse. */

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
