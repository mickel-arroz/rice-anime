import { dayMs, secondMs } from "@rice-anime/shared";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { betterAuth } from "better-auth/minimal";
import { bearer } from "better-auth/plugins/bearer";
import type { Db } from "./db/db.ts";
import * as schema from "./db/schema.ts";
import { desktopErrorPath } from "./desktop-login.ts";
import type { LogError } from "./log.ts";

export type Auth = ReturnType<typeof createAuth>;

export interface AuthConfig {
  /** URL pública de la API. */
  baseUrl: string;
  /** Firma lo que Better Auth deja en el navegador. */
  secret: string;
  /** Cliente OAuth de Google. Sin él la API funciona, pero nadie puede iniciar sesión. */
  google?: GoogleClient | undefined;
}

/** Lo que vale una sesión desde la última vez que se renovó. */
export const sessionLifetimeMs = 7 * dayMs;
/** Lo que tiene que pasar para renovarla. */
export const sessionRenewMs = dayMs;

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

function googleProvider(client: GoogleClient) {
  return {
    ...client,
    // Los permisos por defecto son los únicos que hacen falta: nombre, correo y foto.
    includeGrantedScopes: false,
    // Cada login trae el nombre y la foto de ahora; sin esto quedan los del primero.
    overrideUserInfoOnSignIn: true,
    // Better Auth no guarda un `undefined`: con el texto vacío, quien quitó su foto deja de tenerla.
    mapProfileToUser: ({ picture }: { picture?: string }) => ({ image: picture ?? "" }),
  };
}

export function createAuth(db: Db, { baseUrl, secret, google }: AuthConfig, logError: LogError) {
  return betterAuth({
    baseURL: baseUrl,
    secret,
    database: drizzleAdapter(db, { provider: "sqlite", schema }),
    plugins: [bearer()],
    socialProviders: google ? { google: googleProvider(google) } : {},
    account: { encryptOAuthTokens: true },
    session: {
      expiresIn: sessionLifetimeMs / secondMs,
      updateAge: sessionRenewMs / secondMs,
      additionalFields: { dispositivoId: { type: "string", required: false, input: false } },
    },
    // A donde va el navegador si no se sabe de qué intento de login viene.
    onAPIError: { errorURL: `${baseUrl}${desktopErrorPath}` },
    logger: { level: "error", log: (_level, ...details) => logError(...details) },
  });
}
