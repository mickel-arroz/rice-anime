import { type Sitio, sitioOf } from "@rice-anime/shared";
import type { Fallo, SitioMirado } from "../../shared/descargas.ts";
import { type Dicho, whatHappens } from "./sitios-text.ts";

/** Por qué no se bajó de un Sitio, o de varios. */
const whyNotIn: Record<SitioMirado["found"], Dicho> = {
  missing: { one: "no tiene este Episodio", many: "no tienen este Episodio" },
  "dubbed-only": {
    one: "solo tiene este Episodio doblado",
    many: "solo tienen este Episodio doblado",
  },
  servidores: { one: "no dio un enlace", many: "no dieron un enlace" },
  verification: {
    one: "pidió otra vez la verificación",
    many: "pidieron otra vez la verificación",
  },
  changed: { one: "cambió su página", many: "cambiaron su página" },
  unresponsive: { one: "tampoco respondió", many: "tampoco respondieron" },
};

/** Un fallo, sin lo que se vio en los Sitios que ya no se usan: no se nombran. */
export const sinApagados = (fallo: Fallo, activos: readonly Sitio[]): Fallo => ({
  ...fallo,
  sitios: fallo.sitios.filter(({ sitio }) => activos.some(({ id }) => id === sitio)),
});

/** Por qué no se bajó de cada uno. */
export const whyNotTexts = (sitios: SitioMirado[]) =>
  whatHappens(
    sitios.map(({ sitio, found }) => ({ sitio: sitioOf(sitio), found })),
    whyNotIn,
  );

/** Por qué no se baja de los Sitios que van antes, si ya se sabe que allí no está como hace falta. */
export function anterioresText(sitios: SitioMirado[], activos: readonly Sitio[]) {
  // El último no va antes de ninguno.
  const mirados = activos
    .slice(0, -1)
    .flatMap(({ id }) => sitios.find(({ sitio }) => sitio === id) ?? []);
  const first = mirados.findIndex(({ found }) => found !== "dubbed-only" && found !== "missing");
  return whyNotTexts(first === -1 ? mirados : mirados.slice(0, first))
    .map((text) => `${text}. `)
    .join("");
}
