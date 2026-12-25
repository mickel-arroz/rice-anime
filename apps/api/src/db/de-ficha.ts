import type { FichaRef } from "@rice-anime/shared";
import { and, or, type SQLWrapper, sql } from "drizzle-orm";

/** Las columnas de una tabla que dicen de qué Ficha es cada fila. */
export type FichaColumns = Record<keyof FichaRef, SQLWrapper>;

/** ¿La fila es de esa Ficha? Vale para cualquier tabla, y la Ficha pueden ser columnas de otra. */
export const isOfFicha = (table: FichaColumns, { sitio, slug }: FichaRef | FichaColumns) =>
  and(sql`${table.sitio} = ${sitio}`, sql`${table.slug} = ${slug}`);

/** ¿La fila es de alguna de esas Fichas? Tiene que haber al menos una. */
export const isOfSome = (table: FichaColumns, fichas: FichaRef[]) =>
  or(...fichas.map((one) => isOfFicha(table, one)));

/** ¿La fila es de alguna de esas Fichas? `refs` es una consulta con su Sitio y su slug, en ese orden. */
export const isOfAnyFicha = (table: FichaColumns, refs: SQLWrapper) =>
  sql`(${table.sitio}, ${table.slug}) in ${refs}`;
