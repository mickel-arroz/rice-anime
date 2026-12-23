import { readProductionEnv } from "./production-env.ts";

/** Comprueba los valores de producción antes de desplegar; wrangler los sube sin mirarlos. */
try {
  const { BETTER_AUTH_URL: url } = readProductionEnv();
  console.log(`La API se va a presentar como ${url}. Al terminar, compárala con la de wrangler.`);
} catch (error) {
  console.error(`No se desplegó. ${(error as Error).message}`);
  process.exitCode = 1;
}
