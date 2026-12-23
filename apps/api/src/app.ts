import { type HealthResponse, healthPath } from "@rice-anime/shared";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";

/** Todo lo que la API necesita de afuera. Cada entrada (Worker, local, tests) arma el suyo. */
export interface AppDependencies {
  logError: (error: unknown) => void;
}

export function createApp({ logError }: AppDependencies) {
  const app = new Hono();

  app.onError((error, c) => {
    if (error instanceof HTTPException) return error.getResponse();
    logError(error);
    return c.text("Internal Server Error", 500);
  });

  app.get(healthPath, (c) => c.json<HealthResponse>({ status: "ok" }));

  return app;
}
