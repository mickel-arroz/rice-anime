import type { DispositivoUnlinked } from "@rice-anime/shared";
import { and, eq, isNull, lt, or, type SQL, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import type { Db } from "./db/db.ts";
import { dispositivo, session, unlinkedSession } from "./db/schema.ts";
import type { SessionEnv } from "./session.ts";

/** Un Dispositivo: otro Usuario puede tener el suyo con el mismo id. */
export interface Owner {
  userId: string;
  dispositivoId: string;
}

/** Ese Dispositivo del Usuario, si sigue vinculado. */
export const isLinked = (userId: string, id: string) =>
  and(eq(dispositivo.userId, userId), eq(dispositivo.id, id), isNull(dispositivo.unlinkedAt));

/** El 401 con el motivo "Dispositivo desvinculado". */
export function unlinkedError() {
  const body: DispositivoUnlinked = { reason: "Dispositivo desvinculado" };
  return new HTTPException(401, { res: Response.json(body, { status: 401 }) });
}

/** Revoca las sesiones que cumplan `which` y recuerda que eran de ese Dispositivo desvinculado. */
export const revokeUnlinked = (db: Db, owner: Owner, which: SQL | undefined) =>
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
export async function wasUnlinked(db: Db, authorization: string) {
  const token = /^Bearer (.+)$/i.exec(authorization)?.[1];
  if (!token) return false;
  const [found] = await db
    .select({ token: unlinkedSession.token })
    .from(unlinkedSession)
    .where(eq(unlinkedSession.token, token));
  return found !== undefined;
}
