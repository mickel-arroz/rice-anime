import type { Theme } from "./ipc.ts";

type ThemeColors = Record<Theme, string>;

/**
 * Colores que hacen falta fuera de la ventana, donde no llega el CSS: el fondo antes de que cargue
 * la página y los iconos. Un test comprueba que son los de `tokens.css`.
 */
export const palette = {
  background: { light: "#EEF0F4", dark: "#141414" },
  accent: { light: "#3346C8", dark: "#9AA8FF" },
  onAccent: { light: "#FFFFFF", dark: "#141414" },
  alert: { light: "#8A5200", dark: "#F2C063" },
} as const satisfies Record<string, ThemeColors>;
