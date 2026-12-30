import type { Sitio } from "@rice-anime/shared";
import type { Origen } from "../../shared/descargas.ts";

/**
 * De dónde bajó un video, para añadirlo a una frase: ", de AnimeAV1 con MP4Upload". De los de otra versión solo se
 * sabe el Sitio, y uno apagado no se nombra.
 */
export function origenText({ sitio, videoServer }: Origen, activos: readonly Sitio[]) {
  const name = activos.find(({ id }) => id === sitio)?.name;
  const parts = [name && `de ${name}`, videoServer && `con ${videoServer}`].filter(Boolean);
  return parts.length > 0 ? `, ${parts.join(" ")}` : "";
}
