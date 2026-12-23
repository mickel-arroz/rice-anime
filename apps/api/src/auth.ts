import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { betterAuth } from "better-auth/minimal";
import { bearer } from "better-auth/plugins/bearer";
import type { Db } from "./db/db.ts";
import * as schema from "./db/schema.ts";
import type { LogError } from "./log.ts";

export type Auth = ReturnType<typeof createAuth>;

export interface AuthConfig {
  /** URL pública de la API. */
  baseUrl: string;
  /** Firma lo que Better Auth deja en el navegador. */
  secret: string;
}

export function createAuth(db: Db, { baseUrl, secret }: AuthConfig, logError: LogError) {
  return betterAuth({
    baseURL: baseUrl,
    secret,
    database: drizzleAdapter(db, { provider: "sqlite", schema }),
    plugins: [bearer()],
    logger: { level: "error", log: (_level, ...details) => logError(...details) },
  });
}
