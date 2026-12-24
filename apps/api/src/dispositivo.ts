import {
  currentDispositivoPath,
  type Dispositivo,
  dispositivoId,
  dispositivoIdHeader,
  dispositivoRegistration,
} from "@rice-anime/shared";
import { type Context, Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { RouteDependencies } from "./auth.ts";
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
    const body = dispositivoRegistration.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) throw new HTTPException(400);

    const now = new Date();
    const [row] = await db
      .insert(dispositivo)
      .values({ id, userId: c.var.user.id, ...body.data, linkedAt: now, lastSeenAt: now })
      .onConflictDoUpdate({
        target: [dispositivo.userId, dispositivo.id],
        set: { ...body.data, lastSeenAt: now },
      })
      .returning();
    if (!row) throw new Error("La base no devolvió el Dispositivo registrado");

    return c.json<Dispositivo>({
      id: row.id,
      name: row.name,
      os: row.os,
      linkedAt: row.linkedAt.toISOString(),
      lastSeenAt: row.lastSeenAt.toISOString(),
    });
  });

  return routes;
}
