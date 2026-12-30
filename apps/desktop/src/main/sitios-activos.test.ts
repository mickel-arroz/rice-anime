import { animeav1, jkanime, porSitio, type Sitio } from "@rice-anime/shared";
import { tercerSitio } from "@rice-anime/shared/testing";
import { describe, expect, test, vi } from "vitest";
import { isComoCaido } from "../shared/sitios.ts";
import {
  enCola,
  fakeApi,
  prepareDescargas,
  setUp as setUpDescargas,
} from "./descargas/testing-descargas.ts";
import { verificationPage } from "./sitios/jkanime/testing.ts";
import { advance, minute, open, prepareRevision, setUp } from "./testing-revision.ts";

vi.mock(import("@rice-anime/shared/sitios"), async (original) =>
  (await import("@rice-anime/shared/testing")).conTercerSitio(original),
);

const signal = () => new AbortController().signal;

describe("la Revisión", () => {
  prepareRevision();

  test.each([
    ["al volver un Sitio lee lo que le faltó de él", false, ["karin", "karin"]],
    ["si lo apagan antes, ya no lo lee", true, ["karin"]],
  ])("%s", async (_case, isApagado, visitas) => {
    const activos: Sitio[] = [animeav1, jkanime];
    const { sites } = await open(
      { slugs: ["bleach"], respaldo: ["karin"], activos },
      ({ jkanime }) => {
        jkanime.respond = () => verificationPage;
      },
    );
    await advance(minute);
    if (isApagado) activos.pop();
    sites.jkanime.solve();
    await advance(minute);

    expect(sites.jkanime.slugs()).toEqual(visitas);
  });

  test("solo se ofrece la verificación del que no es libre, y no la de uno apagado", async () => {
    const activos: Sitio[] = [animeav1, jkanime];
    const { sitios, sites } = setUp({ activos });
    for (const id of ["animeav1", "jkanime"] as const) {
      sites[id].respond = () => verificationPage;
      await sitios.readInicio(id, { signal: signal(), whenAsked: "skip" });
    }

    expect(sitios.getToVerify()).toBe(jkanime);
    activos.pop();
    expect(sitios.getToVerify()).toBeNull();
  });

  test("si la API dice que jkanime es libre, su verificación deja de ofrecerse y cuenta como caído; si lo deja de decir, vuelve", async () => {
    const world = await open({ slugs: ["bleach"], respaldo: ["karin"], activos: [jkanime] }, (it) =>
      it.bothRespond(verificationPage),
    );
    const { api, sitios, sites, setActivos } = world;
    const estado = () => sitios.getState().jkanime;
    await advance(minute);
    expect(sitios.getToVerify()).toBe(jkanime);
    expect(sites.jkanime.notifications).toBe(1);
    expect(api.ends).toEqual([]);

    setActivos([{ ...jkanime, isLibre: true }]);
    await advance(minute);
    expect(sitios.getToVerify()).toBeNull();
    expect(estado()).toMatchObject({ needsVerification: false, caida: { cause: "unresponsive" } });
    expect(sites.jkanime.notifications).toBe(1);
    // No se queda esperando al Usuario con el candado.
    expect(api.lock).toBeNull();

    setActivos([jkanime]);
    await advance(16 * minute);
    expect(sitios.getToVerify()).toBe(jkanime);
    sites.jkanime.solve();
    await advance(minute);
    expect(api.ends.at(-1)).toBe("completed");
  });

  test("solo se prueba solo el primero de la lista, sea cual sea", async () => {
    const activos: Sitio[] = [tercerSitio, jkanime, animeav1];
    const { sitios, sites } = setUp({ activos });
    for (const { id } of activos) {
      sites[id].respond = () => ({ status: 503, html: "" });
      await sitios.readInicio(id, { signal: signal() });
    }
    await advance(16 * minute);

    expect(activos.map(({ id }) => sites[id].visits.length)).toEqual([2, 1, 1]);
  });

  test("el tercer Sitio se lee como cualquier otro", async () => {
    const { sitios, visited } = setUp({ activos: [tercerSitio] });

    const inicio = await sitios.readInicio(tercerSitio.id, { signal: signal() });

    if (inicio.status !== "read") throw new Error(inicio.status);
    expect(inicio.value.ultimos.length).toBeGreaterThan(0);
    expect(new Set(inicio.value.ultimos.map(({ sitio }) => sitio))).toEqual(new Set(["animeflv"]));
    expect(visited).toEqual(["AnimeFLV: (inicio)"]);
  });
});

describe("las Descargas", () => {
  prepareDescargas();

  test("los Sitios que se miraron salen en el orden de la lista de activos", async () => {
    const api = fakeApi(enCola("karin", "Karin", 1));
    const { sync, descargas, tested } = setUpDescargas({
      api,
      activos: [jkanime, animeav1],
      porSitio: {},
    });
    tested.findFicha = async ({ slug }, sitio) => ({ status: "found", ficha: { sitio, slug } });

    await sync();

    expect(new Set(tested.visited)).toEqual(new Set(["animeav1", "jkanime"]));
    const [karin] = descargas.getState().terminadas;
    if (karin?.last?.status !== "failed") throw new Error("No falló");
    expect(karin.last.fallo.sitios.map(({ sitio }) => sitio)).toEqual(["jkanime", "animeav1"]);
  });
});

test("un Sitio libre que pide la verificación cuenta como caído, y uno con verificación no", () => {
  expect(isComoCaido(animeav1, "verification")).toBe(true);
  expect(isComoCaido(jkanime, "verification")).toBe(false);
  for (const sitio of [animeav1, jkanime]) {
    expect(isComoCaido(sitio, "unresponsive")).toBe(true);
    expect(isComoCaido(sitio, "changed")).toBe(true);
    expect(isComoCaido(sitio, null)).toBe(false);
  }
});

test("algo de cada Sitio conocido incluye al tercero", () => {
  expect(porSitio((id) => id)).toEqual({
    ...{ animeav1: "animeav1", jkanime: "jkanime", animeflv: "animeflv" },
  });
});
