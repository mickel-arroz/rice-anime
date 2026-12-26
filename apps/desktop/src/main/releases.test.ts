import { expect, test, vi } from "vitest";
import { createReleasesFeed } from "./releases.ts";

const feed = (version: string, response: () => Response | Promise<Response>) => {
  const fetch = vi.fn(async (_url: string | URL | Request) => response());
  return { fetch, check: createReleasesFeed({ version, fetch }) };
};
const { signal } = new AbortController();
const release = (tag_name: string) => () => Response.json({ tag_name, name: "Una versión" });

test.each([
  ["1.3.0", "v1.4.0", "1.4.0"],
  ["1.9.0", "v1.10.0", "1.10.0"],
  ["1.3.0", "v2.0.0", "2.0.0"],
  ["1.3.9", "v1.3.10", "1.3.10"],
  // Una versión de prueba, o de desarrollo, es anterior a la definitiva.
  ["1.4.0-beta.1", "v1.4.0", "1.4.0"],
  ["0.0.0-dev.57", "v0.1.0", "0.1.0"],
  ["1.4.0", "v1.4.0", null],
  ["1.4.0", "v1.3.9", null],
  ["2.0.0", "v1.10.0", null],
  ["1.5.0-beta.1", "v1.4.0", null],
])("con la %s instalada y la %s publicada, la nueva es %s", async (installed, tag, expected) => {
  const { check, fetch } = feed(installed, release(tag));

  expect(await check(signal)).toBe(expected);
  expect(String(fetch.mock.calls[0]?.[0])).toBe(
    "https://api.github.com/repos/mickel-arroz/rice-anime/releases/latest",
  );
});

test("mientras no se haya publicado ninguna, no hay versión nueva", async () => {
  const { check } = feed("1.3.0", () => Response.json({ message: "Not Found" }, { status: 404 }));

  expect(await check(signal)).toBeNull();
});

test.each([
  ["sin red", () => Promise.reject(new TypeError("fetch failed"))],
  ["con demasiadas peticiones", () => new Response(null, { status: 403 })],
  ["si GitHub falla", () => new Response(null, { status: 503 })],
  ["si responde otra cosa", () => new Response("<html>Entra en la red del hotel</html>")],
  ["si el tag no es una versión", release("ultima")],
])("%s no se sabe si la hay", async (_name, response) => {
  await expect(feed("1.3.0", response).check(signal)).rejects.toThrow();
});
