import { createClient } from "@libsql/client";
import { createApp } from "./app.ts";
import { googleClientFrom } from "./auth.ts";
import { createDb } from "./db/db.ts";
import type { ProductionEnv } from "./production-env.ts";

let current: { env: ProductionEnv; app: ReturnType<typeof createApp> } | undefined;

/** Se arma una vez por isolate: crear Better Auth en cada petición gasta CPU del plan gratuito. */
function appFor(env: ProductionEnv) {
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
  fetch: (request: Request, env: ProductionEnv) => appFor(env).fetch(request),
};
