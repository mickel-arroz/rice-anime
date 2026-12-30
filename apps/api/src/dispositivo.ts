import {
  currentDispositivoPath,
  currentDownloadsPath,
  type Dispositivo,
  type DispositivoRegistrado,
  type DispositivoVinculado,
  dispositivoActiveMs,
  dispositivoId,
  dispositivoIdHeader,
  dispositivoPath,
  dispositivoRegistration,
  dispositivoRename,
  dispositivosPath,
  downloadsRequest,
} from "@rice-anime/shared";
import { and, desc, eq, exists, isNull, sql } from "drizzle-orm";
import { type Context, Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { readBody } from "./body.ts";
import { dispositivo, session } from "./db/schema.ts";
import type { RouteDependencies, SessionEnv } from "./session.ts";
import { isLinked, type Owner, rejectUnlinked } from "./vinculo.ts";

/** El id del Dispositivo que hace la petición. Responde 400 si falta o no es válido. */
export const readDispositivoId = (c: Context) =>
  parseDispositivoId(c.req.header(dispositivoIdHeader));

/** El Dispositivo que hace la petición, con el Usuario de la sesión. */
export const ownerOf = <Env extends SessionEnv>(c: Context<Env>): Owner => ({
  userId: c.var.user.id,
  dispositivoId: readDispositivoId(c),
});

export function parseDispositivoId(value: string | undefined) {
  const id = dispositivoId.safeParse(value);
  if (!id.success) throw new HTTPException(400);
  return id.data;
}

export function dispositivoRoutes({ db, activos, requireSession }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();

  routes.put(currentDispositivoPath, requireSession, async (c) => {
    const id = readDispositivoId(c);
    const registration = await readBody(c, dispositivoRegistration);

    const now = new Date();
    const userId = c.var.user.id;
    // A la vez: si se desvincula entre medias, no puede quedar una sesión suya sin revocar.
    const [[row]] = await db.batch([
      db
        .insert(dispositivo)
        .values({ id, userId, ...registration, linkedAt: now, lastSeenAt: now })
        .onConflictDoUpdate({
          target: [dispositivo.userId, dispositivo.id],
          // El nombre no: el Usuario pudo cambiarlo.
          set: { os: registration.os, lastSeenAt: now },
          // Registrarse no vuelve a vincular uno desvinculado.
          setWhere: isNull(dispositivo.unlinkedAt),
        })
        .returning(),
      db
        .update(session)
        .set({ dispositivoId: id })
        .where(
          and(
            eq(session.id, c.var.session.id),
            sql`${session.dispositivoId} is not ${id}`,
            exists(db.select({ id: dispositivo.id }).from(dispositivo).where(isLinked(userId, id))),
          ),
        ),
    ]);
    if (!row) await rejectUnlinked(db, c.var.session, id);
    if (!row) throw new Error("La base no devolvió el Dispositivo registrado");

    const sitiosActivos = activos
      .filter((sitio) => c.var.conocidos.includes(sitio.id))
      .map(({ id, isLibre }) => ({ id, isLibre }));
    return c.json<DispositivoRegistrado>({ ...toContract(row), sitiosActivos });
  });

  routes.put(currentDownloadsPath, requireSession, async (c) => {
    const id = readDispositivoId(c);
    const { enabled } = await readBody(c, downloadsRequest);

    // Repetir la petición no mueve la fecha: se perderían los Episodios detectados entre medias.
    const since = sql`coalesce(${dispositivo.downloadsSince}, ${Date.now()})`;
    const [row] = await db
      .update(dispositivo)
      .set({ downloadsSince: enabled ? since : null })
      .where(isLinked(c.var.user.id, id))
      .returning();
    if (!row) throw new HTTPException(404);

    return c.json(toContract(row));
  });

  routes.get(dispositivosPath, requireSession, async (c) => {
    const currentId = readDispositivoId(c);
    const rows = await db
      .select()
      .from(dispositivo)
      .where(and(eq(dispositivo.userId, c.var.user.id), isNull(dispositivo.unlinkedAt)))
      .orderBy(
        desc(eq(dispositivo.id, currentId)),
        desc(dispositivo.lastSeenAt),
        dispositivo.linkedAt,
      );
    return c.json(rows.map((row) => toVinculado(row, currentId)));
  });

  routes.patch(dispositivoPath(":id"), requireSession, async (c) => {
    const currentId = readDispositivoId(c);
    const id = parseDispositivoId(c.req.param("id"));
    const { name } = await readBody(c, dispositivoRename);

    const [row] = await db
      .update(dispositivo)
      .set({ name })
      .where(isLinked(c.var.user.id, id))
      .returning();
    if (!row) throw new HTTPException(404);

    return c.json(toVinculado(row, currentId));
  });

  return routes;
}

const toContract = (row: typeof dispositivo.$inferSelect): Dispositivo => ({
  id: row.id,
  name: row.name,
  os: row.os,
  linkedAt: row.linkedAt.toISOString(),
  lastSeenAt: row.lastSeenAt.toISOString(),
  downloadsSince: row.downloadsSince?.toISOString() ?? null,
});

const toVinculado = (
  row: typeof dispositivo.$inferSelect,
  currentId: string,
): DispositivoVinculado => ({
  ...toContract(row),
  active: Date.now() - row.lastSeenAt.getTime() < dispositivoActiveMs,
  current: row.id === currentId,
});
