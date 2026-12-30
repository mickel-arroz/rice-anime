import { type FichaRef, fichaKey, tableroDownloadedCount } from "@rice-anime/shared";
import {
  type DescargasDeEstaPc,
  type EpisodioDescarga,
  principalIn,
} from "../../shared/descargas.ts";
import { attentionText, type EnEstaPc, enEstaPcByAnime } from "./en-esta-pc.ts";

export interface TableroRow extends FichaRef {
  title: string;
  startEpisodio: number | null;
  /** De menor a mayor. */
  cells: EnEstaPc[];
  /** "1 bajando, 2 fallaron", o "Al día". */
  summary: string;
}

/**
 * Las filas del tablero: el Anime que está bajando, los de la cola en su orden, los que están
 * aparte, y después los de actividad más reciente.
 */
export function tableroRows(fuentes: DescargasDeEstaPc): TableroRow[] {
  const { current, cola, apartados, sinSitio, terminadas } = fuentes;
  const ofAnime = enEstaPcByAnime(fuentes);
  const principalOf = principalIn(fuentes.emparejados);
  const animes = new Map<string, FichaRef & Pick<EpisodioDescarga, "title" | "startEpisodio">>();
  for (const { title, startEpisodio, ...one } of [
    ...(current ? [current] : []),
    ...(cola ?? []),
    ...apartados,
    ...sinSitio,
    ...terminadas,
  ]) {
    const ficha = principalOf(one);
    const key = fichaKey(ficha);
    if (!animes.has(key)) animes.set(key, { ...ficha, title, startEpisodio });
  }
  return [...animes.values()].map((anime) => {
    const all = [...ofAnime(anime).values()].sort((a, b) => a.number - b.number);
    const downloaded = all.filter(
      (one) => one.state === "downloaded" && one.last?.status !== "failed",
    );
    const hidden = new Set(downloaded.slice(0, -tableroDownloadedCount));
    return {
      ...anime,
      cells: all.filter((one) => !hidden.has(one)),
      summary: attentionText(all) || "Al día",
    };
  });
}
