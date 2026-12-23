import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { betterAuth } from "better-auth/minimal";
import { bearer } from "better-auth/plugins/bearer";
import type { Db } from "./db/db.ts";
import * as schema from "./db/schema.ts";
import type { LogError } from "./log.ts";

/** Página de la API a la que Better Auth manda el navegador cuando el login falla. */
export const desktopErrorPath = "/desktop/error";

export type Auth = ReturnType<typeof createAuth>;

export interface AuthConfig {
  /** URL pública de la API. */
  baseUrl: string;
  /** Firma lo que Better Auth deja en el navegador. */
  secret: string;
  /** Cliente OAuth de Google. Sin él la API funciona, pero nadie puede iniciar sesión. */
  google?: GoogleClient | undefined;
}

export interface GoogleClient {
  clientId: string;
  clientSecret: string;
}

/** Variables con el cliente de Google, iguales en el Worker y en desarrollo. */
export interface GoogleEnv {
  GOOGLE_CLIENT_ID?: string | undefined;
  GOOGLE_CLIENT_SECRET?: string | undefined;
}

export function googleClientFrom(env: GoogleEnv): GoogleClient | undefined {
  const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret } = env;
  return clientId && clientSecret ? { clientId, clientSecret } : undefined;
}

export function createAuth(db: Db, { baseUrl, secret, google }: AuthConfig, logError: LogError) {
  return betterAuth({
    baseURL: baseUrl,
    secret,
    database: drizzleAdapter(db, { provider: "sqlite", schema }),
    plugins: [bearer()],
    // Los permisos por defecto son los únicos que hacen falta: nombre, correo y foto.
    socialProviders: google ? { google: { ...google, includeGrantedScopes: false } } : {},
    account: { encryptOAuthTokens: true },
    // A donde va el navegador si no se sabe de qué intento de login viene.
    onAPIError: { errorURL: `${baseUrl}${desktopErrorPath}` },
    logger: { level: "error", log: (_level, ...details) => logError(...details) },
  });
}
