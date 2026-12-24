import {
  currentSessionPath,
  currentUsuarioPath,
  type DispositivoUnlinked,
  dispositivoIdHeader,
  type Usuario,
} from "@rice-anime/shared";
import { and, eq, isNull, lt, or, type SQL, sql } from "drizzle-orm";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import type { Auth, RouteDependencies } from "./auth.ts";
import type { Db } from "./db/db.ts";
import { dispositivo, session, unlinkedSession } from "./db/schema.ts";

export interface SessionEnv {
  Variables: Auth["$Infer"]["Session"];
}

/** Ese Dispositivo del Usuario, si sigue vinculado. */
export const isLinked = (userId: string, id: string) =>
  and(eq(dispositivo.userId, userId), eq(dispositivo.id, id), isNull(dispositivo.unlinkedAt));

/** El 401 con el motivo "Dispositivo desvinculado". */
function unlinkedError() {
  const body: DispositivoUnlinked = { reason: "Dispositivo desvinculado" };
  return new HTTPException(401, { res: Response.json(body, { status: 401 }) });
}

/** Revoca las sesiones que cumplan `which` y recuerda que eran de ese Dispositivo desvinculado. */
export const revokeUnlinked = (
  db: Db,
  owner: { userId: string; dispositivoId: string },
  which: SQL | undefined,
) =>
  [
    db
      .insert(unlinkedSession)
      .select(
        db
          .select({
            token: session.token,
            userId: sql<string>`${owner.userId}`.as("user_id"),
            dispositivoId: sql<string>`${owner.dispositivoId}`.as("dispositivo_id"),
          })
          .from(session)
          .where(which),
      )
      .onConflictDoNothing(),
    db.delete(session).where(which),
  ] as const;

/**
 * Responde 401 si ese Dispositivo se desvinculó. Revoca además la sesión si era suya, o si es de antes
 * y nunca se asoció a ninguno. Las demás siguen: la de un login posterior, con la que la computadora
 * puede entrar con un id nuevo, y la que ya es de otro Dispositivo, a la que le llega una petición
 * atrasada con el id anterior.
 */
export async function rejectUnlinked(
  db: Db,
  { id: sessionId, userId }: SessionEnv["Variables"]["session"],
  dispositivoId: string,
) {
  const [found] = await db
    .select({ unlinkedAt: dispositivo.unlinkedAt })
    .from(dispositivo)
    .where(and(eq(dispositivo.userId, userId), eq(dispositivo.id, dispositivoId)));
  if (!found?.unlinkedAt) return;
  // Se mira en la base: la sesión pudo asociarse a otro mientras se atendía esta petición.
  const isItsSession = or(
    eq(session.dispositivoId, dispositivoId),
    and(isNull(session.dispositivoId), lt(session.createdAt, found.unlinkedAt)),
  );
  await db.batch(
    revokeUnlinked(db, { userId, dispositivoId }, and(eq(session.id, sessionId), isItsSession)),
  );
  throw unlinkedError();
}

/** ¿Ese token era de una sesión revocada al desvincular su Dispositivo? */
async function wasUnlinked(db: Db, authorization: string) {
  const token = /^Bearer (.+)$/i.exec(authorization)?.[1];
  if (!token) return false;
  const [found] = await db
    .select({ token: unlinkedSession.token })
    .from(unlinkedSession)
    .where(eq(unlinkedSession.token, token));
  return found !== undefined;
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
