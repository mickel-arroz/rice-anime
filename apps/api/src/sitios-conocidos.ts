import { type SitioId, sitiosConocidos, sitiosSinCabecera } from "@rice-anime/shared";

/**
 * Los Sitios que conoce la app que hace la petición, por su cabecera. Si no la manda, o no se entiende, los de las
 * versiones que no la tenían. Uno que esta API no conoce se salta: puede ser de una app más nueva.
 */
export function readSitiosConocidos(header: string | undefined): readonly SitioId[] {
  const said = (header ?? "").split(",").map((one) => one.trim());
  if (!said.every((one) => /^[\w-]+$/.test(one))) return sitiosSinCabecera;
  const known = sitiosConocidos.map(({ id }) => id).filter((id) => said.includes(id));
  return known.length > 0 ? known : sitiosSinCabecera;
}
