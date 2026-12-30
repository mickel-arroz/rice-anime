import { publicApiUrl, sitiosConocidos } from "@rice-anime/shared";
import react from "@vitejs/plugin-react";
import { defineConfig } from "electron-vite";
import type { Plugin } from "vite";

const strictCsp = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  // `data:` es solo para la foto del Usuario, que baja el proceso principal.
  `img-src 'self' data: ${sitiosConocidos.map(({ imagesUrl }) => imagesUrl).join(" ")}`,
  "font-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

/** Solo en la compilación: el servidor de desarrollo de Vite necesita scripts en línea y websockets. */
function contentSecurityPolicy(): Plugin {
  return {
    name: "content-security-policy",
    apply: "build",
    transformIndexHtml: () => [
      {
        tag: "meta",
        attrs: { "http-equiv": "Content-Security-Policy", content: strictCsp },
        injectTo: "head-prepend",
      },
    ],
  };
}

/**
 * Una compilación de producción sin la URL de la API apuntaría a localhost sin que nadie lo note,
 * así que falla. Desarrollo y el smoke test (`--mode smoke`) usan la API local o la que se les pase.
 */
function requireProductionApiUrl(): Plugin {
  return {
    name: "require-production-api-url",
    apply: "build",
    configResolved({ env, mode, logger }) {
      if (mode !== "production") return;
      const url = publicApiUrl.safeParse(env.MAIN_VITE_API_URL || undefined);
      if (!url.success) {
        const problem = env.MAIN_VITE_API_URL ? url.error.issues[0]?.message : "falta";
        throw new Error(
          `MAIN_VITE_API_URL: ${problem}. Es la URL pública de la API; va en apps/desktop/.env.production (copia .env.production.example).`,
        );
      }
      logger.info(`API de esta compilación: ${url.data}`);
    },
  };
}

/**
 * De Geist Pixel, solo los `.woff`. Cada letra de sus `.woff2` lleva cientos de puntos: Chromium tarda unos 70 ms en
 * preparar cada tamaño, con la ventana parada, y con los `.woff`, que se dibujan igual, 3.
 */
function geistPixelWoff(): Plugin {
  return {
    name: "geist-pixel-woff",
    enforce: "pre",
    transform(css, id) {
      if (!/@fontsource\/geist-pixel\/.*\.css$/.test(id)) return;
      const onlyWoff = css.replace(/url\([^)]+\.woff2\) format\(.woff2.\),\s*/g, "");
      if (onlyWoff.includes(".woff2")) throw new Error("Cambió la hoja de @fontsource/geist-pixel");
      return onlyWoff;
    },
  };
}

/** Las bibliotecas que acaban dentro de la app. `scripts/prepare-licencias.ts` las reúne. */
const license = { fileName: "licencias.json" };

export default defineConfig({
  main: {
    plugins: [requireProductionApiUrl()],
    // El paquete compartido se publica como TypeScript, así que va dentro del bundle.
    build: { license, externalizeDeps: { exclude: ["@rice-anime/shared"] } },
  },
  preload: {
    build: {
      license,
      // Un preload con sandbox solo puede ser CommonJS.
      rollupOptions: { output: { format: "cjs", entryFileNames: "[name].cjs" } },
    },
  },
  renderer: {
    plugins: [react(), contentSecurityPolicy(), geistPixelWoff()],
    build: { license, minify: true },
  },
});
