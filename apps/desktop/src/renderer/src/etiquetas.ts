import type { EstadoDeAnime, Seguimiento, TipoDeAnime } from "@rice-anime/shared";
import type { TagTone } from "./components/ui/Tag.tsx";
import type { AnimeTag } from "./components/ui/Tags.tsx";
import { soloEnRespaldo } from "./solo-en-respaldo.ts";

export const estadoNames: Record<EstadoDeAnime, string> = {
  airing: "En emisión",
  finished: "Finalizado",
};

/** Los mismos para todos los Sitios, y en singular. */
export const tipoNames: Record<TipoDeAnime, string> = {
  series: "Serie",
  movie: "Película",
  ova: "OVA",
  ona: "ONA",
  special: "Especial",
};

/**
 * Lo que se dice de un Anime, en su orden. Lo que no se sabe no lleva etiqueta. `deTipo`: el tono de su Tipo, que
 * en el Detalle se distingue de los géneros.
 */
export function etiquetasDe(
  anime: Partial<Pick<Seguimiento, "estado" | "tipo" | "isSoloEnRespaldo">>,
  deTipo: TagTone = "quiet",
): AnimeTag[] {
  const { estado, tipo, isSoloEnRespaldo } = anime;
  return [
    ...(estado ? [{ text: estadoNames[estado], tone: estado }] : []),
    ...(tipo ? [{ text: tipoNames[tipo], tone: deTipo }] : []),
    ...(isSoloEnRespaldo ? [{ text: soloEnRespaldo }] : []),
  ];
}
