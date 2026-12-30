import { animeav1, jkanime, type Sitio, type SitioId } from "@rice-anime/shared";
import { expect, test } from "vitest";
import type { ActualizacionStatus } from "../../shared/actualizaciones.ts";
import { type DescargasState, noDescargas } from "../../shared/descargas.ts";
import type { PasoState } from "../../shared/emparejador.ts";
import type { RevisionState } from "../../shared/revision.ts";
import type { Caida } from "../../shared/sitios.ts";
import { stripFor } from "./strip.ts";

const now = new Date("2026-12-23T16:30:00.000Z");
const minutes = (count: number) => new Date(now.getTime() + count * 60_000).toISOString();

const revised: RevisionState = {
  lastCompletedAt: minutes(-130),
  nextAt: minutes(110),
  manualAt: minutes(-115),
  running: null,
};
/** Un Sitio que no se puede leer, y que se prueba otra vez en esos minutos. */
const caida = (cause: Caida["cause"], left = 12): Caida => ({ cause, retryAt: minutes(left) });
const strip = ({
  offline = false,
  verifying = [],
  caidas = {},
  descargas,
  revision,
  paso = null,
  startFailed = false,
  actualizacion = { name: "up-to-date" },
  activos = [animeav1, jkanime],
}: {
  offline?: boolean;
  /** Los que piden la verificación. */
  verifying?: readonly SitioId[];
  /** Los que no se pueden leer. */
  caidas?: Partial<Record<SitioId, Caida>>;
  descargas?: Partial<DescargasState>;
  revision?: Partial<RevisionState> | null;
  paso?: PasoState;
  /** "Revisar ahora" no llegó a la API. */
  startFailed?: boolean;
  actualizacion?: ActualizacionStatus;
  activos?: readonly Sitio[];
} = {}) =>
  stripFor({
    offline,
    activos,
    sitios: {
      animeav1: {
        needsVerification: verifying.includes("animeav1"),
        isBlocked: verifying.includes("animeav1"),
        caida: caidas.animeav1 ?? null,
      },
      animeflv: { needsVerification: false, isBlocked: false, caida: null },
      jkanime: {
        needsVerification: verifying.includes("jkanime"),
        isBlocked: verifying.includes("jkanime"),
        caida: caidas.jkanime ?? null,
      },
    },
    descargas: { ...noDescargas, ...descargas },
    revision: revision === null ? null : { ...revised, ...revision },
    paso,
    startFailed,
    actualizacion,
    now,
  });
/** Uno libre nunca la pide: para que sean dos los que la piden, aquí AnimeAV1 no lo es. */
const conVerificacion = [{ ...animeav1, isLibre: false }, jkanime];
const text = (options?: Parameters<typeof strip>[0]) => {
  const { notice } = strip(options);
  return notice && [notice.title, notice.detail].filter(Boolean).join(" | ");
};

test.each([
  [110, "Próxima Revisión en 1 h 50 min"],
  [240, "Próxima Revisión en 4 h"],
  [61, "Próxima Revisión en 1 h 1 min"],
  [59.2, "Próxima Revisión en 1 h"],
  [45, "Próxima Revisión en 45 min"],
  [0.1, "Próxima Revisión en 1 min"],
  // Empieza en la siguiente comprobación, no a la hora exacta.
  [0, "La próxima Revisión empieza en unos minutos"],
  [-300, "La próxima Revisión empieza en unos minutos"],
])("si faltan %d minutos dice “%s”", (left, expected) => {
  expect(text({ revision: { nextAt: minutes(left) } })).toBe(expected);
});

test("antes de la primera Revisión lo dice, y mientras no se sabe nada calla", () => {
  expect(text({ revision: { lastCompletedAt: null, nextAt: null } })).toBe(
    "La primera Revisión empieza en unos minutos",
  );
  expect(text({ revision: null })).toBeNull();
});

test("distingue la Revisión de este Dispositivo de la de otro", () => {
  expect(
    text({ revision: { running: { by: "here", sitio: "animeav1", read: 2, total: 5 } } }),
  ).toBe("Revisando AnimeAV1 | 2 de 5 Animes");
  expect(text({ revision: { running: { by: "here", sitio: "jkanime", read: 0, total: 1 } } })).toBe(
    "Revisando jkanime | 0 de 1 Anime",
  );
  expect(
    text({ revision: { running: { by: "here", sitio: "animeav1", read: 0, total: 0 } } }),
  ).toBe("Revisando AnimeAV1");
  expect(text({ revision: { running: { by: "elsewhere" } } })).toBe(
    "Otro Dispositivo está revisando | Cuando termine verás aquí lo nuevo.",
  );
});

test("de varios avisos sale solo el más urgente", () => {
  const running = { by: "here", sitio: "animeav1", read: 2, total: 5 } as const;
  const revision = { running, nextAt: minutes(-5) } as const;
  const caidas = { animeav1: caida("unresponsive") };
  const everything = {
    ...{ offline: true, startFailed: true, revision, caidas },
    verifying: ["jkanime"],
  } as const;

  expect(text(everything)).toBe(
    "Se perdió la conexión con la API | Ves lo último que cargó. La app se reconectará sola.",
  );
  expect(text({ ...everything, offline: false })).toBe(
    "jkanime pide una verificación | AnimeAV1 no responde, así que sin ella no podemos buscar, revisar ni descargar.",
  );
  expect(text({ startFailed: true, revision, caidas })).toBe(
    "No pudimos empezar la Revisión | La API no respondió. Inténtalo de nuevo.",
  );
  expect(text({ revision, caidas })).toBe("Revisando AnimeAV1 | 2 de 5 Animes");
  expect(text({ revision: { ...revision, running: null }, caidas })).toBe(
    "AnimeAV1 no responde: usamos jkanime | Volvemos a probar en 12 min. No tienes que hacer nada.",
  );
});

const guardado = "Lo que sigues está guardado.";

test.each<[Partial<Record<SitioId, Caida>>, string]>([
  [
    { animeav1: caida("unresponsive", 3.2) },
    "AnimeAV1 no responde: usamos jkanime | Volvemos a probar en 4 min. No tienes que hacer nada.",
  ],
  // Se está probando en este momento.
  [
    { animeav1: caida("unresponsive", 0) },
    "AnimeAV1 no responde: usamos jkanime | Volvemos a probar en 1 min. No tienes que hacer nada.",
  ],
  [
    { animeav1: caida("changed") },
    "AnimeAV1 cambió su página: usamos jkanime | Hace falta una versión nueva de rice-anime para volver a leerlo.",
  ],
  [
    { animeav1: caida("unresponsive", 15), jkanime: caida("unresponsive", 16) },
    `AnimeAV1 y jkanime no responden | Lo intentaremos otra vez en unos 15 min. ${guardado}`,
  ],
  [
    { animeav1: caida("changed", 15), jkanime: caida("unresponsive", 15) },
    `AnimeAV1 cambió su página y jkanime no responde | Lo intentaremos otra vez en unos 15 min. ${guardado}`,
  ],
  [
    { animeav1: caida("changed", 15), jkanime: caida("changed", 15) },
    `AnimeAV1 y jkanime cambiaron su página | Lo intentaremos otra vez en unos 15 min. ${guardado}`,
  ],
])("dice qué Sitios no se pueden leer, y qué se hace mientras: %j", (caidas, said) => {
  expect(text({ caidas })).toBe(said);
  expect(strip({ caidas })).toMatchObject({ notice: { tone: "problem" }, action: null });
});

test("de jkanime, si AnimeAV1 funciona, no se dice nada", () => {
  expect(text({ caidas: { jkanime: caida("unresponsive") } })).toBe(text());
});

test("una versión nueva sale en lugar de “AnimeAV1 cambió su página”: puede ser lo que lo arregle", () => {
  const said = "La versión 1.4.0 está lista | Reinicia la app para usarla.";
  const changed = caida("changed");
  expect(text({ caidas: { animeav1: changed }, actualizacion: ready })).toBe(said);
  expect(text({ caidas: { animeav1: changed, jkanime: changed }, actualizacion: ready })).toBe(
    said,
  );
});

test("recién terminada lo dice durante un minuto, y después cuánto falta para la próxima", () => {
  const completed = (secondsAgo: number) => {
    const at = now.getTime() - secondsAgo * 1000;
    return {
      lastCompletedAt: new Date(at).toISOString(),
      nextAt: new Date(at + 4 * 60 * 60_000).toISOString(),
    };
  };

  expect(text({ revision: completed(0) })).toBe("Revisión terminada | La próxima es en 4 h.");
  expect(text({ revision: completed(59) })).toBe("Revisión terminada | La próxima es en 4 h.");
  expect(text({ revision: completed(60) })).toBe("Próxima Revisión en 3 h 59 min");
  expect(text({ revision: completed(0), actualizacion: ready })).toBe(
    "La versión 1.4.0 está lista | Reinicia la app para usarla.",
  );
});

test("con Episodios que la esperan, dice cuántos y si lo demás sigue", () => {
  const karin = {
    ...{ sitio: "jkanime" as const, slug: "karin" },
    ...{ title: "Karin", startEpisodio: 1 },
  };
  const apartado = (number: number) => ({
    ...{ ...karin, number },
    cause: { name: "verification", sitio: "jkanime" } as const,
    enPrincipal: "no-episodio" as const,
  });
  const enCola = [
    {
      ...karin,
      fichas: [],
      episodios: [{ number: 4, isAgain: false, isRequested: false, readyAt: null }],
    },
  ];
  const said = (descargas: Partial<DescargasState>) => text({ verifying: ["jkanime"], descargas });

  expect(said({ apartados: [apartado(1)] })).toBe(
    "jkanime pide una verificación | 1 Episodio la espera.",
  );
  const three = [1, 2, 3].map(apartado);
  const more = "jkanime pide una verificación | 3 Episodios la esperan. Lo demás sigue bajando.";
  expect(said({ apartados: three, cola: enCola })).toBe(more);
  const current = { ...karin, number: 4, stage: { name: "verifying" } } as const;
  expect(said({ apartados: three, cola: [], current })).toBe(more);
  // Con la cola parada, lo demás no sigue.
  const waiting = { name: "waiting", cause: { name: "no-internet" }, saved: null } as const;
  expect(said({ apartados: three, cola: enCola, current: { ...current, stage: waiting } })).toBe(
    "jkanime pide una verificación | 3 Episodios la esperan.",
  );
  // Sin AnimeAV1 hace falta para todo.
  const verifying = ["jkanime"] as const;
  const caidas = { animeav1: caida("unresponsive") };
  expect(text({ verifying, caidas, descargas: { apartados: three, cola: enCola } })).toBe(
    "jkanime pide una verificación | AnimeAV1 no responde, así que sin ella no podemos buscar, revisar ni descargar.",
  );
});

test("cada Sitio con verificación tiene la suya, y la del primero va antes", () => {
  const apartados = [
    {
      ...{ sitio: "jkanime" as const, slug: "karin", number: 1 },
      ...{ title: "Karin", startEpisodio: 1 },
      cause: { name: "verification", sitio: "jkanime" } as const,
      enPrincipal: "no-episodio" as const,
    },
  ];
  const activos = conVerificacion;
  const primero = strip({ activos, verifying: ["animeav1"], descargas: { apartados } });
  // Los Episodios que esperan son de la otra.
  expect(primero.notice).toEqual({
    tone: "action",
    title: "AnimeAV1 pide una verificación",
    detail: "Mientras no la pases, usamos jkanime.",
  });
  expect(primero.action).toEqual({ name: "verify", sitio: "animeav1" });

  const both = strip({
    ...{ activos, descargas: { apartados } },
    verifying: ["animeav1", "jkanime"],
  });
  expect(both.notice).toMatchObject({
    title: "AnimeAV1 pide una verificación",
    detail: "jkanime también. Pasa primero esta: con ella casi nunca hace falta la otra.",
  });
  expect(both.action).toEqual({ name: "verify", sitio: "animeav1" });

  const jkanime = strip({ verifying: ["jkanime"], descargas: { apartados } });
  expect(jkanime.notice?.detail).toBe("1 Episodio la espera.");
  expect(jkanime.action).toEqual({ name: "verify", sitio: "jkanime" });
});

test("la verificación de un Sitio importa más si el otro no se puede leer", () => {
  expect(text({ verifying: ["jkanime"] })).toBe(
    "jkanime pide una verificación | Hace falta para lo que solo está en jkanime. Lo demás sigue con AnimeAV1.",
  );
  expect(text({ verifying: ["jkanime"], caidas: { animeav1: caida("changed") } })).toBe(
    "jkanime pide una verificación | AnimeAV1 cambió su página, así que sin ella no podemos buscar, revisar ni descargar.",
  );
  const activos = conVerificacion;
  const caidas = { jkanime: caida("unresponsive") };
  expect(text({ activos, verifying: ["animeav1"], caidas })).toBe(
    "AnimeAV1 pide una verificación | jkanime no responde, así que sin ella no podemos buscar, revisar ni descargar.",
  );
});

const ready = { name: "ready", version: "1.4.0" } as const;

test.each<[ActualizacionStatus, string, string]>([
  [ready, "La versión 1.4.0 está lista | Reinicia la app para usarla.", "ready"],
  // Mientras se busca otra vez, sigue.
  [
    { name: "checking", known: ready },
    "La versión 1.4.0 está lista | Reinicia la app para usarla.",
    "ready",
  ],
  [
    { name: "available", version: "1.4.0", install: "macos" },
    "Hay una versión nueva: 1.4.0 | En macOS se instala a mano: bájala de la página de descarga y reemplaza la app.",
    "available",
  ],
  [
    { name: "available", version: "1.4.0", install: "deb" },
    "Hay una versión nueva: 1.4.0 | El paquete .deb se instala a mano: bájalo de la página de descarga y ábrelo.",
    "available",
  ],
])("una versión nueva sale en lugar de la próxima Revisión: %j", (actualizacion, said, action) => {
  expect(text({ actualizacion })).toBe(said);
  expect(strip({ actualizacion }).action).toEqual({ name: action });
  expect(text({ actualizacion, revision: null })).toBe(said);
  expect(text({ actualizacion, revision: { lastCompletedAt: null } })).toBe(said);
});

test("la versión nueva cede ante todo lo demás, y al reiniciar gana a todo", () => {
  const running = { by: "here", sitio: "animeav1", read: 2, total: 5 } as const;
  const others = [
    { offline: true },
    { verifying: ["jkanime"] },
    { startFailed: true },
    { caidas: { animeav1: caida("unresponsive") } },
    { revision: { running } },
    { revision: { running: { by: "elsewhere" } } },
  ] as const;
  for (const other of others) {
    expect(strip({ ...other, actualizacion: ready })).toEqual(strip(other));
    expect(text({ ...other, actualizacion: { name: "restarting", version: "1.4.0" } })).toBe(
      "Reiniciando para actualizar | La app se cierra y vuelve a abrirse sola en la versión 1.4.0.",
    );
  }
});

test.each<ActualizacionStatus>([
  { name: "checking", known: null },
  { name: "downloading", version: "1.4.0", percent: 46, totalBytes: 1 },
  { name: "check-failed", known: null },
  { name: "download-failed", version: "1.4.0" },
  { name: "unsupported" },
])("lo demás de las actualizaciones solo se ve en Ajustes: $name", (actualizacion) => {
  expect(text({ actualizacion })).toBe("Próxima Revisión en 1 h 50 min");
});

test("el paso a AnimeAV1 cede ante lo que falla y la Revisión, y va antes que la versión nueva", () => {
  const paso = { status: "running", done: 3, total: 12 } as const;
  const said = "Pasando tus Animes a AnimeAV1 | 3 de 12. Puedes seguir usando la app.";
  expect(strip({ paso })).toMatchObject({ notice: { tone: "busy" }, action: null });
  expect(text({ paso })).toBe(said);
  expect(text({ paso, actualizacion: ready })).toBe(said);
  expect(text({ paso, revision: null })).toBe(said);

  const others = [
    { offline: true },
    { verifying: ["animeav1"] },
    { caidas: { animeav1: caida("unresponsive") } },
    { revision: { running: { by: "here", sitio: "animeav1", read: 2, total: 5 } } },
    { revision: { running: { by: "elsewhere" } } },
  ] as const;
  for (const other of others) expect(strip({ ...other, paso })).toEqual(strip(other));
  // Cómo terminó se dice en el inicio.
  expect(text({ paso: { status: "finished", passed: 1, siguen: [] } })).toBe(text());
});
