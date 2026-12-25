import type { Theme } from "../../shared/ipc.ts";
import { useMediaQuery } from "./media.ts";

/** Tema con el que se está mostrando la ventana, venga de la elección del Usuario o del sistema. */
export const useTheme = (): Theme =>
  useMediaQuery("(prefers-color-scheme: dark)") ? "dark" : "light";
