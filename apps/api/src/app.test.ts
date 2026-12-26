import { expect, test } from "vitest";
import { createTestApi } from "./testing.ts";

test("la ruta de salud responde que la API está ok", async () => {
  const { app } = await createTestApi();

  const response = await app.request("/health");

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
});

test("un error inesperado se registra y no filtra detalles en la respuesta", async () => {
  const { app, errors } = await createTestApi();
  const failure = new Error("token secreto en el mensaje");
  app.get("/falla", () => {
    throw failure;
  });

  const response = await app.request("/falla");

  expect(response.status).toBe(500);
  expect(await response.text()).not.toContain("secreto");
  expect(errors).toEqual([failure]);
});
