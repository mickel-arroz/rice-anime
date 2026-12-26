import { randomBytes } from "node:crypto";
import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { googleClientFrom } from "./auth.ts";
import { openLocalDb } from "./local-db.ts";

/**
 * Entrada de desarrollo: corre en Node y no en workerd, porque workerd no puede
 * abrir una base libSQL de archivo.
 */
const wantedPort = Number(process.env.PORT ?? 8787);
const google = googleClientFrom(process.env);
const db = await openLocalDb();
let app: ReturnType<typeof createApp>;

// Con `PORT=0` elige el sistema, y el puerto se sabe al escuchar: antes no llega ninguna petición.
serve(
  { fetch: (request) => app.fetch(request), port: wantedPort, hostname: "localhost" },
  (info) => {
    const baseUrl = `http://localhost:${info.port}`;
    app = createApp({
      db,
      // Los tokens de sesión no dependen del secreto, así que siguen sirviendo al reiniciar.
      authConfig: { baseUrl, secret: randomBytes(32).toString("base64url"), google },
      logError: console.error,
    });
    console.log(`API local en ${baseUrl}`);
    if (!google) {
      console.warn(
        "Faltan GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en apps/api/.env: no se puede iniciar sesión con Google.",
      );
    }
  },
);
