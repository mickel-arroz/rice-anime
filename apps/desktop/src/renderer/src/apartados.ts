import { fichaKey, type Sitio, type SitioId, sitioOf } from "@rice-anime/shared";
import type { EpisodioApartado, EpisodioDescarga, FichaPorElegir } from "../../shared/descargas.ts";

/** Lo que el Usuario tiene que hacer para que siga un Episodio que lo espera. */
export type ApartadoAction =
  { name: "verify"; sitio: SitioId } | { name: "choose"; anime: FichaPorElegir };

interface ApartadoInfo {
  title: string;
  text: string;
  action: ApartadoAction;
}

const actionFor = ({ cause, sitio, slug, title }: EpisodioApartado): ApartadoAction =>
  cause.name === "choose"
    ? { name: "choose", anime: { sitio, slug, title, en: cause.sitio } }
    : { name: "verify", sitio: cause.sitio };

/** El primer Sitio, si es otro que el que lo hace esperar. */
const principalFor = ({ cause }: EpisodioApartado, [principal]: readonly Sitio[]) =>
  principal?.id === cause.sitio ? undefined : principal;

/** Mientras espera a otro Sitio, puede que lo dé el primero. */
const canComeOut = (apartado: EpisodioApartado, activos: readonly Sitio[]) =>
  principalFor(apartado, activos) !== undefined && apartado.enPrincipal !== "no-anime";

/** Qué espera un solo Episodio. `activos` son los Sitios que se usan, por prioridad. */
export function apartadoInfo(apartado: EpisodioApartado, activos: readonly Sitio[]): ApartadoInfo {
  const { cause, enPrincipal } = apartado;
  const { name } = sitioOf(cause.sitio);
  const action = actionFor(apartado);
  const principal = principalFor(apartado, activos)?.name;
  if (cause.name === "choose") {
    const why = principal && `${principal} no lo ${enPrincipal === "failed" ? "dio" : "tiene"}, y`;
    const text = `${why ? `${why} en` : "En"} ${name} hay varios Animes parecidos.`;
    return { title: "Espera que elijas la Ficha", text, action };
  }
  const title = `Espera la verificación de ${name}`;
  if (!canComeOut(apartado, activos)) return { title, text: "Al pasarla baja solo.", action };
  const text =
    enPrincipal === "no-episodio"
      ? `${principal} no lo tiene todavía. Al pasarla baja solo, y en cada Revisión miramos si ya salió ahí.`
      : `${principal} no lo dio. Al pasarla baja solo, y en cada Revisión volvemos a probar ahí.`;
  return { title, text, action };
}

/** Los Episodios que siguen con lo mismo. */
export interface ApartadoGroup extends ApartadoInfo {
  id: string;
  /** En el orden de la cola. */
  animes: (Omit<EpisodioDescarga, "number"> & { numbers: number[] })[];
}

/**
 * Los que esperan al Usuario, juntos por lo que tiene que hacer: una verificación por cada Sitio que la
 * pide, y elegir la Ficha de cada Anime.
 */
export const apartadoGroups = (
  apartados: EpisodioApartado[],
  activos: readonly Sitio[],
): ApartadoGroup[] =>
  [...Map.groupBy(apartados, groupId)].flatMap(([id, all]) => {
    const [first] = all;
    return first
      ? [{ id, ...groupInfo(first, all, activos), action: actionFor(first), animes: byAnime(all) }]
      : [];
  });

const groupId = ({ cause, sitio, slug }: EpisodioApartado) =>
  cause.name === "choose"
    ? `choose/${cause.sitio}/${fichaKey({ sitio, slug })}`
    : `verification/${cause.sitio}`;

function groupInfo(
  { cause, title, number }: EpisodioApartado,
  all: EpisodioApartado[],
  activos: readonly Sitio[],
) {
  const { name } = sitioOf(cause.sitio);
  const isOne = all.length === 1;
  if (cause.name === "choose") {
    const which = isOne
      ? `sigue solo su Episodio ${number}`
      : `siguen solos sus ${all.length} Episodios`;
    return {
      title: `¿Cuál es ${title} en ${name}?`,
      text: `Hay varios parecidos y no queremos bajar otro Anime. Al elegirlo ${which}.`,
    };
  }
  const pass = `Pásala una vez y ${isOne ? "sigue solo" : `siguen solos los ${all.length}`}.`;
  const [principal] = activos;
  const again =
    principal && all.some((one) => canComeOut(one, activos))
      ? ` En cada Revisión miramos también si ya ${isOne ? "salió" : "salieron"} en ${principal.name}.`
      : "";
  return { title: `${name} pide una verificación`, text: pass + again };
}

const byAnime = (apartados: EpisodioApartado[]) =>
  [...Map.groupBy(apartados, fichaKey).values()].flatMap((all) => {
    const [first] = all;
    if (!first) return [];
    const { sitio, slug, title, startEpisodio } = first;
    return [{ sitio, slug, title, startEpisodio, numbers: all.map(({ number }) => number) }];
  });
