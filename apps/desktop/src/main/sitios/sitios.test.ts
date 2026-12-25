import type { SitioId } from "@rice-anime/shared";
import { expect, test } from "vitest";
import type { AnimeEncontrado, SitioReading } from "../../shared/sitios.ts";
import { createSitios } from "./sitios.ts";

/** Dos Sitios abiertos, que solo anotan lo que se les pide. */
function setUp() {
  const calls: string[] = [];
  const pending = new Set<SitioId>();
  const open = (id: SitioId) => ({
    reader: {
      search: async (text: string): Promise<SitioReading<AnimeEncontrado[]>> => {
        calls.push(`${id}: busca ${text}`);
        return { status: "read", value: [] };
      },
      readUltimosAgregados: async () => {
        calls.push(`${id}: lee los Últimos agregados`);
        return { status: "read" as const, value: [] };
      },
      readHorario: async () => {
        calls.push(`${id}: lee el horario`);
        return { status: "read" as const, value: null };
      },
      readBusqueda: async (text: string) => {
        calls.push(`${id}: busca aparte ${text}`);
        return { status: "read" as const, value: [] };
      },
      cancelSearch: () => void calls.push(`${id}: cancela`),
      readAnime: async ({ slug }: { slug: string }) => {
        calls.push(`${id}: lee ${slug}`);
        return { status: "read" as const, value: null };
      },
    },
    browser: {
      getState: () => ({ needsVerification: pending.has(id) }),
      openVerification: () => void calls.push(`${id}: abre la verificación`),
    },
  });
  return {
    calls,
    pending,
    sitios: createSitios({ animeav1: open("animeav1"), jkanime: open("jkanime") }),
  };
}

test("busca solo en el Sitio que se le pide, y deja de buscar en los demás", async () => {
  const { calls, sitios } = setUp();

  await sitios.search("jkanime", "karin");
  expect(calls).toEqual(["animeav1: cancela", "jkanime: cancela", "jkanime: busca karin"]);
});

test("buscar aparte no cancela la búsqueda que hay en marcha", async () => {
  const { calls, sitios } = setUp();

  await sitios.readBusqueda("jkanime", "karin", { signal: new AbortController().signal });
  expect(calls).toEqual(["jkanime: busca aparte karin"]);
});

test("los Últimos agregados y el horario son del Sitio que se le pide", async () => {
  const { calls, sitios } = setUp();
  const options = { signal: new AbortController().signal };

  await sitios.readUltimosAgregados("animeav1", options);
  await sitios.readHorario("animeav1", options);
  await sitios.readUltimosAgregados("jkanime", options);
  expect(calls).toEqual([
    "animeav1: lee los Últimos agregados",
    "animeav1: lee el horario",
    "jkanime: lee los Últimos agregados",
  ]);
});

test("cada Ficha se lee en su Sitio", async () => {
  const { calls, sitios } = setUp();
  const options = { known: null, signal: new AbortController().signal };

  await sitios.readAnime({ sitio: "animeav1", slug: "karin" }, options);
  await sitios.readAnime({ sitio: "jkanime", slug: "karin" }, options);
  expect(calls).toEqual(["animeav1: lee karin", "jkanime: lee karin"]);
});

test("la verificación de cada uno va aparte, y si la piden los dos va antes la del principal", () => {
  const { calls, pending, sitios } = setUp();
  expect(sitios.getToVerify()).toBeNull();

  pending.add("jkanime");
  expect(sitios.getState()).toEqual({
    animeav1: { needsVerification: false },
    jkanime: { needsVerification: true },
  });
  expect(sitios.getToVerify()?.name).toBe("jkanime");
  pending.add("animeav1");
  expect(sitios.getToVerify()?.name).toBe("AnimeAV1");

  sitios.openVerification("jkanime");
  expect(calls).toEqual(["jkanime: abre la verificación"]);
});

test("un Sitio que no existe se rechaza: llega por IPC", () => {
  const { calls, sitios } = setUp();

  expect(() => sitios.search("otro" as SitioId, "karin")).toThrow();
  expect(() => sitios.openVerification("__proto__" as SitioId)).toThrow();
  expect(calls).toEqual([]);
});
