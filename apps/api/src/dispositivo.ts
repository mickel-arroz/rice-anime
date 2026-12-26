import {
  currentDispositivoPath,
  currentDownloadsPath,
  type Dispositivo,
  dispositivoId,
  dispositivoIdHeader,
  dispositivoRegistration,
  downloadsRequest,
} from "@rice-anime/shared";
import { and, eq, sql } from "drizzle-orm";
import { type Context, Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { RouteDependencies } from "./auth.ts";
import { readBody } from "./body.ts";
import { dispositivo } from "./db/schema.ts";
import { requireSession, type SessionEnv } from "./session.ts";

/** El id del Dispositivo que hace la petición. Responde 400 si falta o no es válido. */
export function readDispositivoId(c: Context) {
  const id = dispositivoId.safeParse(c.req.header(dispositivoIdHeader));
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
        set: { ...registration, lastSeenAt: now },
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
