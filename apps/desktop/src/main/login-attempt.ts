import { createHash, randomBytes } from "node:crypto";
import {
  type DesktopLoginQuery,
  desktopLoginPath,
  type LoginLinkQuery,
  loginLink,
  loginLinkQuery,
} from "@rice-anime/shared";

const randomSecret = () => randomBytes(32).toString("base64url");

/** Un login en curso. */
export interface LoginAttempt {
  state: string;
  /** Verificador PKCE. No sale del proceso principal hasta el canje. */
  verifier: string;
  /** Ruta de la API que se abre en el navegador. */
  path: string;
}

export function createLoginAttempt(): LoginAttempt {
  const state = randomSecret();
  const verifier = randomSecret();
  const query: DesktopLoginQuery = {
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  };
  return { state, verifier, path: `${desktopLoginPath}?${new URLSearchParams(query)}` };
}

/** Lee el enlace con el que la API vuelve a la app; cualquier otro texto da `null`. */
export function parseLoginLink(link: string): LoginLinkQuery | null {
  // Cualquier programa o sitio web puede abrir un enlace `rice-anime://`.
  const url = URL.parse(link);
  if (!url || `${url.protocol}//${url.host}` !== loginLink) return null;
  return loginLinkQuery.safeParse(Object.fromEntries(url.searchParams)).data ?? null;
}
