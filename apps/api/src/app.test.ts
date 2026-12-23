import { expect, test } from "vitest";
import { createApp } from "./app.ts";

test("la ruta de salud responde que la API está ok", async () => {
  const app = createApp({ logError: () => {} });

  const response = await app.request("/health");

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
});

test("un error inesperado se registra y no filtra detalles en la respuesta", async () => {
  const logged: unknown[] = [];
  const failure = new Error("token secreto en el mensaje");
  const app = createApp({ logError: (error) => logged.push(error) });
  app.get("/falla", () => {
    throw failure;
  });

  const response = await app.request("/falla");

  expect(response.status).toBe(500);
  expect(await response.text()).not.toContain("secreto");
  expect(logged).toEqual([failure]);
});
