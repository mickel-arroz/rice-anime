import {
  episodioUrl,
  type InicioUpload,
  type UltimoAgregado,
  ultimosAgregadosPath,
} from "@rice-anime/shared";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { Hono } from "hono";
import { insertAltas } from "./animes-nuevos.ts";
import { publishedMs } from "./catalogo.ts";
import type { Db } from "./db/db.ts";
import { isOfFicha } from "./db/de-ficha.ts";
import { episodio, ficha, ultimoAgregado } from "./db/schema.ts";
import type { RouteDependencies, SessionEnv } from "./session.ts";
import { bumpVistosConInicio } from "./version-de-vistos.ts";
import { type Activos, isUsado } from "./vista.ts";

/** Los Últimos agregados, los mismos para todos los Usuarios. Los escribe la Revisión. */
export function ultimosAgregadosRoutes({ db, requireSession }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();

  routes.get(ultimosAgregadosPath, requireSession, async (c) => {
    const found = await db
      .select({
        sitio: ultimoAgregado.sitio,
        slug: ultimoAgregado.slug,
        title: ficha.title,
        number: ultimoAgregado.number,
        imageUrl: ultimoAgregado.imageUrl,
      })
      .from(ultimoAgregado)
      .innerJoin(ficha, isOfFicha(ficha, ultimoAgregado))
      .where(isUsado(c.var.vista, ultimoAgregado.sitio))
      .orderBy(asc(ultimoAgregado.position));
    return c.json<UltimoAgregado[]>(found);
  });

  return routes;
}

/** ¿La lista es de un Sitio que se usa? */
export const isDeAlguno = (activos: Activos, { ultimos }: Pick<InicioUpload, "ultimos">) =>
  ultimos.some(({ sitio }) => activos.some(({ id }) => id === sitio));

const guardado = alias(ultimoAgregado, "guardado");
/**
 * Guarda lo que se leyó en el inicio de un Sitio: reemplaza la lista, suma los Animes nuevos y añade al
 * Catálogo lo que no tenga. De lo que ya tenía solo rellena cuándo se publicó un Episodio, si no se sabía:
 * del inicio solo se conoce un Episodio de cada Ficha, ni su portada, ni su descripción, ni su lista completa.
 *
 * Una versión anterior de la app puede traer el de un Sitio apagado: se guarda igual, pero su lista, que no se ve, no
 * reemplaza a la de uno que se usa.
 */
export async function saveInicio(db: Db, activos: Activos, { ultimos, nuevos }: InicioUpload) {
  const ids = activos.map(({ id }) => id);
  const canReplace = isDeAlguno(activos, { ultimos })
    ? sql`true`
    : sql`not exists (select 1 from ${ultimoAgregado} as ${guardado} where ${inArray(guardado.sitio, ids)})`;
  const now = new Date();
  // Como un solo JSON, por lo mismo que los Episodios de una Ficha.
  const rows = sql`json_each(${JSON.stringify(
    ultimos.map((one) => ({
      ...one,
      url: episodioUrl(one, one.number),
      // Está en la lista porque acaba de salir: si su Sitio no dice cuándo, cuenta desde ahora.
      publishedAt: publishedMs(one.publishedAt, now) ?? now.getTime(),
    })),
  )})`;
  const dated = sql`json_each(${JSON.stringify(
    ultimos.flatMap(({ publishedAt, ...one }) =>
      publishedAt === undefined ? [] : { ...one, publishedAt: publishedMs(publishedAt, now) },
    ),
  )}) as dated`;
  // Primero las Altas: de una que está en las dos listas vale su título. La imagen de un Último agregado no va:
  // es la del Episodio, y no su portada.
  const fichas = sql`json_each(${JSON.stringify([
    ...nuevos,
    ...ultimos.map(({ sitio, slug, title }) => ({ sitio, slug, title })),
  ])})`;
  // En una sola transacción: nadie ve la lista a medias, y un fallo deja la anterior.
  // Las columnas van en el orden de su tabla. `where true` separa el `from` de `on conflict`.
  await db.batch([
    bumpVistosConInicio(db, fichas),
    db
      .insert(ficha)
      .select(
        sql`select value ->> 'sitio', value ->> 'slug', value ->> 'title', value ->> 'imageUrl', null,
            ${now.getTime()}, null, null, null, null, null, value ->> 'tipo', null
          from ${fichas} where true`,
      )
      .onConflictDoUpdate({
        target: [ficha.sitio, ficha.slug],
        // Lo que el inicio no trae no borra lo guardado, y la carátula de la Ficha manda sobre la suya.
        set: {
          imageUrl: sql`coalesce(${ficha.imageUrl}, excluded.image_url)`,
          tipo: sql`coalesce(excluded.tipo, ${ficha.tipo})`,
        },
      }),
    insertAltas(db, nuevos, now),
    // Al abrir un Detalle se pudo guardar sin saber de cuándo era.
    db
      .update(episodio)
      .set({ publishedAt: sql`dated.value ->> 'publishedAt'` })
      .from(dated)
      .where(
        and(
          eq(episodio.sitio, sql`dated.value ->> 'sitio'`),
          eq(episodio.slug, sql`dated.value ->> 'slug'`),
          eq(episodio.number, sql`dated.value ->> 'number'`),
          isNull(episodio.publishedAt),
        ),
      ),
    db
      .insert(episodio)
      .select(
        sql`select value ->> 'sitio', value ->> 'slug', value ->> 'number', value ->> 'url', ${now.getTime()},
            value ->> 'publishedAt'
          from ${rows} where true`,
      )
      .onConflictDoNothing(),
    db.delete(ultimoAgregado).where(canReplace),
    db.insert(ultimoAgregado).select(
      sql`select key, value ->> 'sitio', value ->> 'slug', value ->> 'number', value ->> 'imageUrl'
          from ${rows} where ${canReplace}`,
    ),
  ]);
}
