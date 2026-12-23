import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";

/**
 * Entrada de desarrollo: corre en Node y no en workerd, porque workerd no puede
 * abrir una base libSQL de archivo.
 */
const app = createApp({ logError: console.error });
const port = Number(process.env.PORT ?? 8787);

serve({ fetch: app.fetch, port, hostname: "localhost" }, () => {
  console.log(`API local en http://localhost:${port}`);
});
