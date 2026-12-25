import type { ApartadoCause, EpisodioApartado, EpisodioDescarga } from "../../shared/descargas.ts";

/** Lo que el Usuario tiene que hacer para que siga un Episodio que lo espera. */
export type ApartadoAction = "verify";

interface ApartadoInfo {
  title: string;
  text: string;
  action: ApartadoAction;
}

/** Qué espera un solo Episodio. `sitio` es el nombre del Sitio. */
export function apartadoInfo(cause: ApartadoCause, sitio: string): ApartadoInfo {
  switch (cause.name) {
    case "verification":
      return {
        title: `Espera la verificación de ${sitio}`,
        text: "Al pasarla baja solo.",
        action: "verify",
      };
  }
}

/** Los Episodios que siguen con lo mismo. */
export interface ApartadoGroup extends ApartadoInfo {
  id: string;
  /** En el orden de la cola. */
  animes: (Omit<EpisodioDescarga, "number"> & { numbers: number[] })[];
}

/** Los que esperan al Usuario, juntos por lo que tiene que hacer. */
export function apartadoGroups(apartados: EpisodioApartado[], sitio: string): ApartadoGroup[] {
  const verification = apartados.filter(({ cause }) => cause.name === "verification");
  if (verification.length === 0) return [];
  const { length } = verification;
  return [
    {
      id: "verification",
      title: `${sitio} pide una verificación`,
      text: `Pásala una vez y ${length === 1 ? "sigue solo" : `siguen solos los ${length}`}.`,
      action: "verify",
      animes: byAnime(verification),
    },
  ];
}

const byAnime = (apartados: EpisodioApartado[]) =>
  [...Map.groupBy(apartados, ({ slug }) => slug)].map(([slug, all]) => ({
    slug,
    title: all[0]?.title ?? slug,
    startEpisodio: all[0]?.startEpisodio ?? null,
    numbers: all.map(({ number }) => number),
  }));
