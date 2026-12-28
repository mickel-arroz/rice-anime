import type { Seguimiento } from "@rice-anime/shared";
import { animeKeyIn, type DescargasState } from "../../shared/descargas.ts";
import type { Orden } from "../../shared/seguimientos.ts";

/** En el orden en que se ofrecen. */
export const ordenNames: Record<Orden, string> = { recent: "Más reciente", az: "A-Z", za: "Z-A" };

type Descargadas = Pick<DescargasState, "ultimas" | "emparejados">;

const { compare } = new Intl.Collator("es");
const byTitle = (a: Seguimiento, b: Seguimiento) => compare(a.title, b.title);

/** Los Seguimientos en ese orden. */
export function ordenar(
  seguimientos: Seguimiento[],
  orden: Orden,
  descargas: Descargadas,
): Seguimiento[] {
  if (orden === "az") return seguimientos.toSorted(byTitle);
  if (orden === "za") return seguimientos.toSorted((a, b) => byTitle(b, a));
  const downloadedAt = downloadedAtIn(descargas);
  return seguimientos
    .map((one) => ({ one, at: recentAt(one, downloadedAt(one)) }))
    .sort((a, b) => b.at - a.at || byTitle(a.one, b.one))
    .map(({ one }) => one);
}

/** Cuándo tuvo algo nuevo: un Episodio que salió, o uno que bajó en esta PC. Si no se sabe, cuándo lo siguió. */
function recentAt({ lastEpisodio, createdAt }: Seguimiento, downloadedAt: number | undefined) {
  const publishedAt = lastEpisodio?.publishedAt;
  const known = [publishedAt ? Date.parse(publishedAt) : [], downloadedAt ?? []].flat();
  return known.length > 0 ? Math.max(...known) : Date.parse(createdAt);
}

/** Cuándo terminó en esta PC la última Descarga exitosa de cada Anime, de cualquiera de sus Fichas. */
function downloadedAtIn({ ultimas, emparejados }: Descargadas) {
  const animeKey = animeKeyIn({ emparejados });
  const latest = new Map<string, number>();
  for (const one of ultimas) {
    const key = animeKey(one);
    latest.set(key, Math.max(latest.get(key) ?? 0, Date.parse(one.finishedAt)));
  }
  return (seguimiento: Seguimiento) => latest.get(animeKey(seguimiento));
}
