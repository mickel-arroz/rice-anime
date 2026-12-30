import type { FichaRef } from "@rice-anime/shared";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { alias } from "drizzle-orm/sqlite-core";
import { isVistoQueGuarda, sitioOrder } from "./anime.ts";
import type { Db } from "./db/db.ts";
import { type FichaColumns, isOfFicha, isOfSome } from "./db/de-ficha.ts";
import {
  descarga,
  episodio,
  fichaAnterior,
  emparejamientoManual as manual,
  seguimiento,
  solicitud,
  visto,
} from "./db/schema.ts";
import { spreadDescarteStatements } from "./descartes.ts";
import { type Decision, type DecisionDe, type FichaDeGrupo, guardarGrupos } from "./grupos.ts";
import { bumpVistosOf } from "./version-de-vistos.ts";
import type { Activos } from "./vista.ts";

/** Las Fichas que se quedan en un Anime al quitarle una: siempre hay alguna. */
export type Siguen = [FichaRef, ...FichaRef[]];

/** Un Usuario dice cuál es la Ficha de su Anime en un Sitio. */
export interface Correccion {
  userId: string;
  siguen: Siguen;
  /** Todas las que tiene el Anime desde ahora. */
  quedan: Siguen;
  /** La que tenía en este Sitio, si la tenía y es otra. */
  quitada: FichaRef | null;
  /** La que tiene desde ahora. `null` si ahí no hay ninguna. */
  elegida: FichaRef | null;
  /** Las del Anime que la tenía hasta ahora, si era otro y no cabe entero en este. */
  pierden: Siguen | null;
  /** Lo que cambia de sus grupos. */
  guardar: DecisionDe[];
  /** Cómo quedan. */
  fichas: FichaDeGrupo[];
  /** Las que había. Las que siguen están también en `guardar`. */
  dudas: Decision[];
}

type Statements = BatchItem<"sqlite">[];

/** Todo lo que hay que escribir. Va en una sola transacción: se corrige entero, o nada. */
export function correccionStatements(
  db: Db,
  activos: Activos,
  { userId, siguen, quedan, quitada, elegida, pierden, guardar, fichas, dudas }: Correccion,
  startEpisodio?: number,
): Statements {
  return [
    ...(quitada ? leave(db, activos, userId, quitada, siguen, quedan) : []),
    ...(pierden && elegida ? leave(db, activos, userId, elegida, pierden) : []),
    // Si antes había quitado alguna de las que quedan, vuelve a ser suya.
    db
      .delete(fichaAnterior)
      .where(
        and(
          eq(fichaAnterior.userId, userId),
          isOfSome(fichaAnterior, quedan),
          isOfSome(anterior, quedan),
        ),
      ),
    ...(dudas.length > 0
      ? [
          db
            .delete(manual)
            .where(
              and(
                eq(manual.userId, userId),
                isOfSome(manual, dudas),
                isNull(manual.otroSlug),
                eq(manual.chosen, false),
              ),
            ),
        ]
      : []),
    ...guardarGrupos(db, guardar, fichas),
    ...(startEpisodio === undefined
      ? []
      : [
          db
            .update(seguimiento)
            .set({ startEpisodio })
            .where(and(eq(seguimiento.userId, userId), isOfSome(seguimiento, quedan))),
        ]),
    bumpVistosOf(db, userId),
  ];
}

const anterior: FichaColumns = { sitio: fichaAnterior.otroSitio, slug: fichaAnterior.otroSlug };
const delAnime: FichaColumns = { sitio: descarga.animeSitio, slug: descarga.animeSlug };

const guardado = alias(visto, "guardado");
/**
 * Una Ficha deja su Anime, que sigue siendo de las demás: con ellas se quedan su Seguimiento, su Visto, lo que ya
 * se descargó y lo que se pidió. Lo que se había decidido desde ella se olvida. El descarte vale para todas, también
 * para la que se va. En `piden`, las que pueden tener lo que se pidió.
 */
function leave(
  db: Db,
  activos: Activos,
  userId: string,
  quitada: FichaRef,
  siguen: Siguen,
  piden: Siguen = siguen,
): Statements {
  const [first] = siguen;
  const removedAt = new Date();
  const isVistoDelAnime = (table: typeof visto) =>
    and(eq(table.userId, userId), isOfSome(table, [quitada, ...siguen]));
  return [
    // El del Anime es el más antiguo de los que tuviera.
    db
      .insert(seguimiento)
      .select(
        sql`select ${seguimiento.userId}, ${first.sitio}, ${first.slug},
          ${seguimiento.startEpisodio}, ${seguimiento.createdAt}
          from ${seguimiento}
          where ${and(eq(seguimiento.userId, userId), isOfSome(seguimiento, [quitada, ...siguen]))}
          order by ${seguimiento.createdAt}, ${sitioOrder(activos, seguimiento.sitio)} limit 1`,
      )
      .onConflictDoUpdate({
        target: [seguimiento.userId, seguimiento.sitio, seguimiento.slug],
        set: {
          startEpisodio: sql`excluded.start_episodio`,
          createdAt: sql`excluded.created_at`,
        },
      }),
    db
      .delete(seguimiento)
      .where(and(eq(seguimiento.userId, userId), isOfFicha(seguimiento, quitada))),

    // El calificado más tarde, con el Seguimiento más antiguo de los que guardaran.
    db
      .insert(visto)
      .select(
        sql`select ${visto.userId}, ${first.sitio}, ${first.slug},
          ${visto.calificacion}, ${visto.markedAt}, ${visto.ratedAt},
          ${guardado.startEpisodio}, ${guardado.followedAt}
          from ${visto} left join ${visto} as ${guardado}
            on ${isVistoQueGuarda(activos, guardado, isVistoDelAnime)}
          where ${isVistoDelAnime(visto)}
          order by ${desc(visto.ratedAt)}, ${sitioOrder(activos, visto.sitio)} limit 1`,
      )
      .onConflictDoUpdate({
        target: [visto.userId, visto.sitio, visto.slug],
        set: {
          calificacion: sql`excluded.calificacion`,
          markedAt: sql`excluded.marked_at`,
          ratedAt: sql`excluded.rated_at`,
          startEpisodio: sql`excluded.start_episodio`,
          followedAt: sql`excluded.followed_at`,
        },
      }),
    db.delete(visto).where(and(eq(visto.userId, userId), isOfFicha(visto, quitada))),

    db
      .update(descarga)
      .set({ animeSitio: first.sitio, animeSlug: first.slug })
      .where(and(eq(descarga.userId, userId), isOfFicha(delAnime, quitada))),

    // Lo que se pidió y no tiene ninguna de las demás ya no se puede descargar.
    ...piden.map((one) =>
      db
        .insert(solicitud)
        .select(
          sql`select ${solicitud.userId}, ${solicitud.dispositivoId}, ${one.sitio}, ${one.slug},
            ${solicitud.number}, ${solicitud.requestedAt}
            from ${solicitud} join ${episodio}
              on ${and(isOfFicha(episodio, one), eq(episodio.number, solicitud.number))}
            where ${and(eq(solicitud.userId, userId), isOfFicha(solicitud, quitada))}`,
        )
        .onConflictDoUpdate({
          target: [
            ...[solicitud.userId, solicitud.dispositivoId],
            ...[solicitud.sitio, solicitud.slug, solicitud.number],
          ],
          set: { requestedAt: sql`max(${solicitud.requestedAt}, excluded.requested_at)` },
        }),
    ),
    db.delete(solicitud).where(and(eq(solicitud.userId, userId), isOfFicha(solicitud, quitada))),

    ...spreadDescarteStatements(db, userId, [quitada, ...siguen]),

    db.delete(manual).where(and(eq(manual.userId, userId), isOfFicha(manual, quitada))),
    db
      .delete(fichaAnterior)
      .where(and(eq(fichaAnterior.userId, userId), isOfFicha(fichaAnterior, quitada))),
    ...siguen.map((one) =>
      db
        .insert(fichaAnterior)
        .values({
          ...{ userId, ...one, removedAt },
          ...{ otroSitio: quitada.sitio, otroSlug: quitada.slug },
        })
        .onConflictDoUpdate({
          target: [
            ...[fichaAnterior.userId, fichaAnterior.sitio, fichaAnterior.slug],
            ...[fichaAnterior.otroSitio, fichaAnterior.otroSlug],
          ],
          set: { removedAt },
        }),
    ),
  ];
}
