import {
  currentSessionPath,
  currentUserPath,
  dispositivoIdHeader,
  type Usuario,
} from "@rice-anime/shared";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import type { Auth } from "./auth.ts";
import type { Db } from "./db/db.ts";
import { dispositivo, session } from "./db/schema.ts";

export interface SessionEnv {
  Variables: Auth["$Infer"]["Session"];
}

/**
 * Exige un token de sesión válido como `Bearer`; deja `user` y `session` en el contexto. También
 * actualiza la última vez visto del Dispositivo que hace la petición, si es de ese Usuario.
 */
export function requireSession({ db, auth }: { db: Db; auth: Auth }) {
  return createMiddleware<SessionEnv>(async (c, next) => {
    // Solo esta cabecera: una cookie del login en el navegador no da acceso a la API.
    const headers = new Headers({ authorization: c.req.header("authorization") ?? "" });
    const current = await auth.api.getSession({ headers });
    if (!current) throw new HTTPException(401);
    c.set("user", current.user);
    c.set("session", current.session);

    const id = c.req.header(dispositivoIdHeader);
    if (id) {
      await db
        .update(dispositivo)
        .set({ lastSeenAt: new Date() })
        .where(and(eq(dispositivo.userId, current.user.id), eq(dispositivo.id, id)));
    }
    await next();
  });
}

export function sessionRoutes({ db, auth }: { db: Db; auth: Auth }) {
  const routes = new Hono<SessionEnv>();

  routes.get(currentUserPath, requireSession({ db, auth }), (c) => {
    const { id, name, email, image } = c.var.user;
    return c.json<Usuario>({ id, name, email, photoUrl: image ?? null });
  });

  routes.delete(currentSessionPath, requireSession({ db, auth }), async (c) => {
    // No se usa el `sign-out` de Better Auth: responde éxito aunque la base falle.
    await db.delete(session).where(eq(session.id, c.var.session.id));
    return c.body(null, 204);
  });

  return routes;
}
