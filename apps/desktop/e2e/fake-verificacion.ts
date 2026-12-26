import type { IncomingMessage, ServerResponse } from "node:http";
import { fixture } from "../src/main/sitios/jkanime/testing.ts";

/**
 * La verificación de un Sitio falso, como la de Cloudflare: se pide a quien no traiga la cookie. El
 * botón añadido al reto hace de Usuario que lo resuelve.
 */
export const isVerified = (request: IncomingMessage) =>
  request.headers.cookie?.includes("cf_clearance=") ?? false;

export function askVerification(response: ServerResponse) {
  const solve = '<a href="/resuelta">Verifique que es un ser humano</a></body>';
  response.writeHead(403, { "cf-mitigated": "challenge" });
  response.end(fixture("verificacion.html").replace("</body>", solve));
}

/** Si esa petición es la del botón, la responde con la cookie. */
export function solveVerification(request: IncomingMessage, response: ServerResponse) {
  if (request.url !== "/resuelta") return false;
  response.setHeader("set-cookie", "cf_clearance=prueba; Path=/; Max-Age=3600; HttpOnly");
  response.writeHead(302, { location: "/" }).end();
  return true;
}
