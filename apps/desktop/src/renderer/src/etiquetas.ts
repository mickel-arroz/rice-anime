import {
  type EstadoDeAnime,
  type Seguimiento,
  type SitioId,
  sitioOf,
  type TipoDeAnime,
} from "@rice-anime/shared";
import { sinSitioName } from "../../shared/sin-sitio.ts";
import type { TagTone } from "./components/ui/Tag.tsx";
import type { AnimeTag } from "./components/ui/Tags.tsx";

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

/** La etiqueta de los que solo están en ese Sitio. */
const soloEn = (sitio: SitioId) => `Solo en ${sitioOf(sitio).name}`;

/**
 * Lo que se dice de un Anime, en su orden. Lo que no se sabe no lleva etiqueta. `deTipo`: el tono de su Tipo, que
 * en el Detalle se distingue de los géneros.
 */
export function etiquetasDe(
  anime: Partial<Pick<Seguimiento, "sitio" | "estado" | "tipo" | "isSoloEnRespaldo">> & {
    isSinSitio?: boolean;
  },
  deTipo: TagTone = "quiet",
): AnimeTag[] {
  const { sitio, estado, tipo, isSoloEnRespaldo, isSinSitio } = anime;
  return [
    ...(isSinSitio ? [{ text: sinSitioName, tone: "alert" as const }] : []),
    ...(estado ? [{ text: estadoNames[estado], tone: estado }] : []),
    ...(tipo ? [{ text: tipoNames[tipo], tone: deTipo }] : []),
    ...(sitio && isSoloEnRespaldo ? [{ text: soloEn(sitio) }] : []),
  ];
}
