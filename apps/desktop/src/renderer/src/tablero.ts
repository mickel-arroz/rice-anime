import { tableroDownloadedCount } from "@rice-anime/shared";
import type { EpisodioDescarga } from "../../shared/descargas.ts";
import { attentionText, type EnEstaPc, enEstaPcByAnime, type Fuentes } from "./en-esta-pc.ts";

export interface TableroRow {
  slug: string;
  title: string;
  startEpisodio: number | null;
  /** De menor a mayor. */
  cells: EnEstaPc[];
  /** "1 bajando, 2 fallaron", o "Al día". */
  summary: string;
}

/**
 * Las filas del tablero: el Anime que está bajando, los de la cola en su orden, los que esperan al
 * Usuario, y después los de actividad más reciente.
 */
export function tableroRows(fuentes: Fuentes): TableroRow[] {
  const { current, cola, apartados, terminadas } = fuentes;
  const ofAnime = enEstaPcByAnime(fuentes);
  const animes = new Map<string, Pick<EpisodioDescarga, "slug" | "title" | "startEpisodio">>();
  for (const { slug, title, startEpisodio } of [
    ...(current ? [current] : []),
    ...(cola ?? []),
    ...apartados,
    ...terminadas,
  ]) {
    if (!animes.has(slug)) animes.set(slug, { slug, title, startEpisodio });
  }
  return [...animes.values()].map((anime) => {
    const all = [...ofAnime(anime.slug).values()].sort((a, b) => a.number - b.number);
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
