import type { OrdenDeVistos } from "@rice-anime/shared";

/** En el orden en que se ofrecen. Los ordena la API, que los tiene todos. */
export const ordenDeVistosNames: Record<OrdenDeVistos, string> = {
  marked: "Últimos marcados",
  rated: "Mejor calificados",
  az: "Por nombre",
};
