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
