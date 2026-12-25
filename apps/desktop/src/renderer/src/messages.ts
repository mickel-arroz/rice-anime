import {
  animeav1,
  jkanime,
  revisionCheckMs,
  type SitioId,
  type SolicitudKind,
} from "@rice-anime/shared";
import type { CarpetaChoice, CarpetaProblem } from "../../shared/ajustes.ts";
import type { AutostartChange } from "../../shared/autostart.ts";
import type { LoginError } from "../../shared/ipc.ts";
import type { StripNotice } from "./components/StatusStrip.tsx";
import { durationText } from "./dates.ts";

export const apiUnavailable =
  "No se pudo conectar con la API. Revisa tu conexión a internet o inténtalo más tarde.";

/** `leftMs` es lo que falta para la próxima Revisión: si ya toca, se intenta en cada comprobación. */
const triesAgain = (leftMs: number) =>
  `Lo intentaremos otra vez en ${leftMs > 0 ? durationText(leftMs) : `unos ${durationText(revisionCheckMs)}`}`;

/** Lo que dice la franja mientras un Sitio pide la verificación. `sitio` es su nombre. */
export const verificationNotice = (sitio: string, detail: string): StripNotice => ({
  tone: "action",
  title: `${sitio} pide una verificación`,
  detail,
});

/** Para qué hace falta la de cada uno, si no la espera ningún Episodio. */
export const verificationNeeds: Record<SitioId, string> = {
  animeav1: "Sin ella no podemos buscar, revisar ni descargar.",
  jkanime: `Hace falta para lo que solo está en ${jkanime.name}. Lo demás sigue con ${animeav1.name}.`,
};

/**
 * Lo demás que dice. `sitio` es el nombre del que canceló la Revisión, y `leftMs`, lo que falta para la
 * próxima.
 */
export const stripNotices = (sitio: string, leftMs: number) =>
  ({
    offline: {
      tone: "problem",
      title: "Se perdió la conexión con la API",
      detail: "Ves lo último que cargó. La app se reconectará sola.",
    },
    /** Se canceló por ella, y nadie la ha pasado todavía. */
    missedVerification: {
      tone: "problem",
      title: "La Revisión se canceló: faltó pasar la verificación",
      detail: `${triesAgain(leftMs)}, o pásala ahora.`,
    },
    unresponsive: {
      tone: "problem",
      title: `${sitio} no responde`,
      detail: `${triesAgain(leftMs)}. Lo que sigues está guardado.`,
    },
    changed: {
      tone: "problem",
      title: `${sitio} cambió su página y la app no puede leerla`,
      detail: "Hace falta una versión nueva de rice-anime. Lo que sigues está guardado.",
    },
    /** "Revisar ahora" no llegó a la API. */
    startFailed: {
      tone: "problem",
      title: "No pudimos empezar la Revisión",
      detail: "La API no respondió. Inténtalo de nuevo.",
    },
    revisingElsewhere: {
      tone: "busy",
      title: "Otro Dispositivo está revisando",
      detail: "Cuando termine verás aquí lo nuevo.",
    },
    firstRevision: { tone: "quiet", title: "La primera Revisión empieza en unos minutos" },
    /** Ya toca, y empieza en la siguiente comprobación. */
    revisionDue: { tone: "quiet", title: "La próxima Revisión empieza en unos minutos" },
    /** Durante un momento. */
    revisionDone: {
      tone: "quiet",
      title: "Revisión terminada",
      detail: `La próxima es en ${durationText(leftMs)}.`,
    },
    nextRevision: { tone: "quiet", title: `Próxima Revisión en ${durationText(leftMs)}` },
  }) satisfies Record<string, StripNotice>;

/** Por qué no se ve lo que se pidió en vivo a un Sitio. */
export type SitioProblem = "verification" | "unresponsive" | "changed";

/** Lo que se dice en el lugar de una búsqueda o un detalle que no se pudo leer. */
export const sitioProblems = (
  sitio: string,
): Record<SitioProblem, { title: string; text: string }> => ({
  verification: {
    title: `${sitio} pide una verificación`,
    text: "Ábrela, resuélvela y volvemos aquí solos, sin que tengas que repetir nada.",
  },
  unresponsive: {
    title: `${sitio} no respondió`,
    text: "El Sitio puede estar caído o tu conexión puede estar fallando. Lo que sigues está guardado y no se pierde.",
  },
  changed: {
    title: `No pudimos leer la página de ${sitio}`,
    text: `${sitio} cambió su página y esta versión de rice-anime no la entiende. Reintentar no lo arregla: hace falta actualizar la app.`,
  },
});

/** Lo que se dice sobre los Episodios guardados de un Anime que no se pudo leer en vivo. */
export const savedAnimeNotice = (sitio: string) =>
  `Ves los Episodios guardados. No pudimos comprobar si hay más en ${sitio}.`;

/** Por qué no se puede cambiar nada de un Anime. */
export const offlineSeguimiento =
  "Para seguir, dejar de ver, cambiar una Ficha o pedir una Descarga hace falta conexión con la API.";

/** Lo que se dice en el detalle cuando un cambio no se pudo guardar. */
export const changeFailures = {
  follow: "No pudimos marcarlo como “Estoy viendo”. Inténtalo de nuevo.",
  unfollow: "No pudimos dejar de seguirlo. Inténtalo de nuevo.",
};

/** Lo mismo, con el detalle de ese Anime ya cerrado. */
export const closedChangeFailures = {
  follow: (title: string) =>
    `No pudimos marcar “${title}” como “Estoy viendo”. Ábrelo e inténtalo de nuevo.`,
  unfollow: (title: string) =>
    `No pudimos dejar de seguir “${title}”. Ábrelo e inténtalo de nuevo.`,
};

/** Lo dicen el pie de Descargas y su vista. */
export const downloadsOff = "Esta PC no descarga episodios";

/** Lo dice el Detalle de Anime, donde se le pueden pedir. */
export const downloadsManual = "Esta PC no descarga sola. Puedes pedirle Episodios a mano.";

/** Por qué no se sabe qué le toca a esta PC. */
export const descargasFailure = "No pudimos comprobar qué le toca a esta PC.";

/** Lo que se dice cuando algo que se pidió a mano no llegó a la API. */
export const askFailures: Record<SolicitudKind | "faltan" | "quitadas", string> = {
  retry: "No pudimos ponerla otra vez en la cola. Inténtalo de nuevo.",
  redownload: "No pudimos ponerla otra vez en la cola. Inténtalo de nuevo.",
  download: "No pudimos ponerla en la cola. Inténtalo de nuevo.",
  faltan: "No pudimos poner en la cola los que faltan. Inténtalo de nuevo.",
  quitadas: "No pudimos ponerlos todos otra vez en la cola. Inténtalo de nuevo.",
};

/** Lo que se dice cuando no se pudo activar, o desactivar, la descarga. */
export const downloadsFailures = {
  on: "La API no respondió y esta PC sigue sin descargar. Inténtalo de nuevo.",
  off: "La API no respondió y esta PC sigue descargando. Inténtalo de nuevo.",
};

/** Por qué no cambió "Iniciar con el sistema". */
export const autostartFailure = (problem: Exclude<AutostartChange, "saved">, system: string) =>
  problem === "needs-approval"
    ? `${system} espera tu permiso. Actívalo en los ajustes del sistema, en General, Ítems de inicio.`
    : `${system} no aceptó el cambio. Inténtalo de nuevo.`;

/** Lo que se dice de una carpeta que se eligió y no sirve. `system` es el nombre del sistema: "Windows". */
export const choiceRejection = (
  { path, problem }: Extract<CarpetaChoice, { status: "rejected" }>,
  system: string,
) => ({ title: `No se puede usar ${path}`, text: carpetaRejection(problem, path, system) });

/** Por qué no sirve una carpeta. */
export function carpetaRejection(problem: CarpetaProblem, path: string, system: string) {
  switch (problem) {
    case "system":
      return `Es una carpeta de ${system} y la app no escribe en ellas.`;
    case "app":
      return "Es una carpeta de la propia app, que puede borrarse entera al actualizarla o desinstalarla. Elige otra.";
    case "drive-root": {
      const example = path.endsWith("\\") ? `, por ejemplo ${path}Anime` : "";
      return `Es la raíz de un disco. Crea una carpeta dentro y elige esa${example}.`;
    }
    case "not-writable":
      return `${system} no deja escribir en esa carpeta. Elige otra.`;
    case "missing":
      return "No está. Elige otra.";
  }
}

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
