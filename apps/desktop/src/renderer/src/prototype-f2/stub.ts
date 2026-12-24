// PROTOTIPO. Reemplaza al proceso principal. Se importa antes que nada: `theme.ts` lee matchMedia al cargar.
import type { DesktopApi, Theme } from "../../../shared/ipc.ts";

const listeners = new Set<() => void>();
let theme: Theme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
const realMatchMedia = window.matchMedia.bind(window);

window.matchMedia = ((query: string) => {
  if (!query.includes("prefers-color-scheme")) return realMatchMedia(query);
  return {
    get matches() {
      return theme === "dark";
    },
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  };
}) as unknown as typeof window.matchMedia;

export function setTheme(next: Theme) {
  theme = next;
  document.documentElement.style.colorScheme = next;
  for (const listener of listeners) listener();
}

const requested = new URLSearchParams(location.hash.slice(1)).get("tema");
setTheme(requested === "claro" ? "light" : requested === "oscuro" ? "dark" : theme);

Object.assign(window, {
  riceAnime: {
    setTheme: async (next: Theme) => setTheme(next),
    getPhoto: async () => null,
    signOut: async () => {},
  } as unknown as DesktopApi,
});
