/** Lo único que se usa de los módulos que solo existen dentro de un Worker. */
declare module "cloudflare:workers" {
  export const env: import("./production-env.ts").ProductionEnv;
}
