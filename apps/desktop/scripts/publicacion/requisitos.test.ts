import { expect, test } from "vitest";
import { releaseRequirements } from "./requisitos.ts";

const env = (changes: Record<string, string | undefined> = {}) => ({
  GITHUB_REF_TYPE: "tag",
  GITHUB_REF_NAME: "v1.2.0",
  MAIN_VITE_API_URL: "https://rice-anime-api.alguien.workers.dev",
  ...changes,
});

test("con un tag de versión y la URL de la API se puede publicar", () => {
  expect(releaseRequirements(env())).toEqual({
    version: "1.2.0",
    apiUrl: "https://rice-anime-api.alguien.workers.dev",
  });
});

test.each(["v1.2", "1.2.0", "v1.2.0-", "version"])("falla con el tag %j", (tag) => {
  expect(() => releaseRequirements(env({ GITHUB_REF_NAME: tag }))).toThrow(tag);
});

test("falla si no lo lanzó un tag", () => {
  expect(() =>
    releaseRequirements(env({ GITHUB_REF_TYPE: "branch", GITHUB_REF_NAME: "main" })),
  ).toThrow("tag");
});

test.each([undefined, ""])(
  "sin la URL de la API (%j) dice qué variable falta y cómo se crea",
  (url) => {
    expect(() => releaseRequirements(env({ MAIN_VITE_API_URL: url }))).toThrow(
      "gh variable set MAIN_VITE_API_URL",
    );
  },
);

test.each([
  "https://sin-api.invalid",
  "http://localhost:8787",
  "https://localhost",
  "https://api.localhost",
  "https://127.0.0.1",
  "https://192.168.1.20",
  "https://mi-pc.local",
  "https://api.example.com",
  "http://rice-anime-api.alguien.workers.dev",
  "https://rice-anime-api.alguien.workers.dev/",
])("falla con %s, que no es la API pública", (url) => {
  expect(() => releaseRequirements(env({ MAIN_VITE_API_URL: url }))).toThrow("MAIN_VITE_API_URL");
});
