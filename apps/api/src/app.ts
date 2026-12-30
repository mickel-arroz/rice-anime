import {
  type HealthResponse,
  healthPath,
  type Sitio,
  sitiosActivos,
  sitiosConocidos,
  sitiosSinCabecera,
} from "@rice-anime/shared";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { animesNuevosRoutes } from "./animes-nuevos.ts";
import { type Auth, type AuthConfig, createAuth } from "./auth.ts";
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
import { createRequireSession, sessionRoutes } from "./session.ts";
import { ultimosAgregadosRoutes } from "./ultimos-agregados.ts";
import { createVistas } from "./vista.ts";
import { vistosRoutes } from "./vistos.ts";

/** Todo lo que la API necesita de afuera. Cada entrada (Worker, local, tests) arma el suyo. */
export interface AppDependencies {
  db: Db;
  authConfig: AuthConfig;
  logError: LogError;
  /** Los Sitios que se usan, por prioridad. Solo las pruebas dan otros. */
  activos?: readonly Sitio[] | undefined;
}

export function createApp({ db, authConfig, activos = sitiosActivos, ...deps }: AppDependencies) {
  const logError = withoutQueryParams(deps.logError);
  let auth: Auth | undefined;
  const getAuth = () => {
    auth ??= createAuth(db, authConfig, logError);
    return auth;
  };
  const vistaOf = createVistas(activos);
  // La de esta versión de la app y la de las anteriores, que pueden ser la misma.
  const vistas = [vistaOf(sitiosConocidos.map(({ id }) => id)), vistaOf(sitiosSinCabecera)];
  const dependencies = { db, activos, vistas, requireSession: createRequireSession(db, vistaOf) };
  const app = new Hono();

  app.onError((error, c) => {
    if (error instanceof HTTPException) return error.getResponse();
    logError(error);
    return c.text("Internal Server Error", 500);
  });

  app.get(healthPath, (c) => c.json<HealthResponse>({ status: "ok" }));
  app.route("/", sessionRoutes(dependencies));
  app.route("/", desktopLoginRoutes({ db, getAuth, logError, canUseGoogle: !!authConfig.google }));
  app.route("/", dispositivoRoutes(dependencies));
  app.route("/", desvincularRoutes(dependencies));
  app.route("/", catalogoRoutes(dependencies));
  app.route("/", seguimientoRoutes(dependencies));
  app.route("/", vistosRoutes(dependencies));
  app.route("/", emparejamientoRoutes(dependencies));
  app.route("/", fichasDeAnimeRoutes(dependencies));
  app.route("/", descargasRoutes(dependencies));
  app.route("/", revisionRoutes(dependencies));
  app.route("/", ultimosAgregadosRoutes(dependencies));
  app.route("/", animesNuevosRoutes(dependencies));
  app.route("/", descartesRoutes(dependencies));

  return app;
}
