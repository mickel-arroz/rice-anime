import {
  animeav1,
  type FichaRef,
  jkanime,
  porSitio,
  type Sitio,
  type SitioId,
} from "@rice-anime/shared";
import { tercerSitio } from "@rice-anime/shared/testing";
import { expect, test, vi } from "vitest";
import { sinSitioOf, sinSitioText } from "./sin-sitio.ts";
import type { SitioState } from "./sitios.ts";

vi.mock(import("@rice-anime/shared/sitios"), async (original) =>
  (await import("@rice-anime/shared/testing")).conTercerSitio(original),
);

const [a, f, j] = [animeav1.id, tercerSitio.id, jkanime.id] as const;
const bien: SitioState = { needsVerification: false, isBlocked: false, caida: null };
const caido: SitioState = {
  ...bien,
  caida: { cause: "unresponsive", retryAt: "2026-12-30T10:00:00.000Z" },
};
const pide: SitioState = { ...bien, needsVerification: true, isBlocked: true };

/** Qué se dice de un Anime con Fichas en esos Sitios, y ya buscado en los otros. */
const dicho = (
  en: SitioId[],
  buscadoEn: SitioId[],
  estados: Partial<Record<SitioId, SitioState>> = {},
  activos: readonly Sitio[] = [animeav1, tercerSitio, jkanime],
) => {
  const fichas = en.map((sitio): FichaRef => ({ sitio, slug: "karin" }));
  const donde = { activos, sitios: porSitio((id) => estados[id] ?? bien) };
  const found = sinSitioOf({ fichas, buscadoEn }, donde);
  return found && sinSitioText(found);
};

test("con alguno que responde, no se dice nada", () => {
  expect(dicho([a], [f, j])).toBeNull();
  expect(dicho([a, j], [f], { [a]: caido })).toBeNull();
});

test("si el único que lo tiene no responde, lo nombra", () => {
  expect(dicho([a], [f, j], { [a]: caido })).toBe(
    "AnimeAV1 no responde, y ningún otro sitio lo tiene. La app vuelve a probar sola.",
  );
});

test("si no responde ninguno de los que lo tienen, los nombra todos", () => {
  expect(dicho([a, j], [f], { [a]: caido, [j]: caido })).toBe(
    "AnimeAV1 y jkanime no responden, y ningún otro sitio lo tiene. La app vuelve a probar sola.",
  );
  // Sin otro donde buscarlo, no se habla de otros.
  expect(dicho([a, j], [], { [a]: caido, [j]: caido }, [animeav1, jkanime])).toBe(
    "AnimeAV1 y jkanime no responden, y ningún otro sitio lo tiene. La app vuelve a probar sola.",
  );
});

test("si se apagaron los suyos no nombra ninguno", () => {
  expect(dicho([a], [f, j], {}, [tercerSitio, jkanime])).toBe(
    "Ninguno de los sitios que usa la app lo tiene ahora. Lo sigue buscando sola.",
  );
});

test("con uno apagado y otro caído habla del caído, que es el que puede volver solo", () => {
  // La API solo da la del que se usa.
  expect(dicho([j], [f], { [j]: caido }, [tercerSitio, jkanime])).toBe(
    "jkanime no responde, y ningún otro sitio lo tiene. La app vuelve a probar sola.",
  );
});

test.each([
  ["caído", { [a]: caido }, undefined],
  ["apagado", {}, [tercerSitio, jkanime]],
])(
  "con el suyo %s, no se dice hasta haberlo buscado en todos los demás",
  (_name, estados, activos) => {
    expect(dicho([a], [], estados, activos)).toBeNull();
    expect(dicho([a], [f], estados, activos)).toBeNull();
    // Tampoco si no se pudo buscar porque ese otro no está disponible.
    expect(dicho([a], [f], { ...estados, [j]: caido }, activos)).toBeNull();
    expect(dicho([a], [f, j], estados, activos)).not.toBeNull();
  },
);

test("si a uno solo le falta la verificación, no se dice", () => {
  expect(dicho([j], [a, f], { [j]: pide })).toBeNull();
  expect(dicho([a, j], [f], { [a]: caido, [j]: pide })).toBeNull();
});

test("uno libre que la pide cuenta como caído", () => {
  expect(dicho([a], [f, j], { [a]: pide })).not.toBeNull();
});

test("mientras no se comprueba que volvió, sigue contando como caído", () => {
  expect(dicho([j], [a, f], { [j]: { ...bien, porComprobar: "unresponsive" } })).not.toBeNull();
});

test("si volvió pidiendo la verificación, solo falta que la pase, aunque no se haya comprobado", () => {
  expect(dicho([j], [a, f], { [j]: { ...pide, porComprobar: "unresponsive" } })).toBeNull();
});

test("si el que lo tiene cambió su página, dice que hace falta actualizar la app", () => {
  const cambio: SitioState = {
    ...bien,
    caida: { cause: "changed", retryAt: "2026-12-30T10:00:00.000Z" },
  };
  const deAnimeav1 =
    "AnimeAV1 cambió su página y esta versión de rice-anime no la entiende: hace falta actualizar la app.";
  expect(dicho([a], [f, j], { [a]: cambio })).toBe(`${deAnimeav1} Ningún otro sitio lo tiene.`);
  // También mientras no se comprueba.
  expect(dicho([a], [f, j], { [a]: { ...bien, porComprobar: "changed" } })).toBe(
    `${deAnimeav1} Ningún otro sitio lo tiene.`,
  );
  expect(dicho([a, j], [f], { [a]: cambio, [j]: caido })).toBe(
    `jkanime no responde. La app vuelve a probar sola. ${deAnimeav1} Ningún otro sitio lo tiene.`,
  );
  expect(dicho([a, j], [f], { [a]: cambio, [j]: cambio })).toBe(
    "AnimeAV1 y jkanime cambiaron su página y esta versión de rice-anime no la entiende: hace falta actualizar la app. Ningún otro sitio lo tiene.",
  );
});
