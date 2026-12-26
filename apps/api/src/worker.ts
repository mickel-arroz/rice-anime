import { env } from "cloudflare:workers";
import { createClient } from "@libsql/client";
import { createApp } from "./app.ts";
import { googleClientFrom } from "./auth.ts";
import { createDb } from "./db/db.ts";

/*
 * Entrada de producción: Cloudflare Workers. Todo se arma al arrancar, y no con la primera petición: el
 * arranque tiene su propio límite, y una petición solo 10 ms de CPU en el plan gratuito.
 */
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
// Hono ordena las rutas la primera vez que busca una.
app.router.match("GET", "/");

export default { fetch: (request: Request) => app.fetch(request) };
