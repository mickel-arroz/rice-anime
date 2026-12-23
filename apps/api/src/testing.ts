import { randomBytes, randomUUID } from "node:crypto";
import { join } from "node:path";
import { inject } from "vitest";
import { createApp } from "./app.ts";
import type { GoogleClient } from "./auth.ts";
import { openFileDb } from "./db/file-db.ts";
import { seedSession } from "./db/seed.ts";

/** Una API con una base nueva y migrada, solo para el test que la pide. */
export async function createTestApi({ google }: { google?: GoogleClient } = {}) {
  // De archivo y no `:memory:`, que rechaza consultas simultáneas a una transacción.
  const db = await openFileDb(join(inject("dbDir"), `${randomUUID()}.db`));
  const errors: unknown[] = [];
  const app = createApp({
    db,
    authConfig: {
      baseUrl: "http://api.test",
      secret: randomBytes(32).toString("base64url"),
      google,
    },
    logError: (...details) => errors.push(...details),
  });

  return {
    app,
    db,
    /** Lo que la API registró como error inesperado. */
    errors,
    /** Siembra una sesión, y su Usuario si no existe, como si hubiera entrado con Google. */
    seedSession: (options?: Parameters<typeof seedSession>[1]) => seedSession(db, options),
    /** Hace la petición con el token como `Bearer`. */
    requestAs(token: string, path: string, init?: RequestInit) {
      const headers = new Headers(init?.headers);
      headers.set("authorization", `Bearer ${token}`);
      return app.request(path, { ...init, headers });
    },
  };
}
