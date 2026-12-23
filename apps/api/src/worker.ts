import { createClient } from "@libsql/client";
import { createApp } from "./app.ts";
import { type GoogleEnv, googleClientFrom } from "./auth.ts";
import { createDb } from "./db/db.ts";

/** Variables y secretos del Worker. */
interface Env extends GoogleEnv {
  /** `libsql://` o `https://`; con `wss://` la conexión no se puede compartir entre peticiones. */
  TURSO_DATABASE_URL: string;
  TURSO_AUTH_TOKEN: string;
  BETTER_AUTH_URL: string;
  BETTER_AUTH_SECRET: string;
}

let current: { env: Env; app: ReturnType<typeof createApp> } | undefined;

/** Se arma una vez por isolate: crear Better Auth en cada petición gasta CPU del plan gratuito. */
function appFor(env: Env) {
  if (current?.env !== env) {
    const client = createClient({ url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN });
    const app = createApp({
      db: createDb(client),
      authConfig: {
        baseUrl: env.BETTER_AUTH_URL,
        secret: env.BETTER_AUTH_SECRET,
        google: googleClientFrom(env),
      },
      logError: console.error,
    });
    current = { env, app };
  }
  return current.app;
}

/** Entrada de producción: Cloudflare Workers. */
export default {
  fetch: (request: Request, env: Env) => appFor(env).fetch(request),
};
