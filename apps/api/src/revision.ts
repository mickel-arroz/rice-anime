import {
  type RevisionAnime,
  type RevisionLock,
  type RevisionStatus,
  revisionAnimePath,
  revisionEnd,
  revisionEndPath,
  revisionLockPath,
  revisionPath,
  revisionUltimosAgregadosPath,
  ultimosAgregadosUpload,
} from "@rice-anime/shared";
import { and, eq, gt, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import type { RouteDependencies } from "./auth.ts";
import { readBody } from "./body.ts";
import { listedFrom, readAnimeUpload, saveAnime, uploadLimit } from "./catalogo.ts";
import type { Db } from "./db/db.ts";
import { anime, revision, seguimiento } from "./db/schema.ts";
import { readDispositivoId } from "./dispositivo.ts";
import { requireSession, type SessionEnv } from "./session.ts";
import { saveUltimosAgregados } from "./ultimos-agregados.ts";

const minute = 60_000;
/** Lo que tiene que pasar desde la última Revisión completada. */
const intervalMs = 4 * 60 * minute;
/** Lo que leyó una Revisión cancelada vale un rato: la que la retome no vuelve a visitarlo. */
const resumeMs = 60 * minute;
/** Lo que dura el candado sin subir nada: si el Dispositivo se apaga, otro puede seguir después. */
const lockMs = 30 * minute;
/** Hay una sola Revisión en todo el sistema. */
const onlyId = 1;

type RevisionRow = typeof revision.$inferSelect;
/** Un Dispositivo: otro Usuario puede tener el suyo con el mismo id. */
interface Owner {
  lockUserId: string;
  lockDispositivoId: string;
}

type RevisionEnv = SessionEnv & { Variables: { owner: Owner } };

const noLock = {
  lockUserId: null,
  lockDispositivoId: null,
  lockTakenAt: null,
  lockExpiresAt: null,
};

/** La Revisión global. La hora es siempre la de la API. */
export function revisionRoutes({ db, auth }: RouteDependencies) {
  const routes = new Hono<RevisionEnv>();

  /** Deja en el contexto el Dispositivo que hace la petición. */
  const requireDispositivo = createMiddleware<RevisionEnv>(async (c, next) => {
    c.set("owner", { lockUserId: c.var.user.id, lockDispositivoId: readDispositivoId(c) });
    await next();
  });

  /** Exige tener el candado, y lo renueva: una Revisión larga no lo pierde mientras avance. */
  const requireLock = createMiddleware<RevisionEnv>(async (c, next) => {
    const now = new Date();
    const [renewed] = await db
      .update(revision)
      .set({ lockExpiresAt: new Date(now.getTime() + lockMs) })
      .where(isHeldBy(c.var.owner, now))
      .returning();
    if (!renewed) throw new HTTPException(409);
    await next();
  });

  // También cubre la ruta sin nada detrás.
  routes.use(`${revisionPath}/*`, requireSession({ db, auth }), requireDispositivo);

  routes.get(revisionPath, async (c) => {
    const [row] = await db.select().from(revision);
    return c.json<RevisionStatus>(statusFor(c.var.owner, row));
  });

  routes.post(revisionLockPath, async (c) => {
    const { owner } = c.var;
    const taken = await takeLock(db, owner);
    const [row] = taken ? [taken] : await db.select().from(revision);
    return c.json<RevisionLock>({
      status: statusFor(owner, row),
      animes: taken ? await findFollowed(db) : null,
    });
  });

  routes.put(revisionAnimePath(":slug"), requireLock, uploadLimit, async (c) => {
    const { slug, upload } = await readAnimeUpload(c);
    await saveAnime(db, slug, upload, { isRevision: true });
    return c.body(null, 204);
  });

  routes.put(revisionUltimosAgregadosPath, requireLock, uploadLimit, async (c) => {
    await saveUltimosAgregados(db, await readBody(c, ultimosAgregadosUpload));
    // Después de guardarla: quien vea la hora nueva ya encuentra la lista nueva.
    const now = new Date();
    await db.update(revision).set({ ultimosAt: now }).where(isHeldBy(c.var.owner, now));
    return c.body(null, 204);
  });

  routes.post(revisionEndPath, async (c) => {
    const { result } = await readBody(c, revisionEnd);
    const isCompleted = result === "completed";
    const { owner } = c.var;
    const now = new Date();
    const [ended] = await db
      .update(revision)
      .set({ ...noLock, ...(isCompleted && { lastCompletedAt: now }) })
      .where(and(isHeldBy(owner, now), isCompleted ? hasUltimos : undefined))
      .returning();
    if (!ended) {
      const [held] = await db.select().from(revision).where(isHeldBy(owner, now));
      throw new HTTPException(held ? 400 : 409);
    }
    return c.json<RevisionStatus>(statusFor(owner, ended));
  });

  return routes;
}

/** ¿Ese Dispositivo tiene el candado, sin expirar? */
const isHeldBy = ({ lockUserId, lockDispositivoId }: Owner, now: Date) =>
  and(
    eq(revision.lockUserId, lockUserId),
    eq(revision.lockDispositivoId, lockDispositivoId),
    gt(revision.lockExpiresAt, now),
  );

/** Quien tiene el candado ya subió los Últimos agregados: los de otra Revisión son anteriores. */
const hasUltimos = gte(revision.ultimosAt, revision.lockTakenAt);

/**
 * Toma el candado si ya toca y está libre. Se decide y se escribe en una sola sentencia: de dos
 * Dispositivos que lo pidan a la vez, lo toma uno.
 */
async function takeLock(db: Db, owner: Owner) {
  const now = new Date();
  const lock = { ...owner, lockTakenAt: now, lockExpiresAt: new Date(now.getTime() + lockMs) };
  const isDue = or(
    isNull(revision.lastCompletedAt),
    lte(revision.lastCompletedAt, new Date(now.getTime() - intervalMs)),
  );
  const isFree = or(isNull(revision.lockExpiresAt), lte(revision.lockExpiresAt, now));
  const [taken] = await db
    .insert(revision)
    .values({ id: onlyId, ...lock })
    .onConflictDoUpdate({
      target: revision.id,
      set: lock,
      setWhere: sql`${isDue} and ${isFree}`,
    })
    .returning();
  return taken;
}

/** Suelta el candado si lo tiene ese Dispositivo, para que otro no tenga que esperar a que expire. */
export const releaseLock = (db: Db, { lockUserId, lockDispositivoId }: Owner) =>
  db
    .update(revision)
    .set(noLock)
    .where(
      and(eq(revision.lockUserId, lockUserId), eq(revision.lockDispositivoId, lockDispositivoId)),
    );

/** Cómo va la Revisión, vista por un Dispositivo. Sin fila, todavía no ha habido ninguna. */
function statusFor(owner: Owner, row: RevisionRow | undefined): RevisionStatus {
  const now = new Date();
  const { lastCompletedAt = null, ultimosAt = null, lockExpiresAt = null } = row ?? {};
  const isRunning = lockExpiresAt !== null && lockExpiresAt > now;
  const isOwner =
    row?.lockUserId === owner.lockUserId && row?.lockDispositivoId === owner.lockDispositivoId;
  return {
    now: now.toISOString(),
    lastCompletedAt: lastCompletedAt?.toISOString() ?? null,
    nextAt: lastCompletedAt && new Date(lastCompletedAt.getTime() + intervalMs).toISOString(),
    ultimosAt: ultimosAt?.toISOString() ?? null,
    running: isRunning ? (isOwner ? "here" : "elsewhere") : null,
  };
}

/** Los Animes con algún Seguimiento, sin decir de quién. */
async function findFollowed(db: Db): Promise<RevisionAnime[]> {
  const rows = await db
    .select({
      slug: anime.slug,
      listedCount: anime.listedCount,
      listedLast: anime.listedLast,
      revisedAt: anime.revisedAt,
    })
    .from(anime)
    .where(inArray(anime.slug, db.select({ slug: seguimiento.animeSlug }).from(seguimiento)))
    // Al azar: si una Revisión se cancela siempre en el mismo Anime, las siguientes empiezan por
    // otros, y entre todas acaban leyendo los demás.
    .orderBy(sql`random()`);
  const staleAt = Date.now() - resumeMs;
  return rows.map(({ slug, revisedAt, ...listed }) => ({
    slug,
    listed: listedFrom(listed),
    alreadyRevised: revisedAt !== null && revisedAt.getTime() > staleAt,
  }));
}
