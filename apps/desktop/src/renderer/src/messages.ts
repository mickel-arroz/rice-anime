import {
  minuteMs,
  type Sitio,
  type SolicitudKind,
  sitioPrincipal,
  type VistoEnIndice,
} from "@rice-anime/shared";
import type { CarpetaChoice, CarpetaProblem, CarpetaRaiz } from "../../shared/ajustes.ts";
import type { AutostartChange } from "../../shared/autostart.ts";
import { externalDiskHint } from "../../shared/avisos-descargas.ts";
import type { LoginError } from "../../shared/ipc.ts";
import type { Caida, NoDisponible } from "../../shared/sitios.ts";
import { calificacionNumber } from "./calificacion.ts";
import type { StripNotice } from "./components/StatusStrip.tsx";
import { durationText } from "./dates.ts";
import { type Dicho, listText, namesText, whatHappens } from "./sitios-text.ts";

export const apiUnavailable =
  "No se pudo conectar con la API. Revisa tu conexión a internet o inténtalo más tarde.";

/** Lo que dice la franja mientras un Sitio pide la verificación. `sitio` es su nombre. */
export const verificationNotice = (sitio: string, detail: string): StripNotice => ({
  tone: "action",
  title: `${sitio} pide una verificación`,
  detail,
});

/** Qué le pasa a un Sitio que no se puede leer, detrás de su nombre. */
const caidaText: Record<Caida["cause"], Dicho> = {
  unresponsive: { one: "no responde", many: "no responden" },
  changed: { one: "cambió su página", many: "cambiaron su página" },
};

/** Un Sitio que no se puede leer, y por qué. */
export interface SitioCaido {
  sitio: Pick<Sitio, "name">;
  found: Caida["cause"];
}

const caidosText = (caidos: SitioCaido[]) => listText(whatHappens(caidos, caidaText));

/** Lo que se dice de una verificación, si no la espera ningún Episodio. */
export const verificationDetails = {
  /** Se usa otro que va después. */
  meanwhile: (usado: string) => `Mientras no la pases, usamos ${usado}.`,
  /** Se usa otro que va antes. */
  extra: (sitio: string, usado: string) =>
    `Hace falta para lo que solo está en ${sitio}. Lo demás sigue con ${usado}.`,
  /** No se puede usar ninguno, y esos también la piden. */
  others: (sitios: Pick<Sitio, "name">[]) =>
    `${namesText(sitios)} también. Pasa primero esta: con ella casi nunca ${sitios.length === 1 ? "hace falta la otra" : "hacen falta las otras"}.`,
  /** No se puede leer ningún otro. */
  only: (caidos: SitioCaido[]) =>
    caidos.length === 0
      ? "Sin ella no podemos buscar, revisar ni descargar."
      : `${caidosText(caidos)}, así que sin ella no podemos buscar, revisar ni descargar.`,
};

/** Cuánto falta para probar un Sitio otra vez. Si ya toca, se prueba en un momento. */
const retryText = (leftMs: number) => durationText(Math.max(leftMs, minuteMs));

/**
 * Los primeros Sitios no se pueden leer, y se usa el siguiente. `leftMs` es lo que falta para probar otra vez, o
 * `null` si ninguno vuelve solo.
 */
export const usamosOtro = (
  caidos: SitioCaido[],
  usado: string,
  leftMs: number | null,
): StripNotice => ({
  tone: "problem",
  title: `${caidosText(caidos)}: usamos ${usado}`,
  detail:
    leftMs === null
      ? `Hace falta una versión nueva de rice-anime para volver a ${caidos.length === 1 ? "leerlo" : "leerlos"}.`
      : `Volvemos a probar en ${retryText(leftMs)}. No tienes que hacer nada.`,
});

/** No se puede leer ninguno, cada uno por lo suyo. `leftMs` es lo que falta para probar otra vez. */
export const ningunSitio = (caidos: SitioCaido[], leftMs: number): StripNotice => ({
  tone: "problem",
  title: caidosText(caidos),
  detail: `Lo intentaremos otra vez en unos ${retryText(leftMs)}. Lo que sigues está guardado.`,
});

/** Por qué unos resultados son del Sitio de respaldo sin que el Usuario lo pidiera. */
export const becauseNoDisponible: Record<NoDisponible, string> = {
  unresponsive: `porque ${sitioPrincipal.name} ${caidaText.unresponsive.one}`,
  changed: `porque ${sitioPrincipal.name} ${caidaText.changed.one}`,
  verification: `porque ${sitioPrincipal.name} pide una verificación que falta pasar`,
};

/** Por qué no llegó la página siguiente de una búsqueda. Se dice bajo lo que ya cargó. */
export const siguienteProblems = (sitio: string): Record<NoDisponible, string> => ({
  unresponsive: `${sitio} no respondió. Lo que ya cargó sigue aquí.`,
  changed: `No pudimos leer la página siguiente de ${sitio}. Si vuelve a pasar, hace falta actualizar la app.`,
  verification: `${sitio} pide una verificación. Cuando la pases, vuelve a intentarlo.`,
});

/** De dónde salen los Últimos agregados mientras no se pueden leer los Sitios que van antes. */
export const ultimosDeRespaldo = (sitio: Pick<Sitio, "name">, anteriores: Pick<Sitio, "name">[]) =>
  `De ${sitio.name}, mientras ${namesText(anteriores)} ${anteriores.length === 1 ? "no está disponible" : "no están disponibles"}.`;

/** Lo demás que dice. `leftMs` es lo que falta para la próxima Revisión. */
export const stripNotices = (leftMs: number) =>
  ({
    offline: {
      tone: "problem",
      title: "Se perdió la conexión con la API",
      detail: "Ves lo último que cargó. La app se reconectará sola.",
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

/** Lo que se dice en el lugar de una búsqueda o un detalle que no se pudo leer. */
export const sitioProblems = (
  sitio: string,
): Record<NoDisponible, { title: string; text: string }> => ({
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
  "Para seguir, cambiar el inicio, dejar de ver, cambiar una Ficha, pedir una Descarga o validar hace falta conexión con la API.";

/** Por qué no se puede marcar un Anime como Visto. */
export const offlineVistos = "Sin conexión no se puede cambiar lo que has visto.";
export const vistoEnEmision =
  "Podrás marcarlo como Visto cuando termine: su Sitio dice que sigue en emisión.";

/** Qué pasa al marcar uno que está en "Estoy viendo". `enCola` son sus Episodios en la cola de esta PC. */
export function alMarcarText(enCola: number) {
  const sale = "Sale de “Estoy viendo”.";
  if (enCola === 0) return sale;
  return enCola === 1
    ? `${sale} El Episodio que está en la cola termina de bajar.`
    : `${sale} Los ${enCola} Episodios que están en la cola terminan de bajar.`;
}

/** Qué pasa al quitarle la marca a un Visto. `startEpisodio`: con el que volvería a "Estoy viendo". */
export function alQuitarText(
  { calificacion, startEpisodio }: Pick<VistoEnIndice, "calificacion" | "startEpisodio">,
  isFollowed: boolean,
) {
  const borra = `Se borra tu calificación de ${calificacionNumber(calificacion)}.`;
  if (isFollowed) return `${borra} Sigue en “Estoy viendo”.`;
  return startEpisodio === undefined
    ? `${borra} No estaba en “Estoy viendo”, así que no vuelve ahí.`
    : `${borra} Vuelve a “Estoy viendo”, desde el Episodio ${startEpisodio}.`;
}

/** Lo que dice la ventana de las estrellas cuando no se pudo guardar. */
const calificacionFailure = "No se pudo guardar. Tu calificación sigue aquí: inténtalo otra vez.";
export const vistoFailures = {
  mark: calificacionFailure,
  rate: calificacionFailure,
  finish: "No se pudo guardar. Inténtalo otra vez.",
  remove: "No se pudo quitar. Inténtalo otra vez.",
};
/** Lo mismo, con el detalle de ese Anime ya cerrado. */
export const closedVistoFailures = {
  mark: (title: string) => `No pudimos marcar “${title}” como Visto. Ábrelo e inténtalo de nuevo.`,
  rate: (title: string) =>
    `No pudimos cambiar tu calificación de “${title}”. Ábrelo e inténtalo de nuevo.`,
  finish: (title: string) =>
    `No pudimos quitar “${title}” de “Estoy viendo”. Ábrelo e inténtalo de nuevo.`,
  remove: (title: string) => `No pudimos quitar “${title}” de Vistos. Ábrelo e inténtalo de nuevo.`,
};
/** Lo que se quiso cambiar ya no es Visto. */
export const vistoGone = "No se guardó: lo quitaste de Vistos en otro Dispositivo.";

/** Por qué no se puede quitar un Anime nuevo. */
export const offlineAnimesNuevos = "Para quitar uno hace falta conexión con la API.";

/** Lo que se dice cuando un descarte, o su "Deshacer", no se pudo guardar. */
export const descarteFailures = {
  discard: (title: string) =>
    `No pudimos quitar “${title}” de los Animes nuevos. Inténtalo de nuevo.`,
  restore: (title: string) =>
    `No pudimos deshacerlo: “${title}” sigue fuera de los Animes nuevos. Inténtalo de nuevo, o búscalo.`,
};

/** Lo que se dice en el detalle cuando un cambio no se pudo guardar. */
export const changeFailures = {
  follow: "No pudimos marcarlo como “Estoy viendo”. Inténtalo de nuevo.",
  start: "No pudimos cambiar tu Episodio de inicio. Sigue el que tenías. Inténtalo de nuevo.",
  unfollow: "No pudimos dejar de seguirlo. Inténtalo de nuevo.",
};

/** Lo mismo, con el detalle de ese Anime ya cerrado. */
export const closedChangeFailures = {
  follow: (title: string) =>
    `No pudimos marcar “${title}” como “Estoy viendo”. Ábrelo e inténtalo de nuevo.`,
  start: (title: string) =>
    `No pudimos cambiar tu Episodio de inicio de “${title}”. Ábrelo e inténtalo de nuevo.`,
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
export const askFailures: Record<SolicitudKind | "sueltos" | "faltan" | "quitadas", string> = {
  retry: "No pudimos ponerla otra vez en la cola. Inténtalo de nuevo.",
  redownload: "No pudimos ponerla otra vez en la cola. Inténtalo de nuevo.",
  download: "No pudimos ponerla en la cola. Inténtalo de nuevo.",
  sueltos: "No pudimos ponerlos en la cola. Inténtalo de nuevo.",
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

/** Qué le pasa ahora a la Carpeta raíz, que sí servía al elegirla. `null` si está bien. */
export function carpetaTrouble({ path, problem }: CarpetaRaiz, system: string) {
  if (problem === null) return null;
  if (problem === "missing") return `No está. ${externalDiskHint}.`;
  return carpetaRejection(problem, path, system);
}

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
    "En macOS y Linux, el navegador solo puede volver a la app instalada, y esta es una versión de desarrollo. Por ahora entra con la sesión de prueba que explica docs/desarrollo.md.",
};
