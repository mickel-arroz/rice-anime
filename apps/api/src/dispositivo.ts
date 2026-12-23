import {
  currentDispositivoPath,
  type Dispositivo,
  dispositivoId,
  dispositivoIdHeader,
  dispositivoRegistration,
} from "@rice-anime/shared";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { Auth } from "./auth.ts";
import type { Db } from "./db/db.ts";
import { dispositivo } from "./db/schema.ts";
import { requireSession, type SessionEnv } from "./session.ts";

export function dispositivoRoutes({ db, auth }: { db: Db; auth: Auth }) {
  const routes = new Hono<SessionEnv>();

  routes.put(currentDispositivoPath, requireSession({ db, auth }), async (c) => {
    const id = dispositivoId.safeParse(c.req.header(dispositivoIdHeader));
    const body = dispositivoRegistration.safeParse(await c.req.json().catch(() => undefined));
    if (!id.success || !body.success) throw new HTTPException(400);

    const now = new Date();
    const [row] = await db
      .insert(dispositivo)
      .values({ id: id.data, userId: c.var.user.id, ...body.data, linkedAt: now, lastSeenAt: now })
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
