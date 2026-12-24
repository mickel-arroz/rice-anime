// PROTOTIPO DESECHABLE (rama prototype/f2-pantallas): sirve solo la ventana, sin Electron ni API.
// `build` la exporta como un único HTML que se abre con doble clic.
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

function singleFile(): Plugin {
  return {
    name: "single-file",
    enforce: "post",
    generateBundle(_, bundle) {
      const page = Object.values(bundle).find((file) => file.fileName.endsWith(".html"));
      if (page?.type !== "asset") throw new Error("Falta el HTML");
      let html = String(page.source)
        .replace(/<script type="module".*?<\/script>/s, "")
        .replace(/<link rel="stylesheet".*?>/g, "");
      for (const [name, file] of Object.entries(bundle)) {
        if (file === page) continue;
        if (file.type === "chunk") {
          const code = file.code.replaceAll("</script", "<\\/script");
          html = html.replace("</body>", () => `<script type="module">${code}</script></body>`);
        } else if (name.endsWith(".css")) {
          html = html.replace("</head>", () => `<style>${file.source}</style></head>`);
        }
        delete bundle[name];
      }
      page.fileName = "prototipo.html";
      page.source = html;
    },
  };
}

export default defineConfig(({ command }) => ({
  root: "src/renderer",
  plugins: [react(), ...(command === "build" ? [singleFile()] : [])],
  server: { port: 5188, strictPort: true, open: false },
  build: {
    // Sin esto, Vite traduce `light-dark()` y el botón de tema deja de funcionar.
    target: "esnext",
    cssMinify: false,
    outDir: fileURLToPath(new URL("out/prototype-f2", import.meta.url)),
    emptyOutDir: true,
    copyPublicDir: false,
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    rollupOptions: {
      input: fileURLToPath(new URL("src/renderer/prototype-f2.html", import.meta.url)),
    },
  },
}));
