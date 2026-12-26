import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { readProductionEnv } from "./production-env.ts";

const valid = {
  TURSO_DATABASE_URL: "libsql://rice-anime-ana.aws-us-east-1.turso.io",
  TURSO_AUTH_TOKEN: "token-de-prueba",
  BETTER_AUTH_URL: "https://rice-anime-api.ana.workers.dev",
  BETTER_AUTH_SECRET: "s".repeat(43),
  GOOGLE_CLIENT_ID: "123-abc.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "secreto-de-prueba",
};

let dir: string;
let file: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "rice-anime-env-"));
  file = join(dir, ".env.production");
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const save = (env: Record<string, string>) =>
  writeFile(
    file,
    Object.entries(env).map(([name, value]) => `${name}='${value}'\n`),
  );

test("lee los valores de producción del archivo", async () => {
  await save(valid);

  expect(readProductionEnv(file)).toEqual(valid);
});

test("si no existe el archivo, dice cómo crearlo", () => {
  expect(() => readProductionEnv(file)).toThrow(".env.production.example");
});

test("nombra todo lo que falta de una vez", async () => {
  await save({ ...valid, TURSO_AUTH_TOKEN: "", GOOGLE_CLIENT_SECRET: " " });

  expect(() => readProductionEnv(file)).toThrow(/TURSO_AUTH_TOKEN[\s\S]*GOOGLE_CLIENT_SECRET/);
});

test.each([
  ["TURSO_DATABASE_URL", "file:local.db"],
  ["TURSO_DATABASE_URL", "wss://rice-anime-ana.turso.io"],
  ["BETTER_AUTH_URL", "http://localhost:8787"],
  ["BETTER_AUTH_URL", "https://rice-anime-api.ana.workers.dev/"],
  ["BETTER_AUTH_URL", "https://rice-anime-api.<tu-subdominio>.workers.dev"],
  ["BETTER_AUTH_SECRET", "demasiado-corto"],
  ["GOOGLE_CLIENT_ID", "no-es-un-client-id"],
  ["GOOGLE_CLIENT_SECRET", "copiado con espacios"],
])("rechaza %s=%s sin mostrar el valor", async (name, value) => {
  await save({ ...valid, [name]: value });

  const read = () => readProductionEnv(file);

  expect(read).toThrow(name);
  expect(read).not.toThrow(value);
});

test("dice qué se espera de la URL de la API, con la regla que comparte con el escritorio", async () => {
  await save({ ...valid, BETTER_AUTH_URL: "http://localhost:8787" });

  expect(() => readProductionEnv(file)).toThrow(
    "BETTER_AUTH_URL: tiene que empezar por https:// y no llevar nada tras el dominio",
  );
});

test("rechaza variables de más, que acabarían como secretos del Worker", async () => {
  await save({ ...valid, OTRA_CLAVE: "algo" });

  expect(() => readProductionEnv(file)).toThrow("OTRA_CLAVE");
});
