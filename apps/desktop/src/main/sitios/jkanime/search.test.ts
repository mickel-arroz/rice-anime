import { jkanime } from "@rice-anime/shared";
import { expect, test } from "vitest";
import { createSitioBrowser } from "../browser.ts";
import { createSitioReader } from "../sitio-reader.ts";
import { createJkanimeAdapter } from "./adapter.ts";
import { fixture } from "./testing.ts";

const html = fixture("busqueda-aproximada.html");

function setUp() {
  const loads: string[] = [];
  const adapter = createJkanimeAdapter();
  const browser = createSitioBrowser({
    sitio: jkanime,
    isVerificationPage: adapter.isVerificationPage,
    withPage: async (url, _signal, use) => {
      loads.push(url);
      return use({ status: 200, html, post: () => Promise.reject(new Error("Sin uso")) });
    },
    openVerificationWindow: () => ({ focus: () => {}, close: () => {} }),
    isAppFocused: () => true,
    notifyVerification: () => {},
    onStateChange: () => {},
  });
  const reader = createSitioReader({ adapter, browser, siteUrl: "https://jkanime.net/" });
  const { signal } = new AbortController();
  return { loads, search: (text: string) => reader.readBusqueda(text, { signal }) };
}

test("busca en jkanime y entrega los Animes", async () => {
  const { loads, search } = setUp();

  expect(await search("one piece")).toMatchObject({
    status: "read",
    value: [{ slug: "kamichama-karin" }, { slug: "karin" }],
  });
  expect(loads).toEqual(["https://jkanime.net/buscar/one%20piece/"]);
});

test.each([
  ["Fate/stay night", "https://jkanime.net/buscar/Fate%20stay%20night/"],
  ["  ¿qué?  #1 ", "https://jkanime.net/buscar/%C2%BFqu%C3%A9%3F%20%231/"],
  ["../one-piece", "https://jkanime.net/buscar/..%20one-piece/"],
])("%j no se sale de la página de búsqueda", async (text, url) => {
  const { loads, search } = setUp();

  await search(text);

  expect(loads).toEqual([url]);
});

test.each(["", "  ", "..", "/", "./"])("%j no busca nada ni visita jkanime", async (text) => {
  const { loads, search } = setUp();

  expect(await search(text)).toEqual({ status: "read", value: [] });
  expect(loads).toEqual([]);
});
