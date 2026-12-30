import { expect, test, vi } from "vitest";
import { animeav1, jkanime, sitioId, sitiosActivos, sitiosActivosFrom } from "../index.ts";

test("la lista de Sitios activos tiene alguno, no repite ninguno y todos son conocidos", async () => {
  // La de verdad, y no la que `vitest.setup.ts` da a las demás pruebas.
  vi.resetModules();
  const { sitiosActivos, sitiosConocidos } = await import("./sitios.ts");
  const ids = sitiosActivos.map(({ id }) => id);

  expect(ids).not.toEqual([]);
  expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
  expect(sitiosActivos.filter((sitio) => !sitiosConocidos.some((one) => one === sitio))).toEqual(
    [],
  );
});

test("AnimeAV1 es libre, y jkanime pide la verificación", () => {
  expect(animeav1.isLibre).toBe(true);
  expect(jkanime.isLibre).toBe(false);
});

test("un dato guardado de cualquier Sitio conocido vale, y el de otro no", () => {
  expect(sitioId.safeParse("animeav1").success).toBe(true);
  expect(sitioId.safeParse("jkanime").success).toBe(true);
  expect(sitioId.safeParse("otro").success).toBe(false);
});

test("las pruebas pueden decir otra lista de activos, en su orden", () => {
  expect(sitiosActivosFrom("jkanime,animeav1")).toEqual([jkanime, animeav1]);
  expect(sitiosActivosFrom("jkanime")).toEqual([jkanime]);
});

test("sin decir otra lista de activos, es la de verdad", () => {
  expect(sitiosActivosFrom(undefined)).toBe(sitiosActivos);
});

test("otra lista de activos con un Sitio que no se conoce es un error, y no uno menos", () => {
  expect(() => sitiosActivosFrom("jkanime,otro")).toThrow("otro");
});
