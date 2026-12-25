import {
  type FichaDeAnime,
  type FichasDeAnime,
  sitioPrincipal,
  sitioRespaldo,
} from "@rice-anime/shared";
import { shortDayText } from "./dates.ts";

export interface AtrasoNotice {
  title: string;
  text: string;
  /** Falta que el Usuario elija la Ficha del Sitio de respaldo. */
  canChoose: boolean;
}

/** Qué se hace en el Sitio de respaldo con lo que falta. */
function planText(estado: FichaDeAnime["estado"] | undefined) {
  const { name } = sitioRespaldo;
  switch (estado) {
    case "unclear":
      return `Elige cuál es en ${name} y lo buscamos también ahí.`;
    case "missing":
      return `En ${name} no encontramos este Anime.`;
    case "none":
      return `Dijiste que este Anime no está en ${name}.`;
    default:
      return `En cada Revisión lo buscamos también en ${name}.`;
  }
}

/**
 * Lo que se dice de un Anime que va atrasado en el Sitio principal, o `null` si no hace falta decir nada.
 * `isAvailable` dice si alguna de sus Fichas ya tiene ese Episodio.
 */
export function atrasoNotice(
  { sitios, atraso }: FichasDeAnime,
  isAvailable: (number: number) => boolean,
  now: Date,
): AtrasoNotice | null {
  if (!atraso || isAvailable(atraso.number)) return null;
  const { number, expectedAt } = atraso;
  const estado = sitios.find(({ sitio }) => sitio === sitioRespaldo.id)?.estado;
  const missing = expectedAt
    ? `Esperábamos el Episodio ${number} el ${shortDayText(new Date(expectedAt), now)} y todavía no lo tiene.`
    : `Se saltó el Episodio ${number}: ya tiene el siguiente.`;
  return {
    title: `${sitioPrincipal.name} va atrasado con este Anime`,
    text: `${missing} ${planText(estado)}`,
    canChoose: estado === "unclear",
  };
}
