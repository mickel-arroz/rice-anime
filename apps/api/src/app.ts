import { type HealthResponse, healthPath } from "@rice-anime/shared";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { animesNuevosRoutes } from "./animes-nuevos.ts";
import { type AuthConfig, createAuth } from "./auth.ts";
import { catalogoRoutes } from "./catalogo.ts";
import type { Db } from "./db/db.ts";
import { descargasRoutes } from "./descargas.ts";
import { descartesRoutes } from "./descartes.ts";
import { desktopLoginRoutes } from "./desktop-login.ts";
import { desvincularRoutes } from "./desvincular.ts";
import { dispositivoRoutes } from "./dispositivo.ts";
import { emparejamientoRoutes } from "./emparejamiento.ts";
import { fichasDeAnimeRoutes } from "./fichas-de-anime.ts";
import { type LogError, withoutQueryParams } from "./log.ts";
import { revisionRoutes } from "./revision.ts";
import { seguimientoRoutes } from "./seguimiento.ts";
import { sessionRoutes } from "./session.ts";
import { ultimosAgregadosRoutes } from "./ultimos-agregados.ts";

/** Todo lo que la API necesita de afuera. Cada entrada (Worker, local, tests) arma el suyo. */
export interface AppDependencies {
  db: Db;
  authConfig: AuthConfig;
  logError: LogError;
}

export function createApp({ db, authConfig, ...deps }: AppDependencies) {
  const logError = withoutQueryParams(deps.logError);
  const auth = createAuth(db, authConfig, logError);
  const app = new Hono();

  app.onError((error, c) => {
    if (error instanceof HTTPException) return error.getResponse();
    logError(error);
    return c.text("Internal Server Error", 500);
  });

  app.get(healthPath, (c) => c.json<HealthResponse>({ status: "ok" }));
  app.route("/", sessionRoutes({ db, auth }));
  app.route("/", desktopLoginRoutes({ db, auth, logError, canUseGoogle: !!authConfig.google }));
  app.route("/", dispositivoRoutes({ db, auth }));
  app.route("/", desvincularRoutes({ db, auth }));
  app.route("/", catalogoRoutes({ db, auth }));
  app.route("/", seguimientoRoutes({ db, auth }));
  app.route("/", emparejamientoRoutes({ db, auth }));
  app.route("/", fichasDeAnimeRoutes({ db, auth }));
  app.route("/", descargasRoutes({ db, auth }));
  app.route("/", revisionRoutes({ db, auth }));
  app.route("/", ultimosAgregadosRoutes({ db, auth }));
  app.route("/", animesNuevosRoutes({ db, auth }));
  app.route("/", descartesRoutes({ db, auth }));

  return app;
}
