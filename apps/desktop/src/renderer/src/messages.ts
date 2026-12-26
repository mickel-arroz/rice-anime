import type { LoginError } from "../../shared/ipc.ts";

export const apiUnavailable =
  "No se pudo conectar con la API. Revisa tu conexión a internet o inténtalo más tarde.";

export const apiLost =
  "Se perdió la conexión con la API. Tu sesión sigue abierta y la app se reconectará sola.";

export const loginErrors: Record<LoginError, string> = {
  cancelled: "Cancelaste el inicio de sesión en Google. Puedes intentarlo de nuevo.",
  not_configured:
    "La API no tiene configurado el inicio de sesión con Google. Faltan sus credenciales.",
  failed: "No se pudo iniciar sesión con Google. Inténtalo de nuevo.",
  stale: "Llegó la respuesta de un inicio de sesión que ya no está en curso. Inténtalo de nuevo.",
  expired: "El inicio de sesión tardó demasiado o ya se había usado. Inténtalo de nuevo.",
  unreachable:
    "Google aceptó, pero no se pudo conectar con la API para terminar. Inténtalo de nuevo.",
  no_browser: "No se pudo abrir tu navegador. Inténtalo de nuevo.",
  links_unsupported:
    "En macOS y Linux, el navegador solo puede volver a la app instalada, y esta es una versión de desarrollo. Por ahora entra con la sesión de prueba que explica el README.",
};
