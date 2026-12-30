import { sitiosConocidos } from "@rice-anime/shared";
import { expect, test } from "vitest";
import { createApiClient } from "./api-client.ts";

test("se identifica como rice-anime y conserva las cabeceras de cada petición", async () => {
  let sent = new Headers();
  const api = createApiClient({
    baseUrl: "https://api.test",
    fetch: async (input, init) => {
      sent = new Request(input, init).headers;
      return new Response();
    },
  });

  await api.request("/me", { headers: { authorization: "Bearer t1" } });

  expect(sent.get("user-agent")).toBe("rice-anime");
  expect(sent.get("authorization")).toBe("Bearer t1");
});

test("dice en todas las peticiones qué Sitios conoce, también al mirar si la API responde", async () => {
  const sent: (string | null)[] = [];
  const api = createApiClient({
    baseUrl: "https://api.test",
    fetch: async (input, init) => {
      sent.push(new Request(input, init).headers.get("x-sitios-conocidos"));
      return Response.json({ status: "ok" });
    },
  });

  await api.getStatus();
  await api.request("/me");
  await api.request("/vistos", { method: "PUT", headers: { "x-sitios-conocidos": "otro" } });

  // Los que valida al leer una respuesta: si dijera menos, le faltarían; si dijera más, la rechazaría.
  const conocidos = sitiosConocidos.map(({ id }) => id).join();
  expect(sent).toEqual([conocidos, conocidos, conocidos]);
});
