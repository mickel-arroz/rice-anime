import { randomBytes } from "node:crypto";
import { flor, florViewBox } from "@rice-anime/shared";
import type { Context } from "hono";
import { html, raw } from "hono/html";
import { geistMono } from "./geist-mono.ts";

/** Donde queda la pestaña al terminar: recargarla o restaurarla no vuelve a abrir la app. */
export const desktopDonePath = "/desktop/listo";

interface LoginPage {
  title: string;
  message: string;
  /** El enlace que abre la app. */
  link?: string;
}

/**
 * Una página del login. Va entera en la respuesta: no pide nada a ningún sitio. Con `link` abre la app al
 * cargar, y deja un botón por si el navegador no lo permite. Ningún navegador deja que una página cierre
 * una pestaña que no abrió ella: por eso dice que ya se puede cerrar.
 */
export function loginPage(
  c: Context,
  { title, message, link }: LoginPage,
  status: 200 | 400 = 200,
) {
  const nonce = randomBytes(16).toString("base64");
  c.header("cache-control", "no-store");
  c.header("referrer-policy", "no-referrer");
  c.header(
    "content-security-policy",
    `default-src 'none'; font-src data:; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
  );
  return c.html(
    html`<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · rice-anime</title>
<style nonce="${nonce}">${raw(styles)}</style>
</head>
<body>
<main>
<svg viewBox="${florViewBox}" width="84" height="84" aria-hidden="true"><path class="petals" d="${flor.petals}"/><path class="folds" d="${flor.folds}"/><path class="grains" d="${flor.grains}"/></svg>
<h1>${title}</h1>
<p>${message}</p>
${
  link &&
  html`<a id="app" href="${link}">Abrir rice-anime</a>
<script nonce="${nonce}">${raw(openApp)}</script>`
}
</main>
</body>
</html>`,
    status,
  );
}

/** Con la página ya cargada: si la app se abre antes, la pestaña se queda cargando para siempre. */
const openApp = `addEventListener("load", () => setTimeout(() => {
  history.replaceState(null, "", "${desktopDonePath}");
  location.href = document.getElementById("app").href;
}));`;

/** Los colores, de los de la app (`tokens.css`). */
const styles = `@font-face { font-family: "Geist Mono"; src: url(${geistMono}) format("woff2"); }
:root { color-scheme: light dark; }
body { font-family: "Geist Mono", ui-monospace, monospace; }
body { display: grid; place-items: center; min-height: 100vh; margin: 0; background: light-dark(#ffffff, #141414); color: light-dark(#0f0f0f, #ededed); }
main { display: grid; justify-items: center; gap: 16px; max-width: 440px; padding: 32px; text-align: center; }
h1 { margin: 12px 0 0; font-size: 28px; line-height: 1.2; }
p { margin: 0; color: light-dark(#595959, #a8a8a8); font-size: 16px; line-height: 1.6; }
a { margin-top: 12px; padding: 13px 24px; border: 1px solid light-dark(#8a8a8a, #757575); border-radius: 8px; color: inherit; font-size: 15px; text-decoration: none; }
a:hover { border-color: currentColor; }
a:focus-visible { outline: 2px solid light-dark(#2438d6, #9aa8ff); outline-offset: 2px; }
.petals { fill: light-dark(#c26a84, #d9a3b1); }
.folds { fill: light-dark(#a34d69, #c08396); }
.grains { fill: light-dark(#ffffff, #f3efe8); }`;
