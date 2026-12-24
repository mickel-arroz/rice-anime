import {
  currentDispositivoPath,
  currentDownloadsPath,
  type Dispositivo,
  type DispositivoVinculado,
  dispositivoId,
  dispositivoIdHeader,
  dispositivoPath,
  dispositivoRegistration,
  dispositivoRename,
  dispositivosPath,
  downloadsRequest,
} from "@rice-anime/shared";
import { and, desc, eq, sql } from "drizzle-orm";
import { type Context, Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { RouteDependencies } from "./auth.ts";
import { readBody } from "./body.ts";
import { dispositivo } from "./db/schema.ts";
import { requireSession, type SessionEnv } from "./session.ts";

const activeMs = 24 * 60 * 60_000;

/** El id del Dispositivo que hace la petición. Responde 400 si falta o no es válido. */
export const readDispositivoId = (c: Context) => parseId(c.req.header(dispositivoIdHeader));

function parseId(value: string | undefined) {
  const id = dispositivoId.safeParse(value);
  if (!id.success) throw new HTTPException(400);
  return id.data;
}

export function dispositivoRoutes({ db, auth }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();

  routes.put(currentDispositivoPath, requireSession({ db, auth }), async (c) => {
    const id = readDispositivoId(c);
    const registration = await readBody(c, dispositivoRegistration);

    const now = new Date();
    const [row] = await db
      .insert(dispositivo)
      .values({ id, userId: c.var.user.id, ...registration, linkedAt: now, lastSeenAt: now })
      .onConflictDoUpdate({
        target: [dispositivo.userId, dispositivo.id],
        // El nombre no: el Usuario pudo cambiarlo.
        set: { os: registration.os, lastSeenAt: now },
      })
      .returning();
    if (!row) throw new Error("La base no devolvió el Dispositivo registrado");

    return c.json(toContract(row));
  });

  routes.put(currentDownloadsPath, requireSession({ db, auth }), async (c) => {
    const id = readDispositivoId(c);
    const { enabled } = await readBody(c, downloadsRequest);

    // Repetir la petición no mueve la fecha: se perderían los Episodios detectados entre medias.
    const since = sql`coalesce(${dispositivo.downloadsSince}, ${Date.now()})`;
    const [row] = await db
      .update(dispositivo)
      .set({ downloadsSince: enabled ? since : null })
      .where(and(eq(dispositivo.userId, c.var.user.id), eq(dispositivo.id, id)))
      .returning();
    if (!row) throw new HTTPException(404);

    return c.json(toContract(row));
  });

  routes.get(dispositivosPath, requireSession({ db, auth }), async (c) => {
    const currentId = readDispositivoId(c);
    const rows = await db
      .select()
      .from(dispositivo)
      .where(eq(dispositivo.userId, c.var.user.id))
      .orderBy(
        desc(eq(dispositivo.id, currentId)),
        desc(dispositivo.lastSeenAt),
        dispositivo.linkedAt,
      );
    return c.json(rows.map((row) => toVinculado(row, currentId)));
  });

  routes.patch(dispositivoPath(":id"), requireSession({ db, auth }), async (c) => {
    const currentId = readDispositivoId(c);
    const id = parseId(c.req.param("id"));
    const { name } = await readBody(c, dispositivoRename);

    const [row] = await db
      .update(dispositivo)
      .set({ name })
      .where(and(eq(dispositivo.userId, c.var.user.id), eq(dispositivo.id, id)))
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
  active: Date.now() - row.lastSeenAt.getTime() < activeMs,
  current: row.id === currentId,
});
