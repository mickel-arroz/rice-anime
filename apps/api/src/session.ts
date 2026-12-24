import {
  currentSessionPath,
  currentUsuarioPath,
  dispositivoIdHeader,
  type Usuario,
} from "@rice-anime/shared";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import type { Auth, RouteDependencies } from "./auth.ts";
import { dispositivo, session } from "./db/schema.ts";
import { isLinked, rejectUnlinked, unlinkedError, wasUnlinked } from "./vinculo.ts";

export interface SessionEnv {
  Variables: Auth["$Infer"]["Session"];
}

/**
 * Exige un token de sesión válido como `Bearer`; deja `user` y `session` en el contexto. También
 * actualiza la última vez visto del Dispositivo que hace la petición, si es de ese Usuario. A uno
 * desvinculado le responde 401 con ese motivo.
 */
export function requireSession({ db, auth }: RouteDependencies) {
  return createMiddleware<SessionEnv>(async (c, next) => {
    // Solo esta cabecera: una cookie del login en el navegador no da acceso a la API.
    const authorization = c.req.header("authorization") ?? "";
    const headers = new Headers({ authorization });
    const current = await auth.api.getSession({ headers });
    if (!current) {
      throw (await wasUnlinked(db, authorization)) ? unlinkedError() : new HTTPException(401);
    }
    c.set("user", current.user);
    c.set("session", current.session);

    const id = c.req.header(dispositivoIdHeader);
    if (id) {
      const [seen] = await db
        .update(dispositivo)
        .set({ lastSeenAt: new Date() })
        .where(isLinked(current.user.id, id))
        .returning({ id: dispositivo.id });
      // O no está registrado, o se desvinculó.
      if (!seen) await rejectUnlinked(db, current.session, id);
    }
    await next();
  });
}

export function sessionRoutes({ db, auth }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();

  routes.get(currentUsuarioPath, requireSession({ db, auth }), (c) => {
    const { id, name, email, image } = c.var.user;
    return c.json<Usuario>({ id, name, email, photoUrl: image || null });
  });

  routes.delete(currentSessionPath, requireSession({ db, auth }), async (c) => {
    // No se usa el `sign-out` de Better Auth: responde éxito aunque la base falle.
    await db.delete(session).where(eq(session.id, c.var.session.id));
    return c.body(null, 204);
  });

  return routes;
}
