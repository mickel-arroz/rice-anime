// PROTOTIPO DESECHABLE (rama prototype/f2-pantallas): sirve solo la ventana, sin Electron ni API.
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  root: "src/renderer",
  plugins: [react()],
  server: { port: 5188, strictPort: true, open: false },
});
