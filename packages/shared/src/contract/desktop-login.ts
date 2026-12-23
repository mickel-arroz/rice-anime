import { z } from "zod";

/** `GET`, en el navegador: empieza el login con Google. Recibe `desktopLoginQuery`. */
export const desktopLoginPath = "/desktop/login";
/** `POST`: canjea el código de un solo uso por una sesión. */
export const desktopTokenPath = "/desktop/token";

/** Protocolo de los enlaces que abren la app. */
export const appProtocol = "rice-anime";
/** Enlace con el que la API devuelve el resultado del login a la app. */
export const loginLink = `${appProtocol}://login`;

/** 32 bytes en base64url: la forma del `state`, el código, el verificador y el desafío PKCE. */
const secret = z.string().regex(/^[\w-]{43}$/);

export const desktopLoginQuery = z.object({
  state: secret,
  /** SHA-256 del verificador PKCE, en base64url. */
  code_challenge: secret,
});
export type DesktopLoginQuery = z.infer<typeof desktopLoginQuery>;

export const loginLinkError = z.enum(["cancelled", "not_configured", "failed"]);
export type LoginLinkError = z.infer<typeof loginLinkError>;

/** Parámetros de `loginLink`: el código de un solo uso, o por qué no lo hay. */
export const loginLinkQuery = z.union([
  z.object({ state: secret, code: secret }),
  z.object({ state: secret, error: loginLinkError }),
]);
export type LoginLinkQuery = z.infer<typeof loginLinkQuery>;

export const desktopTokenRequest = z.object({ code: secret, code_verifier: secret });
export type DesktopTokenRequest = z.infer<typeof desktopTokenRequest>;

export const desktopTokenResponse = z.object({ token: z.string().min(1) });
export type DesktopTokenResponse = z.infer<typeof desktopTokenResponse>;
