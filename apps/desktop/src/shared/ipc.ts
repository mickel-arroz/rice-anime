export type ApiStatus = "ok" | "unavailable";
export type Theme = "light" | "dark";

/** Todo lo que la ventana puede pedirle al proceso principal, como `window.riceAnime`. */
export interface DesktopApi {
  getApiStatus(): Promise<ApiStatus>;
  /** Cambia el tema de la ventana y lo recuerda para la próxima vez que se abra la app. */
  setTheme(theme: Theme): Promise<void>;
}

/** Canal de IPC de cada función. Preload y proceso principal se arman a partir de esta tabla. */
export const ipcChannels = {
  getApiStatus: "api:get-status",
  setTheme: "theme:set",
} as const satisfies Record<keyof DesktopApi, string>;
