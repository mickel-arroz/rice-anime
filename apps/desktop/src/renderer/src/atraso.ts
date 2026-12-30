import { type FichaDeAnime, type FichasDeAnime, type SitioId, sitioOf } from "@rice-anime/shared";
import { shortDayText } from "./dates.ts";
import { namesText } from "./sitios-text.ts";

export interface AtrasoNotice {
  title: string;
  text: string;
  /** Falta que el Usuario elija su Ficha en otro Sitio, que es el de `sitioPorElegir`. */
  canChoose: boolean;
}

/** El Sitio que lleva el Anime, que es el que va atrasado, y los que se miran después, por orden. */
function repartir({ sitios }: Pick<FichasDeAnime, "sitios">) {
  const index = sitios.findIndex(({ ficha }) => ficha);
  return { atrasado: sitios[index], siguientes: sitios.slice(index + 1) };
}

/** En qué Sitio hay que elegir su Ficha para buscar también ahí lo que falta. `null` si en ninguno. */
export const sitioPorElegir = (fichas: Pick<FichasDeAnime, "sitios">): SitioId | null =>
  repartir(fichas).siguientes.find(({ estado }) => estado === "unclear")?.sitio ?? null;

/** Qué se hace con lo que falta en los Sitios que van después. */
function planText(siguientes: FichaDeAnime[], porElegir: SitioId | null) {
  const names = (isIt: (estado: FichaDeAnime["estado"]) => boolean) =>
    siguientes.filter(({ estado }) => isIt(estado)).map(({ sitio }) => sitioOf(sitio));
  const missing = names((estado) => estado === "missing");
  const none = names((estado) => estado === "none");
  const buscados = names((estado) => !["unclear", "missing", "none"].includes(estado));
  const plan = [
    buscados.length > 0 && `En cada Revisión lo buscamos también en ${namesText(buscados)}.`,
    porElegir && `Elige cuál es en ${sitioOf(porElegir).name} y lo buscamos también ahí.`,
  ].filter(Boolean);
  if (plan.length > 0) return plan.join(" ");
  return [
    missing.length > 0 && `En ${namesText(missing)} no encontramos este Anime.`,
    none.length > 0 &&
      `Dijiste que este Anime no está en ${none.map(({ name }) => name).join(" ni en ")}.`,
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * Lo que se dice de un Anime que va atrasado en su Sitio, o `null` si no hace falta decir nada. `isAvailable`
 * dice si alguna de sus Fichas ya tiene ese Episodio.
 */
export function atrasoNotice(
  fichas: FichasDeAnime,
  isAvailable: (number: number) => boolean,
  now: Date,
): AtrasoNotice | null {
  const { atraso } = fichas;
  const { atrasado, siguientes } = repartir(fichas);
  if (!atraso || !atrasado || isAvailable(atraso.number)) return null;
  const { number, expectedAt } = atraso;
  const porElegir = sitioPorElegir(fichas);
  const missing = expectedAt
    ? `Esperábamos el Episodio ${number} el ${shortDayText(new Date(expectedAt), now)} y todavía no lo tiene.`
    : `Se saltó el Episodio ${number}: ya tiene el siguiente.`;
  return {
    title: `${sitioOf(atrasado.sitio).name} va atrasado con este Anime`,
    text: [missing, planText(siguientes, porElegir)].filter(Boolean).join(" "),
    canChoose: porElegir !== null,
  };
}
