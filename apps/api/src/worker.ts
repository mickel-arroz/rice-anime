import { createApp } from "./app.ts";

/** Entrada de producción: Cloudflare Workers. */
const app = createApp({ logError: console.error });

export default { fetch: app.fetch };
