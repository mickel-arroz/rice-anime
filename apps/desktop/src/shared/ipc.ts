export type ApiStatus = "ok" | "unavailable";

/** Todo lo que la ventana puede pedirle al proceso principal, como `window.riceAnime`. */
export interface DesktopApi {
  getApiStatus(): Promise<ApiStatus>;
}

/** Canal de IPC de cada función. Preload y proceso principal se arman a partir de esta tabla. */
export const ipcChannels = {
  getApiStatus: "api:get-status",
} as const satisfies Record<keyof DesktopApi, string>;
