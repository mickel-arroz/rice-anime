import { seedSession } from "./db/seed.ts";
import { openLocalDb } from "./local-db.ts";

/** Deja en la base local un Usuario de prueba con una sesión nueva, para entrar sin Google. */
const { token } = await seedSession(await openLocalDb());

console.log(`Para abrir la app con esa sesión, define esta variable y corre pnpm dev:desktop:
RICE_ANIME_SESSION_TOKEN=${token}`);
