import { expect, test } from "vitest";
import type { Page } from "../adapter.ts";
import { createSitioBrowser } from "../browser.ts";
import { createSitioReader } from "../sitio-reader.ts";
import { createJkanimeAdapter } from "./adapter.ts";
import { fixture } from "./testing.ts";

const html = fixture("busqueda-aproximada.html");

function setUp(respond: () => Promise<Page> = async () => ({ status: 200, html })) {
  const loads: string[] = [];
  const adapter = createJkanimeAdapter();
  const browser = createSitioBrowser({
    isVerificationPage: adapter.isVerificationPage,
    withPage: async (url, _signal, use) => {
      loads.push(url);
      return use({ ...(await respond()), post: () => Promise.reject(new Error("Sin uso")) });
    },
    openVerificationWindow: () => ({ focus: () => {}, close: () => {} }),
    isAppFocused: () => true,
    notifyVerification: () => {},
    onStateChange: () => {},
  });
  return {
    loads,
    search: createSitioReader({ adapter, browser, siteUrl: "https://jkanime.net/" }),
  };
}

test("busca en jkanime y entrega los Animes", async () => {
  const { loads, search } = setUp();

  expect(await search.search("one piece")).toMatchObject({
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

  await search.search(text);

  expect(loads).toEqual([url]);
});

test.each(["", "  ", "..", "/", "./"])("%j no busca nada ni visita jkanime", async (text) => {
  const { loads, search } = setUp();

  expect(await search.search(text)).toEqual({ status: "read", value: [] });
  expect(loads).toEqual([]);
});

test("una búsqueda nueva cancela la anterior", async () => {
  const first = Promise.withResolvers<Page>();
  const { loads, search } = setUp(() =>
    loads.length === 1 ? first.promise : Promise.resolve({ status: 200, html }),
  );

  const old = search.search("one");
  const latest = search.search("karin");
  first.resolve({ status: 200, html });

  expect(await old).toEqual({ status: "cancelled" });
  expect(await latest).toMatchObject({ status: "read" });
});

test("cancelar sin buscar nada no falla, y cancela la búsqueda en curso", async () => {
  const { search } = setUp(() => new Promise(() => {}));
  search.cancelSearch();

  const pending = search.search("karin");
  search.cancelSearch();

  expect(await pending).toEqual({ status: "cancelled" });
});
