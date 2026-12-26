import { randomBytes, randomUUID } from "node:crypto";
import type { Db } from "./db.ts";
import { session, user } from "./schema.ts";

const week = 7 * 24 * 60 * 60 * 1000;

interface SeedOptions {
  name?: string;
  email?: string;
  photoUrl?: string | null;
  expiresAt?: Date;
}

/** Crea una sesión para el Usuario con ese correo, y al Usuario si no existe. */
export async function seedSession(
  db: Db,
  {
    name = "Usuario de prueba",
    email = "prueba@example.com",
    photoUrl = null,
    expiresAt = new Date(Date.now() + week),
  }: SeedOptions = {},
) {
  const [row] = await db
    .insert(user)
    .values({ id: randomUUID(), name, email, emailVerified: true, image: photoUrl })
    .onConflictDoUpdate({ target: user.email, set: { name, image: photoUrl } })
    .returning();
  if (!row) throw new Error("No se pudo sembrar el Usuario");

  // Sin puntos: Better Auth los reserva para los tokens firmados.
  const token = randomBytes(32).toString("base64url");
  await db.insert(session).values({ id: randomUUID(), token, userId: row.id, expiresAt });
  return { token, userId: row.id };
}
