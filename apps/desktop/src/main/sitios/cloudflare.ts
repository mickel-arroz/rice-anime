import type { Page } from "./adapter.ts";

/**
 * ¿Es el reto de Cloudflare? No basta con ver scripts de Cloudflare, que también cargan las páginas
 * normales: estas dos marcas solo están en la página del reto, que nunca llega con un 200.
 */
export function isCloudflareChallenge({ status, html, isVerification = false }: Page) {
  if (isVerification) return true;
  return (
    status >= 400 &&
    /window\._cf_chl_opt\s*=|\/cdn-cgi\/challenge-platform\/[^"'\s]*\/orchestrate\//.test(html)
  );
}
