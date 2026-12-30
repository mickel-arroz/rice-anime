import type { FichaRef, SitioId } from "@rice-anime/shared";
import { and, desc, eq, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { alias } from "drizzle-orm/sqlite-core";
import { type Activos, isVistoQueGuarda, sitioOrder } from "./anime.ts";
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
import { bumpVistosOf } from "./version-de-vistos.ts";

/** Las Fichas que se quedan en un Anime al quitarle una: siempre hay alguna. */
export type Siguen = [FichaRef, ...FichaRef[]];

/** Un Usuario dice cuál es la Ficha de su Anime en un Sitio. */
export interface Correccion {
  userId: string;
  sitio: SitioId;
  siguen: Siguen;
  /** De las que siguen, las que ya había elegido a mano. */
  yaElegidas: FichaRef[];
  /** La que tenía en este Sitio, si la tenía y es otra. */
  quitada: FichaRef | null;
  /** La que tiene desde ahora. `null` si ahí no hay ninguna. */
  elegida: FichaRef | null;
  /** Las del Anime que la tenía hasta ahora, si era otro. */
  pierden: Siguen | null;
}

type Statements = BatchItem<"sqlite">[];

/** Todo lo que hay que escribir. Va en una sola transacción: se corrige entero, o nada. */
export function correccionStatements(
  db: Db,
  activos: Activos,
  { userId, sitio, siguen, yaElegidas, quitada, elegida, pierden }: Correccion,
  startEpisodio?: number,
): Statements {
  if (!elegida) {
    const none = siguen.map((one) => decide(db, userId, one, { sitio, slug: null }, true));
    return [
      ...(quitada ? leave(db, activos, userId, quitada, siguen) : []),
      ...none,
      bumpVistosOf(db, userId),
    ];
  }
  const todas: Siguen = [...siguen, elegida];
  const [first] = siguen;
  return [
    ...(quitada ? leave(db, activos, userId, quitada, siguen, todas) : []),
    ...(pierden ? leave(db, activos, userId, elegida, pierden) : []),
    ...siguen.flatMap((one) => [
      decide(db, userId, one, elegida, true),
      decide(db, userId, elegida, one, yaElegidas.includes(one)),
    ]),
    // Si antes la había quitado, vuelve a ser suya.
    db
      .delete(fichaAnterior)
      .where(
        and(
          eq(fichaAnterior.userId, userId),
          isOfSome(fichaAnterior, siguen),
          isOfFicha(anterior, elegida),
        ),
      ),
    // Lo que se sabe de las que quitó vale también desde esta.
    db
      .insert(fichaAnterior)
      .select(
        sql`select ${fichaAnterior.userId}, ${elegida.sitio}, ${elegida.slug},
          ${fichaAnterior.otroSitio}, ${fichaAnterior.otroSlug}, ${fichaAnterior.removedAt}
          from ${fichaAnterior}
          where ${and(eq(fichaAnterior.userId, userId), isOfFicha(fichaAnterior, first))}`,
      )
      .onConflictDoNothing(),
    ...(startEpisodio === undefined
      ? []
      : [
          db
            .update(seguimiento)
            .set({ startEpisodio })
            .where(and(eq(seguimiento.userId, userId), isOfSome(seguimiento, todas))),
        ]),
    bumpVistosOf(db, userId),
  ];
}

const anterior: FichaColumns = { sitio: fichaAnterior.otroSitio, slug: fichaAnterior.otroSlug };
const delAnime: FichaColumns = { sitio: descarga.animeSitio, slug: descarga.animeSlug };

/** Queda dicho cuál es la otra Ficha de `ref` en un Sitio. */
const decide = (
  db: Db,
  userId: string,
  ref: FichaRef,
  otro: { sitio: SitioId; slug: string | null },
  chosen: boolean,
) =>
  db
    .insert(manual)
    .values({ userId, ...ref, otroSitio: otro.sitio, otroSlug: otro.slug, chosen })
    .onConflictDoUpdate({
      target: [manual.userId, manual.sitio, manual.slug, manual.otroSitio],
      set: { otroSlug: otro.slug, chosen },
    });

const guardado = alias(visto, "guardado");
/**
 * Una Ficha deja su Anime, que sigue siendo de las demás: con ellas se quedan su Seguimiento, su Visto, lo que ya
 * se descargó y lo que se pidió. El descarte vale para todas, también para la que se va. En `piden`, las que
 * pueden tener lo que se pidió.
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
    ...siguen.map((one) => decide(db, userId, one, { sitio: quitada.sitio, slug: null }, true)),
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
