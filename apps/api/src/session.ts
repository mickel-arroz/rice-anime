import {
  currentSessionPath,
  currentUsuarioPath,
  dispositivoIdHeader,
  minuteMs,
  type Sitio,
  type SitioId,
  sitiosConocidosHeader,
  sitiosSinCabecera,
  type Usuario,
} from "@rice-anime/shared";
import { eq, sql } from "drizzle-orm";
import { Hono, type MiddlewareHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import { sessionLifetimeMs, sessionRenewMs } from "./auth.ts";
import type { Db } from "./db/db.ts";
import { dispositivo, session, user } from "./db/schema.ts";
import { readSitiosConocidos } from "./sitios-conocidos.ts";
import { isLinked, rejectUnlinked, unlinkedError, wasUnlinked } from "./vinculo.ts";
import type { Vista } from "./vista.ts";

type CurrentSession = typeof session.$inferSelect;

export interface SessionEnv {
  Variables: {
    user: typeof user.$inferSelect;
    session: CurrentSession;
    /** Los Sitios, como los ve la app. Ninguna respuesta le habla de uno que no conoce: la rechazaría entera. */
    vista: Vista;
    /**
     * Es de una versión que no dice qué Sitios conoce, ni sabe que se pueden apagar: sigue leyendo los de
     * `sitiosSinCabecera`.
     */
    isAnterior: boolean;
  };
}

/** Lo que necesitan las rutas que miran la sesión. */
export interface RouteDependencies {
  db: Db;
  /** Los Sitios que se usan, por prioridad. No cambian mientras corre la API. */
  activos: readonly Sitio[];
  /** Las de las apps que hay ahora. Para ellas, las consultas se preparan al arrancar. */
  vistas: readonly Vista[];
  requireSession: MiddlewareHandler<SessionEnv>;
}

/** Cada cuánto se guarda la última vez visto: una Sincronización son varias peticiones seguidas. */
const lastSeenGapMs = minuteMs;

/**
 * Exige un token de sesión válido como `Bearer`; deja en el contexto lo que hay en `SessionEnv`. También
 * actualiza la última vez visto del Dispositivo que hace la petición, si es de ese Usuario. A uno
 * desvinculado le responde 401 con ese motivo.
 *
 * No usa Better Auth: corre en cada petición, y su `getSession` gastaba más CPU que casi todas las rutas.
 */
export function createRequireSession(
  db: Db,
  vistaOf: (conocidos: readonly SitioId[]) => Vista,
): MiddlewareHandler<SessionEnv> {
  const find = db
    .select({ session, user, lastSeenAt: dispositivo.lastSeenAt })
    .from(session)
    .innerJoin(user, eq(user.id, session.userId))
    .leftJoin(dispositivo, isLinked(session.userId, sql.placeholder("dispositivoId")))
    .where(eq(session.token, sql.placeholder("token")))
    .prepare();

  return async (c, next) => {
    // Solo esta cabecera: una cookie del login en el navegador no da acceso a la API.
    const token = /^Bearer (.+)$/i.exec(c.req.header("authorization") ?? "")?.[1];
    if (!token) throw new HTTPException(401);
    const id = c.req.header(dispositivoIdHeader);
    const now = new Date();

    const [current] = await find.all({ token, dispositivoId: id ?? "" });
    if (!current) throw (await wasUnlinked(db, token)) ? unlinkedError() : new HTTPException(401);
    if (current.session.expiresAt <= now) {
      await db.delete(session).where(eq(session.id, current.session.id));
      throw new HTTPException(401);
    }
    if (id) {
      const { lastSeenAt } = current;
      // O no está registrado, o se desvinculó.
      if (!lastSeenAt) await rejectUnlinked(db, current.session, id);
      else if (now.getTime() - lastSeenAt.getTime() >= lastSeenGapMs) {
        await db.update(dispositivo).set({ lastSeenAt: now }).where(isLinked(current.user.id, id));
      }
    }
    await renew(db, current.session, now);

    c.set("user", current.user);
    c.set("session", current.session);
    const conocidos = readSitiosConocidos(c.req.header(sitiosConocidosHeader));
    c.set("vista", vistaOf(conocidos ?? sitiosSinCabecera));
    c.set("isAnterior", conocidos === null);
    await next();
  };
}

/** Una sesión que se usa no caduca. Se alarga como mucho una vez al día, para no escribir siempre. */
async function renew(db: Db, { id, expiresAt }: CurrentSession, now: Date) {
  const renewedAt = expiresAt.getTime() - sessionLifetimeMs;
  if (now.getTime() - renewedAt < sessionRenewMs) return;
  await db
    .update(session)
    .set({ expiresAt: new Date(now.getTime() + sessionLifetimeMs), updatedAt: now })
    // Si mientras se cerró, no vuelve.
    .where(eq(session.id, id));
}

export function sessionRoutes({ db, requireSession }: RouteDependencies) {
  const routes = new Hono<SessionEnv>();

  routes.get(currentUsuarioPath, requireSession, (c) => {
    const { id, name, email, image } = c.var.user;
    return c.json<Usuario>({ id, name, email, photoUrl: image || null });
  });

  routes.delete(currentSessionPath, requireSession, async (c) => {
    // No se usa el `sign-out` de Better Auth: responde éxito aunque la base falle.
    await db.delete(session).where(eq(session.id, c.var.session.id));
    return c.body(null, 204);
  });

  return routes;
}
