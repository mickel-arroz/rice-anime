import { fichaKey, type Visto } from "@rice-anime/shared";
import type { OrdenDeVistos } from "../../shared/vistos.ts";

/** En el orden en que se ofrecen. */
export const ordenDeVistosNames: Record<OrdenDeVistos, string> = {
  marked: "Últimos marcados",
  rated: "Mejor calificados",
  az: "Por nombre",
};

type Comparar = (a: Visto, b: Visto) => number;

const { compare } = new Intl.Collator("es");
const byFicha: Comparar = (a, b) => compare(fichaKey(a), fichaKey(b));
const byTitle: Comparar = (a, b) => compare(a.title, b.title) || byFicha(a, b);

/** Los empates acaban en la Ficha: así tienen siempre el mismo orden, lleguen como lleguen. */
const comparar: Record<OrdenDeVistos, Comparar> = {
  marked: (a, b) => Date.parse(b.markedAt) - Date.parse(a.markedAt) || byFicha(a, b),
  rated: (a, b) => b.calificacion - a.calificacion || byTitle(a, b),
  az: byTitle,
};

/** Los Vistos en ese orden. */
export const ordenarVistos = (vistos: Visto[], orden: OrdenDeVistos): Visto[] =>
  vistos.toSorted(comparar[orden]);
