/**
 * Dobles del login con Google para los tests de la API y los de la app de escritorio. Sin
 * dependencias del resto de la API, porque también se cargan en procesos aparte.
 */

const googleTokenUrl = "https://oauth2.googleapis.com/token";

/** Los datos que Google da de Ana, salvo lo que cambie cada test. */
export interface GoogleProfile {
  name?: string;
  picture?: string;
}

/** `fetch` falso: responde solo por la ruta de tokens de Google, la única a la que llama la API. */
export function createFakeGoogle(clientId: string, profile: GoogleProfile = {}) {
  return async (input: string | URL | Request) => {
    const { url } = new Request(input);
    if (url !== googleTokenUrl) throw new Error(`Petición a ${url}`);
    const now = Math.floor(Date.now() / 1000);
    const claims = {
      iss: "https://accounts.google.com",
      aud: clientId,
      sub: "google-ana",
      email: "ana@example.com",
      email_verified: true,
      name: "Ana Pérez",
      ...profile,
      iat: now,
      exp: now + 3600,
    };
    return Response.json({
      access_token: "token-de-google",
      id_token: `${encode({ alg: "RS256", kid: "k1" })}.${encode(claims)}.firma`,
      token_type: "Bearer",
      expires_in: 3600,
      scope: "openid email profile",
    });
  };
}

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** El enlace que abre la app desde una página del login, o nada si no lo lleva. */
export const linkIn = (html: string) =>
  (/<a id="app" href="([^"]+)"/.exec(html)?.[1] ?? "").replaceAll("&amp;", "&");

/** Navegador del sistema: conserva las cookies entre las páginas de la API, y no sigue redirecciones. */
export function createBrowser(
  request: (path: string, init: RequestInit) => Response | Promise<Response>,
) {
  const cookies = new Map<string, string>();
  return {
    cookies,
    async open(url: string) {
      const { pathname, search } = new URL(url, "http://api.test");
      const response = await request(pathname + search, {
        redirect: "manual",
        headers: { cookie: [...cookies].map((pair) => pair.join("=")).join("; ") },
      });
      for (const header of response.headers.getSetCookie()) {
        const [, name = "", value = ""] = /^([^=]+)=([^;]*)/.exec(header) ?? [];
        if (/max-age=0/i.test(header)) cookies.delete(name);
        else cookies.set(name, value);
      }
      return response;
    },
  };
}
