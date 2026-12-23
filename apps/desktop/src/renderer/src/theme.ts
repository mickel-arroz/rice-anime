import { useSyncExternalStore } from "react";
import type { Theme } from "../../shared/ipc.ts";

const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");

function subscribe(onChange: () => void) {
  darkQuery.addEventListener("change", onChange);
  return () => darkQuery.removeEventListener("change", onChange);
}

/** Tema con el que se está mostrando la ventana, venga de la elección del Usuario o del sistema. */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, () => (darkQuery.matches ? "dark" : "light"));
}
