import { fichaKey, type SitioId, sitioOf } from "@rice-anime/shared";
import type { ApartadoCause, EpisodioApartado, EpisodioDescarga } from "../../shared/descargas.ts";

/** Lo que el Usuario tiene que hacer para que siga un Episodio que lo espera. */
export type ApartadoAction = { name: "verify"; sitio: SitioId };

interface ApartadoInfo {
  title: string;
  text: string;
  action: ApartadoAction;
}

/** Qué espera un solo Episodio. */
export function apartadoInfo(cause: ApartadoCause): ApartadoInfo {
  switch (cause.name) {
    case "verification":
      return {
        title: `Espera la verificación de ${sitioOf(cause.sitio).name}`,
        text: "Al pasarla baja solo.",
        action: { name: "verify", sitio: cause.sitio },
      };
  }
}

/** Los Episodios que siguen con lo mismo. */
export interface ApartadoGroup extends ApartadoInfo {
  id: string;
  /** En el orden de la cola. */
  animes: (Omit<EpisodioDescarga, "number"> & { numbers: number[] })[];
}

/** Los que esperan al Usuario, juntos por lo que tiene que hacer: una verificación por cada Sitio que la pide. */
export const apartadoGroups = (apartados: EpisodioApartado[]): ApartadoGroup[] =>
  [...Map.groupBy(apartados, ({ cause }) => cause.sitio)].map(([sitio, all]) => ({
    id: `verification/${sitio}`,
    title: `${sitioOf(sitio).name} pide una verificación`,
    text: `Pásala una vez y ${all.length === 1 ? "sigue solo" : `siguen solos los ${all.length}`}.`,
    action: { name: "verify", sitio },
    animes: byAnime(all),
  }));

const byAnime = (apartados: EpisodioApartado[]) =>
  [...Map.groupBy(apartados, fichaKey).values()].flatMap((all) => {
    const [first] = all;
    if (!first) return [];
    const { sitio, slug, title, startEpisodio } = first;
    return [{ sitio, slug, title, startEpisodio, numbers: all.map(({ number }) => number) }];
  });
