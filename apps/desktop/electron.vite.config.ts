import react from "@vitejs/plugin-react";
import { defineConfig } from "electron-vite";
import type { Plugin } from "vite";

const strictCsp = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  // `data:` es solo para la foto del Usuario, que baja el proceso principal.
  "img-src 'self' data:",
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

export default defineConfig({
  main: {
    // El paquete compartido se publica como TypeScript, así que va dentro del bundle.
    build: { externalizeDeps: { exclude: ["@rice-anime/shared"] } },
  },
  preload: {
    build: {
      // Un preload con sandbox solo puede ser CommonJS.
      rollupOptions: { output: { format: "cjs", entryFileNames: "[name].cjs" } },
    },
  },
  renderer: {
    plugins: [react(), contentSecurityPolicy()],
  },
});
