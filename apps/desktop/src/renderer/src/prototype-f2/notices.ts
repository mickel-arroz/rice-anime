// PROTOTIPO. Todos los avisos de F2 en un solo lugar: qué dice la franja y qué dice el contenido.

/** `action`: el Usuario tiene que hacer algo. `problem`: algo falló y la app se ocupa sola. */
export type Tone = "quiet" | "busy" | "action" | "problem";

export interface Strip {
  tone: Tone;
  title: string;
  /** Qué pasa después, o qué sigue funcionando. */
  detail?: string;
  button?: "verify";
}

/** Por qué no se pudo leer jkanime en vivo (búsqueda o detalle). */
export type LiveProblem = "down" | "changed" | "verification";

export interface ScenarioInfo {
  label: string;
  strip: Strip;
  last: string | null;
  live?: LiveProblem;
}

const last = "Hoy, 14:20";

export const scenarios = {
  datos: {
    label: "Todo en orden",
    strip: { tone: "quiet", title: "Próxima Revisión en 1 h 50 min" },
    last,
  },
  revisando: {
    label: "Revisión en curso aquí",
    strip: { tone: "busy", title: "Revisando jkanime", detail: "2 de 5 Animes" },
    last,
  },
  otro: {
    label: "Revisa otro Dispositivo",
    strip: { tone: "busy", title: "Otro Dispositivo está revisando jkanime" },
    last,
  },
  verificacion: {
    label: "Pide verificación",
    strip: {
      tone: "action",
      title: "jkanime pide una verificación",
      detail: "Sin ella no podemos buscar ni revisar Episodios nuevos.",
      button: "verify",
    },
    last,
    live: "verification",
  },
  notificacion: {
    label: "Verificación, app minimizada",
    strip: {
      tone: "action",
      title: "jkanime pide una verificación",
      detail: "Sin ella no podemos buscar ni revisar Episodios nuevos.",
      button: "verify",
    },
    last,
    live: "verification",
  },
  cancelada: {
    label: "Verificación sin resolver",
    strip: {
      tone: "problem",
      title: "La Revisión se canceló: faltó pasar la verificación",
      detail: "Lo intentaremos otra vez en unos 15 min, o pásala ahora.",
      button: "verify",
    },
    last,
    live: "verification",
  },
  caido: {
    label: "jkanime no responde",
    strip: {
      tone: "problem",
      title: "jkanime no responde",
      detail: "Lo intentaremos otra vez en unos 15 min. Lo que sigues está guardado.",
    },
    last,
    live: "down",
  },
  cambio: {
    label: "jkanime cambió su página",
    strip: {
      tone: "problem",
      title: "jkanime cambió su página y la app no puede leerla",
      detail: "Hace falta una versión nueva de rice-anime. Lo que sigues está guardado.",
    },
    last,
    live: "changed",
  },
  sinapi: {
    label: "Sin conexión con la API",
    strip: {
      tone: "problem",
      title: "Se perdió la conexión con la API",
      detail: "Ves lo último que cargó. La app se reconectará sola.",
    },
    last,
  },
  cargando: {
    label: "Cargando",
    strip: { tone: "quiet", title: "Próxima Revisión en 1 h 50 min" },
    last,
  },
  vacio: {
    label: "Vacío (primer uso)",
    strip: { tone: "quiet", title: "La primera Revisión empieza en unos minutos" },
    last: null,
  },
} satisfies Record<string, ScenarioInfo>;

export type Scenario = keyof typeof scenarios;

export const liveProblems: Record<
  LiveProblem,
  { title: string; text: string; button: string | null }
> = {
  down: {
    title: "jkanime no respondió",
    text: "El sitio puede estar caído o tu conexión puede estar fallando. Lo que sigues está guardado y no se pierde.",
    button: "Reintentar",
  },
  changed: {
    title: "No pudimos leer la página de jkanime",
    text: "jkanime cambió su página y esta versión de rice-anime no la entiende. Reintentar no lo arregla: hace falta actualizar la app.",
    button: null,
  },
  verification: {
    title: "jkanime pide una verificación",
    text: "Ábrela, resuélvela y volvemos aquí solos, sin que tengas que repetir nada.",
    button: "Pasar verificación",
  },
};
