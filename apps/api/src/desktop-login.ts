import { createHash, randomBytes } from "node:crypto";
import {
  type DesktopTokenResponse,
  desktopLoginPath,
  desktopLoginQuery,
  desktopTokenPath,
  desktopTokenRequest,
  type LoginLinkError,
  type LoginLinkQuery,
  loginCodeLifetimeMs,
  loginLink,
} from "@rice-anime/shared";
import { and, eq, gt, lte } from "drizzle-orm";
import { type Context, Hono } from "hono";
import type { Auth } from "./auth.ts";
import type { Db } from "./db/db.ts";
import { desktopLoginCode, session } from "./db/schema.ts";
import type { LogError } from "./log.ts";
import { desktopDonePath, loginPage } from "./login-pages.ts";

const callbackPath = "/desktop/callback";
/** A donde Better Auth manda el navegador cuando el login falla. */
export const desktopErrorPath = "/desktop/error";

const sha256 = (value: string) => createHash("sha256").update(value).digest("base64url");

interface DesktopLoginOptions {
  db: Db;
  /** Better Auth, que solo hace falta aquí: armarlo cuesta CPU, y casi ninguna petición es un login. */
  getAuth: () => Auth;
  logError: LogError;
  canUseGoogle: boolean;
}

/**
 * Login de la app en el navegador del sistema. Better Auth habla con Google; estas rutas llevan el
 * resultado a la app con un código de un solo uso, atado a su verificador PKCE.
 */
export function desktopLoginRoutes(options: DesktopLoginOptions) {
  return new Hono().route("/", browserRoutes(options)).route("/", tokenRoute(options));
}

/** Páginas por las que pasa el navegador. Terminan en la app, también cuando algo falla. */
function browserRoutes({ db, getAuth, logError, canUseGoogle }: DesktopLoginOptions) {
  const routes = new Hono();

  routes.onError((error, c) => {
    logError(error);
    return returnError(c, "failed");
  });

  routes.get(desktopLoginPath, async (c) => {
    const query = desktopLoginQuery.safeParse(c.req.query());
    if (!query.success) return unknownAttempt(c);
    if (!canUseGoogle) return returnError(c, "not_configured");

    const { state } = query.data;
    const { headers, response } = await getAuth().api.signInSocial({
      body: {
        provider: "google",
        callbackURL: `${callbackPath}?${new URLSearchParams(query.data)}`,
        errorCallbackURL: `${desktopErrorPath}?${new URLSearchParams({ state })}`,
      },
      headers: c.req.raw.headers,
      returnHeaders: true,
    });
    if (!response.url) throw new Error("Better Auth no devolvió la URL de Google");
    // Sin su cookie, Better Auth rechaza el regreso de Google.
    forwardCookies(c, headers);
    return c.redirect(response.url);
  });

  // La única ruta de Better Auth expuesta: las demás se saltarían las nuestras.
  routes.get("/api/auth/callback/google", (c) => getAuth().handler(c.req.raw));

  routes.get(callbackPath, async (c) => {
    const query = desktopLoginQuery.safeParse(c.req.query());
    if (!query.success) return unknownAttempt(c);
    const current = await getAuth().api.getSession({ headers: c.req.raw.headers });
    if (!current) return returnError(c, "failed");

    const code = randomBytes(32).toString("base64url");
    const now = Date.now();
    await db.batch([
      db.delete(desktopLoginCode).where(lte(desktopLoginCode.expiresAt, new Date(now))),
      db.insert(desktopLoginCode).values({
        codeHash: sha256(code),
        userId: current.user.id,
        codeChallenge: query.data.code_challenge,
        expiresAt: new Date(now + loginCodeLifetimeMs),
      }),
      // La sesión es para la app: la que Better Auth abrió en el navegador ya no hace falta.
      db.delete(session).where(eq(session.id, current.session.id)),
    ]);
    const { headers } = await getAuth().api.signOut({
      headers: c.req.raw.headers,
      returnHeaders: true,
    });
    forwardCookies(c, headers);
    return returnToApp(c, { state: query.data.state, code });
  });

  routes.get(desktopErrorPath, (c) =>
    returnError(c, c.req.query("error") === "access_denied" ? "cancelled" : "failed"),
  );

  routes.get(desktopDonePath, (c) =>
    loginPage(c, { title: "Aquí ya terminaste", message: canClose }),
  );

  return routes;
}

function tokenRoute({ db, getAuth }: DesktopLoginOptions) {
  return new Hono().post(desktopTokenPath, async (c) => {
    const body = desktopTokenRequest.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_request" }, 400);

    // Borrarlo y leerlo en una sola sentencia impide que dos canjes a la vez lo usen. Un
    // verificador incorrecto también lo gasta.
    const [found] = await db
      .delete(desktopLoginCode)
      .where(
        and(
          eq(desktopLoginCode.codeHash, sha256(body.data.code)),
          gt(desktopLoginCode.expiresAt, new Date()),
        ),
      )
      .returning();
    // La respuesta es la misma en todos los casos, para no revelar en cuál se está.
    if (found?.codeChallenge !== sha256(body.data.code_verifier)) {
      return c.json({ error: "invalid_grant" }, 400);
    }

    const token = await createSessionToken(getAuth(), found.userId);
    c.header("cache-control", "no-store");
    return c.json<DesktopTokenResponse>({ token });
  });
}

/** `internalAdapter` no es API pública de Better Auth: solo se usa aquí. */
async function createSessionToken(auth: Auth, userId: string) {
  const { internalAdapter } = await auth.$context;
  return (await internalAdapter.createSession(userId)).token;
}

function forwardCookies(c: Context, headers: Headers) {
  for (const cookie of headers.getSetCookie()) c.header("set-cookie", cookie, { append: true });
}

/** Abre la app con el resultado, y deja en la pestaña una página que dice que ya se puede cerrar. */
function returnToApp(c: Context, query: LoginLinkQuery) {
  const link = `${loginLink}?${new URLSearchParams(query)}`;
  return loginPage(
    c,
    "code" in query
      ? {
          title: "Listo, vuelve a rice-anime",
          message: `${canClose} Si la app no se abrió sola, usa el botón.`,
          link,
        }
      : {
          title: "No se inició la sesión",
          message: "En rice-anime verás qué pasó y podrás intentarlo de nuevo.",
          link,
        },
  );
}

const canClose = "Ya puedes cerrar esta pestaña.";

function returnError(c: Context, error: LoginLinkError) {
  const state = desktopLoginQuery.shape.state.safeParse(c.req.query("state"));
  return state.success ? returnToApp(c, { state: state.data, error }) : unknownAttempt(c);
}

/** Sin un `state`, la app no podría saber que el enlace es suyo: se explica en el navegador. */
function unknownAttempt(c: Context) {
  return loginPage(
    c,
    {
      title: "No pudimos completar el inicio de sesión",
      message: "Vuelve a rice-anime e inténtalo de nuevo.",
    },
    400,
  );
}
