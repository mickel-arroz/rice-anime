import {
  type AnimeAtrasado,
  type FichaPorRevisar,
  type FichaRef,
  fichaKey,
  inicioUpload,
  isSameFicha,
  type RevisionFicha,
  type RevisionLock,
  type RevisionStatus,
  revisionAnimesNuevosPath,
  revisionAtrasadosPath,
  revisionEnd,
  revisionEndPath,
  revisionFichaPath,
  revisionInicioPath,
  revisionIntervalMs,
  revisionLockMs,
  revisionLockPath,
  revisionManualLockPath,
  revisionManualMs,
  revisionPath,
  revisionResumeMs,
  ultimosAgregadosPath,
  ultimosAgregadosUpload,
} from "@rice-anime/shared";
import {
  and,
  eq,
  exists,
  getTableColumns,
  gt,
  gte,
  inArray,
  isNull,
  lte,
  not,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { type Context, Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { bySitio, isOfAnime, isPrincipalOf, siguientesA } from "./anime.ts";
import { findPorLeer } from "./animes-nuevos.ts";
import { findAtrasados } from "./atraso.ts";
import { readBody } from "./body.ts";
import {
  expectedFrom,
  fichaParams,
  listedFrom,
  readFichaUpload,
  saveFicha,
  uploadLimit,
} from "./catalogo.ts";
import type { Db } from "./db/db.ts";
import { ficha, revision, seguimiento, ultimoAgregado } from "./db/schema.ts";
import { ownerOf } from "./dispositivo.ts";
import type { RouteDependencies, SessionEnv } from "./session.ts";
import { isDeAlguno, saveInicio } from "./ultimos-agregados.ts";
import type { Owner } from "./vinculo.ts";
import { isUsado, type Vista } from "./vista.ts";

/** Hay una sola Revisión en todo el sistema. */
const onlyId = 1;

type RevisionRow = typeof revision.$inferSelect & {
  /** Ver `isListaAlDia`. */
  isAlDia: boolean;
};
/** `revision` es la que está en curso, y solo está con `requireLock`. */
type RevisionEnv = SessionEnv & {
  Variables: { owner: Owner; revision: { lastCompletedAt: Date | null; takenAt: Date } };
};
type App = Pick<SessionEnv["Variables"], "vista" | "isAnterior">;

const noLock = {
  lockUserId: null,
  lockDispositivoId: null,
  lockTakenAt: null,
  lockExpiresAt: null,
};

/** La Revisión global. La hora es siempre la de la API. */
export function revisionRoutes({ db, activos, requireSession }: RouteDependencies) {
  const routes = new Hono<RevisionEnv>();
  const find = async (app: App, where?: SQL) => {
    const [row] = await db.select(columnsFor(db, app)).from(revision).where(where);
    return row;
  };

  /** Deja en el contexto el Dispositivo que hace la petición. */
  const requireDispositivo = createMiddleware<RevisionEnv>(async (c, next) => {
    c.set("owner", ownerOf(c));
    await next();
  });

  /** Exige tener el candado, y lo renueva: una Revisión larga no lo pierde mientras avance. */
  const requireLock = createMiddleware<RevisionEnv>(async (c, next) => {
    const now = new Date();
    const [renewed] = await db
      .update(revision)
      .set({ lockExpiresAt: new Date(now.getTime() + revisionLockMs) })
      .where(isHeldBy(c.var.owner, now))
      .returning();
    if (!renewed?.lockTakenAt) throw new HTTPException(409);
    c.set("revision", { lastCompletedAt: renewed.lastCompletedAt, takenAt: renewed.lockTakenAt });
    await next();
  });

  // También cubre la ruta sin nada detrás.
  routes.use(`${revisionPath}/*`, requireSession, requireDispositivo);

  routes.get(revisionPath, async (c) => {
    return c.json<RevisionStatus>(statusFor(c.var.owner, await find(c.var)));
  });

  /** Responde a quien pide el candado, si pasó ese tiempo desde la última Revisión completada. */
  const answerLock = (intervalMs: number) => async (c: Context<RevisionEnv>) => {
    const { owner } = c.var;
    const taken = await takeLock(db, c.var, intervalMs);
    return c.json<RevisionLock>({
      status: statusFor(owner, taken ?? (await find(c.var))),
      fichas: taken ? await findFollowed(db, c.var.vista, taken) : null,
    });
  };

  routes.post(revisionLockPath, answerLock(revisionIntervalMs));

  routes.post(revisionManualLockPath, answerLock(revisionManualMs));

  routes.put(revisionFichaPath(fichaParams), requireLock, uploadLimit, async (c) => {
    const { ref, upload } = await readFichaUpload(c);
    await saveFicha(db, ref, upload, { isRevision: true });
    return c.body(null, 204);
  });

  routes.put(revisionInicioPath, requireLock, uploadLimit, async (c) => {
    const inicio = await readBody(c, inicioUpload);
    await saveInicio(db, activos, inicio);
    // Después de guardarla: quien vea la hora nueva ya encuentra la lista nueva.
    const now = new Date();
    const ultimosAt = isDeAlguno(activos, inicio) ? now : deApagado;
    await db.update(revision).set({ ultimosAt }).where(isHeldBy(c.var.owner, now));
    return c.body(null, 204);
  });

  /** La trae quien vio volver a un Sitio de más prioridad después de la Revisión: no hace falta el candado. */
  routes.put(ultimosAgregadosPath, requireSession, uploadLimit, async (c) => {
    const ultimos = await readBody(c, ultimosAgregadosUpload);
    const now = new Date();
    const [guardados, [free]] = await db.batch([
      db.selectDistinct({ sitio: ultimoAgregado.sitio }).from(ultimoAgregado),
      db.select({ id: revision.id }).from(revision).where(isFree(now)),
    ]);
    const porSuSitio = bySitio(activos);
    const isMejor =
      guardados.length > 0 &&
      ultimos.every((nuevo) => guardados.every((guardado) => porSuSitio(nuevo, guardado) < 0));
    if (!free || !isMejor) throw new HTTPException(409);
    // Los Animes nuevos de su inicio los trae la siguiente Revisión.
    await saveInicio(db, activos, { ultimos, nuevos: [] });
    await db.update(revision).set({ ultimosAt: now }).where(isFree(now));
    return c.body(null, 204);
  });

  routes.get(revisionAtrasadosPath, requireLock, async (c) => {
    const atrasados = await findAtrasados(db, c.var.vista);
    if (atrasados.length === 0) return c.json<AnimeAtrasado[]>([]);
    const followed = await findFollowed(db, c.var.vista, c.var.revision);
    return c.json<AnimeAtrasado[]>(
      atrasados.map((anime) => {
        const found = followed.find((one) => isSameFicha(one, anime));
        return { ...anime, respaldos: found?.respaldos ?? [] };
      }),
    );
  });

  routes.get(revisionAnimesNuevosPath, requireLock, async (c) => {
    const porLeer = await findPorLeer(db, c.var.vista, c.var.revision.takenAt);
    return c.json<FichaPorRevisar[]>(porLeer.map(porRevisar(staleSince(c.var.revision))));
  });

  routes.post(revisionEndPath, async (c) => {
    const { result } = await readBody(c, revisionEnd);
    const isCompleted = result === "completed";
    const { owner } = c.var;
    const now = new Date();
    const [ended] = await db
      .update(revision)
      .set({
        ...{ ...noLock, ...(isCompleted && { lastCompletedAt: now }) },
        ultimosAt: withoutDeApagado,
      })
      .where(and(isHeldBy(owner, now), isCompleted ? hasUltimos : undefined))
      .returning(columnsFor(db, c.var));
    if (!ended) {
      const held = await find(c.var, isHeldBy(owner, now));
      throw new HTTPException(held ? 400 : 409);
    }
    return c.json<RevisionStatus>(statusFor(owner, ended));
  });

  return routes;
}

/** ¿El candado es de ese Dispositivo, aunque ya expirara? */
const isLockOf = ({ userId, dispositivoId }: Owner) =>
  and(eq(revision.lockUserId, userId), eq(revision.lockDispositivoId, dispositivoId));

/** ¿Ese Dispositivo tiene el candado, sin expirar? */
const isHeldBy = (owner: Owner, now: Date) => and(isLockOf(owner), gt(revision.lockExpiresAt, now));

/** Nadie tiene el candado, o ya expiró. */
const isFree = (now: Date) => or(isNull(revision.lockExpiresAt), lte(revision.lockExpiresAt, now));

/** Quien tiene el candado ya subió los Últimos agregados: los de otra Revisión son anteriores. */
const hasUltimos = or(
  gte(revision.ultimosAt, revision.lockTakenAt),
  eq(revision.ultimosAt, sql`0`),
);
/**
 * La hora que se guarda si los que subió son de un Sitio apagado, como puede hacer una versión anterior: le vale para
 * terminar. Al soltar el candado, o al tomarlo otro, se olvida: los que se ven no son los de esa Revisión.
 */
const deApagado = new Date(0);
const withoutDeApagado = sql`nullif(${revision.ultimosAt}, 0)`;

/**
 * ¿Los Últimos agregados que se ven son los de la última Revisión? No lo son si el Sitio de la lista se apagó, o si la
 * última la hizo una versión anterior con uno apagado: a las demás apps no se les hace esperar a la siguiente. A esa
 * versión no se le adelanta nada, porque volvería a subir lo mismo sin fin.
 */
const isListaAlDia = (db: Db, { vista, isAnterior }: App) =>
  isAnterior || vista.usados.length === 0
    ? sql`1`
    : sql`(coalesce(${revision.ultimosAt}, 0) > 0 and ${exists(
        db
          .select({ sitio: ultimoAgregado.sitio })
          .from(ultimoAgregado)
          .where(
            inArray(
              ultimoAgregado.sitio,
              vista.activos.map(({ id }) => id),
            ),
          ),
      )})`;

const columnsFor = (db: Db, app: App) => ({
  ...getTableColumns(revision),
  isAlDia: isListaAlDia(db, app).mapWith(Boolean),
});

/**
 * Toma el candado si está libre y pasó ese tiempo desde la última Revisión completada; si la lista que se ve no está al
 * día, basta con el de una que pide el Usuario. Se decide y se escribe en una sola sentencia: de dos Dispositivos que lo
 * pidan a la vez, lo toma uno.
 */
async function takeLock(
  db: Db,
  { owner: { userId, dispositivoId }, ...app }: App & { owner: Owner },
  intervalMs: number,
) {
  const now = new Date();
  const lock = {
    lockUserId: userId,
    lockDispositivoId: dispositivoId,
    lockTakenAt: now,
    lockExpiresAt: new Date(now.getTime() + revisionLockMs),
  };
  const isBefore = (ms: number) => lte(revision.lastCompletedAt, new Date(now.getTime() - ms));
  const isDue = or(
    isNull(revision.lastCompletedAt),
    isBefore(intervalMs),
    and(isBefore(revisionManualMs), not(isListaAlDia(db, app))),
  );
  const [taken] = await db
    .insert(revision)
    .values({ id: onlyId, ...lock })
    .onConflictDoUpdate({
      target: revision.id,
      set: { ...lock, ultimosAt: withoutDeApagado },
      setWhere: sql`${isDue} and ${isFree(now)}`,
    })
    .returning(columnsFor(db, app));
  return taken;
}

/** Suelta el candado si lo tiene ese Dispositivo, para que otro no tenga que esperar a que expire. */
export const releaseLock = (db: Db, owner: Owner) =>
  db.update(revision).set(noLock).where(isLockOf(owner));

/** Cómo va la Revisión, vista por un Dispositivo. Sin fila, todavía no ha habido ninguna. */
function statusFor(owner: Owner, row: RevisionRow | undefined): RevisionStatus {
  const now = new Date();
  const { lastCompletedAt = null, ultimosAt = null, lockExpiresAt = null, isAlDia } = row ?? {};
  const isRunning = lockExpiresAt !== null && lockExpiresAt > now;
  const isOwner =
    row?.lockUserId === owner.userId && row?.lockDispositivoId === owner.dispositivoId;
  const afterLast = (ms: number) =>
    lastCompletedAt && new Date(lastCompletedAt.getTime() + ms).toISOString();
  return {
    now: now.toISOString(),
    lastCompletedAt: lastCompletedAt?.toISOString() ?? null,
    nextAt: afterLast(isAlDia ? revisionIntervalMs : revisionManualMs),
    manualAt: afterLast(revisionManualMs),
    ultimosAt: ultimosAt?.getTime() ? ultimosAt.toISOString() : null,
    running: isRunning ? (isOwner ? "here" : "elsewhere") : null,
  };
}

/** Desde cuándo vale lo que ya leyó otra Revisión. */
const staleSince = ({ lastCompletedAt }: Pick<RevisionRow, "lastCompletedAt">) =>
  // Lo que leyó una completada no cuenta: "Revisar ahora" puede venir poco después.
  Math.max(Date.now() - revisionResumeMs, lastCompletedAt?.getTime() ?? 0);

type FilaPorRevisar = FichaRef &
  Pick<
    typeof ficha.$inferSelect,
    "listedCount" | "listedLast" | "expectedNumber" | "expectedAt" | "revisedAt"
  >;
/** Lo que hace falta saber de una Ficha para leerla en su Sitio. `staleAt`: ver `staleSince`. */
const porRevisar =
  (staleAt: number) =>
  ({ sitio, slug, revisedAt, ...row }: FilaPorRevisar): FichaPorRevisar => ({
    ...{ sitio, slug },
    listed: listedFrom(row),
    expected: expectedFrom(row),
    alreadyRevised: revisedAt !== null && revisedAt.getTime() > staleAt,
  });

/**
 * De cada Anime con algún Seguimiento, la Ficha del primer Sitio que lo tiene, sin decir de quién es. El
 * Anime se muestra y se descarga con esa; las de los Sitios siguientes van con ella y en su orden, por si hacen falta. De
 * un Sitio son varias si no todos los Usuarios la tienen emparejada con la misma.
 */
async function findFollowed(
  db: Db,
  vista: Vista,
  { lastCompletedAt }: Pick<RevisionRow, "lastCompletedAt">,
): Promise<RevisionFicha[]> {
  const principal = alias(ficha, "principal");
  const rows = await db
    .select({
      sitio: ficha.sitio,
      slug: ficha.slug,
      listedCount: ficha.listedCount,
      listedLast: ficha.listedLast,
      expectedNumber: ficha.expectedNumber,
      expectedAt: ficha.expectedAt,
      revisedAt: ficha.revisedAt,
      principal: { sitio: principal.sitio, slug: principal.slug },
    })
    .from(seguimiento)
    .innerJoin(principal, isPrincipalOf(vista, principal, seguimiento.userId, seguimiento))
    .innerJoin(ficha, isOfAnime(ficha, seguimiento.userId, seguimiento))
    // Si el primero está apagado, es que lo están todos los suyos: no hay nada que leer.
    .where(isUsado(vista, principal.sitio))
    .groupBy(principal.sitio, principal.slug, ficha.sitio, ficha.slug)
    // Al azar: si una Revisión se cancela siempre en la misma Ficha, las siguientes empiezan por
    // otras, y entre todas acaban leyendo las demás.
    .orderBy(sql`random()`);
  const toRead = porRevisar(staleSince({ lastCompletedAt }));
  const porSuSitio = bySitio(vista.activos);
  return [...Map.groupBy(rows, (row) => fichaKey(row.principal)).values()].flatMap((deAnime) => {
    const own = deAnime.find((row) => isSameFicha(row, row.principal));
    if (!own) return [];
    const siguientes = siguientesA(vista.usados, own.sitio);
    const respaldos = deAnime.filter(({ sitio }) => siguientes.includes(sitio)).sort(porSuSitio);
    return [{ ...toRead(own), respaldos: respaldos.map(toRead) }];
  });
}
