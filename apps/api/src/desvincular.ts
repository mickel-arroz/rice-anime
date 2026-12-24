import { dispositivoPath } from "@rice-anime/shared";
import { and, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { RouteDependencies } from "./auth.ts";
import { dispositivo, session } from "./db/schema.ts";
import { parseDispositivoId, readDispositivoId } from "./dispositivo.ts";
import { releaseLock } from "./revision.ts";
import { requireSession, type SessionEnv } from "./session.ts";
import { type Owner, revokeUnlinked } from "./vinculo.ts";

/** Desvincular un Dispositivo desde otro. */
export function desvincularRoutes({ db, auth }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();

  routes.delete(dispositivoPath(":id"), requireSession({ db, auth }), async (c) => {
    const currentId = readDispositivoId(c);
    const id = parseDispositivoId(c.req.param("id"));
    // Para salir de este está cerrar la sesión.
    if (id === currentId || id === c.var.session.dispositivoId) throw new HTTPException(409);

    const userId = c.var.user.id;
    const owner: Owner = { userId, dispositivoId: id };
    const [[unlinked]] = await db.batch([
      db
        .update(dispositivo)
        // Repetir la petición, por si se perdió la respuesta, no mueve la fecha.
        .set({ unlinkedAt: sql`coalesce(${dispositivo.unlinkedAt}, ${Date.now()})` })
        .where(and(eq(dispositivo.userId, userId), eq(dispositivo.id, id)))
        .returning({ id: dispositivo.id }),
      ...revokeUnlinked(db, owner, and(eq(session.userId, userId), eq(session.dispositivoId, id))),
      releaseLock(db, owner),
    ]);
    if (!unlinked) throw new HTTPException(404);
    return c.body(null, 204);
  });

  return routes;
}
