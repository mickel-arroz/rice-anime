import { sitioPrincipal } from "@rice-anime/shared";
import type { SitioMirado } from "../../shared/descargas.ts";

/** Por qué no se bajó de un Sitio. */
export const whyNotIn: Record<SitioMirado["found"], string> = {
  missing: "no tiene este Episodio",
  "dubbed-only": "solo tiene este Episodio doblado",
  servidores: "no dio un enlace",
  verification: "pidió otra vez la verificación",
  changed: "cambió su página",
  unresponsive: "tampoco respondió",
};
/** Por qué no se baja del Sitio principal, si ya se sabe que allí no está como hace falta. */
export function principalText(sitios: SitioMirado[]) {
  const found = sitios.find(({ sitio }) => sitio === sitioPrincipal.id)?.found;
  if (found !== "dubbed-only" && found !== "missing") return "";
  return `${sitioPrincipal.name} ${whyNotIn[found]}. `;
}
