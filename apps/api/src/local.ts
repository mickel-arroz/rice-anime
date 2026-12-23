import { randomBytes } from "node:crypto";
import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { openLocalDb } from "./local-db.ts";

/**
 * Entrada de desarrollo: corre en Node y no en workerd, porque workerd no puede
 * abrir una base libSQL de archivo.
 */
const port = Number(process.env.PORT ?? 8787);
const baseUrl = `http://localhost:${port}`;
const app = createApp({
  db: await openLocalDb(),
  // Los tokens de sesión no dependen del secreto, así que siguen sirviendo al reiniciar.
  authConfig: { baseUrl, secret: randomBytes(32).toString("base64url") },
  logError: console.error,
});

serve({ fetch: app.fetch, port, hostname: "localhost" }, () => {
  console.log(`API local en ${baseUrl}`);
});
