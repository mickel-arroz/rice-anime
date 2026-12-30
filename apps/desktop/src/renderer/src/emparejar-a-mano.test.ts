import { animeav1, type FichaRef, jkanime, porSitio, type SitioId } from "@rice-anime/shared";
import { tercerSitio } from "@rice-anime/shared/testing";
import { expect, test, vi } from "vitest";
import type { SitioState } from "../../shared/sitios.ts";
import { sitioParaEmparejar } from "./emparejar-a-mano.ts";

vi.mock(import("@rice-anime/shared/sitios"), async (original) =>
  (await import("@rice-anime/shared/testing")).conTercerSitio(original),
);

const [a, f, j] = [animeav1.id, tercerSitio.id, jkanime.id] as const;
const bien: SitioState = { needsVerification: false, isBlocked: false, caida: null };
const caido: SitioState = { ...bien, caida: { cause: "unresponsive", retryAt: "" } };

const en = (
  suyos: SitioId[],
  estados: Partial<Record<SitioId, SitioState>> = {},
  unclear: SitioId[] = [],
) => {
  const fichas = suyos.map((sitio): FichaRef => ({ sitio, slug: "karin" }));
  const sitios = unclear.map((sitio) => ({ sitio, ficha: null, estado: "unclear" as const }));
  return sitioParaEmparejar(
    { fichas },
    { sitios },
    {
      activos: [animeav1, tercerSitio, jkanime],
      sitios: porSitio((id) => estados[id] ?? bien),
    },
  );
};

test("es el primero donde falta y que se puede leer", () => {
  expect(en([a], { [a]: caido })).toBe(f);
  expect(en([a], { [a]: caido, [f]: caido })).toBe(j);
});

test("va antes uno donde hay varias parecidas", () => {
  expect(en([a], { [a]: caido }, [j])).toBe(j);
});

test("si no se puede leer ninguno se ofrece igual, y si ya la tiene en todos, no", () => {
  expect(en([a], { [a]: caido, [f]: caido, [j]: caido })).toBe(f);
  expect(en([a, f, j], { [a]: caido, [f]: caido, [j]: caido })).toBeNull();
});
