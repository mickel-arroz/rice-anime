import { expect, test } from "vitest";
import type { ActualizacionStatus } from "../../shared/actualizaciones.ts";
import { type DescargasState, noDescargas } from "../../shared/descargas.ts";
import type { RevisionState } from "../../shared/revision.ts";
import type { SitioState } from "../../shared/sitios.ts";
import { stripFor } from "./strip.ts";

const now = new Date("2026-12-23T16:30:00.000Z");
const minutes = (count: number) => new Date(now.getTime() + count * 60_000).toISOString();

const revised: RevisionState = {
  lastCompletedAt: minutes(-130),
  nextAt: minutes(110),
  running: null,
  cancelledBy: null,
};
const strip = ({
  offline = false,
  sitio,
  descargas,
  revision,
  actualizacion = { name: "up-to-date" },
}: {
  offline?: boolean;
  sitio?: Partial<SitioState>;
  descargas?: Partial<DescargasState>;
  revision?: Partial<RevisionState> | null;
  actualizacion?: ActualizacionStatus;
} = {}) =>
  stripFor({
    offline,
    sitio: { name: "jkanime", needsVerification: false, ...sitio },
    descargas: { ...noDescargas, ...descargas },
    revision: revision === null ? null : { ...revised, ...revision },
    actualizacion,
    now,
  });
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
  expect(text({ revision: { running: { by: "here", read: 2, total: 5 } } })).toBe(
    "Revisando jkanime | 2 de 5 Animes",
  );
  expect(text({ revision: { running: { by: "here", read: 0, total: 1 } } })).toBe(
    "Revisando jkanime | 0 de 1 Anime",
  );
  expect(text({ revision: { running: { by: "here", read: 0, total: 0 } } })).toBe(
    "Revisando jkanime",
  );
  expect(text({ revision: { running: { by: "elsewhere" } } })).toBe(
    "Otro Dispositivo está revisando jkanime",
  );
});

test("de varios avisos sale solo el más urgente", () => {
  const running = { by: "here", read: 2, total: 5 } as const;
  const everything = {
    offline: true,
    sitio: { needsVerification: true },
    revision: { running, cancelledBy: "unresponsive" },
  } as const;

  expect(text(everything)).toBe(
    "Se perdió la conexión con la API | Ves lo último que cargó. La app se reconectará sola.",
  );
  expect(text({ ...everything, offline: false })).toBe(
    "jkanime pide una verificación | Sin ella no podemos buscar, revisar ni descargar.",
  );
  expect(text({ revision: { running, cancelledBy: "unresponsive" } })).toBe(
    "jkanime no responde | Lo intentaremos otra vez en unos 15 min. Lo que sigues está guardado.",
  );
  expect(text({ revision: { running, cancelledBy: "changed" } })).toBe(
    "jkanime cambió su página y la app no puede leerla | Hace falta una versión nueva de rice-anime. Lo que sigues está guardado.",
  );
});

test("si otro Dispositivo está revisando, la verificación que falta aquí no canceló nada", () => {
  const revision = { cancelledBy: "verification", running: { by: "elsewhere" } } as const;

  expect(text({ sitio: { needsVerification: true }, revision })).toBe(
    "jkanime pide una verificación | Sin ella no podemos buscar, revisar ni descargar.",
  );
  expect(text({ revision })).toBe("Otro Dispositivo está revisando jkanime");
});

test("si la Revisión se canceló por la verificación lo explica, y deja pasarla", () => {
  const cancelled = strip({
    sitio: { needsVerification: true },
    revision: { cancelledBy: "verification" },
  });

  expect(cancelled.notice).toEqual({
    tone: "problem",
    title: "La Revisión se canceló: faltó pasar la verificación",
    detail: "Lo intentaremos otra vez en unos 15 min, o pásala ahora.",
  });
  expect(cancelled.action).toBe("verify");
  expect(strip({ sitio: { needsVerification: true } }).action).toBe("verify");
  // Recién pasada, ya no hay nada que pedir.
  expect(strip({ revision: { cancelledBy: "verification" } })).toMatchObject({
    notice: { tone: "quiet" },
    action: null,
  });
});

test("con Episodios que la esperan, dice cuántos y si lo demás sigue", () => {
  const karin = {
    ...{ sitio: "jkanime" as const, slug: "karin" },
    ...{ title: "Karin", startEpisodio: 1 },
  };
  const apartado = (number: number) => ({
    ...{ ...karin, number },
    cause: { name: "verification" } as const,
  });
  const enCola = [{ ...karin, episodios: [{ number: 4, isAgain: false, isRequested: false }] }];
  const said = (descargas: Partial<DescargasState>, revision?: Partial<RevisionState>) =>
    text({ sitio: { needsVerification: true }, descargas, ...(revision && { revision }) });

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
  // Importa más que la Revisión que se canceló por lo mismo.
  expect(said({ apartados: three, cola: enCola }, { cancelledBy: "verification" })).toBe(more);
});

const ready = { name: "ready", version: "1.4.0" } as const;

test.each<[ActualizacionStatus, string, string | null]>([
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
  expect(strip({ actualizacion }).action).toBe(action);
  expect(text({ actualizacion, revision: null })).toBe(said);
  expect(text({ actualizacion, revision: { lastCompletedAt: null } })).toBe(said);
});

test("la versión nueva cede ante todo lo demás, y al reiniciar gana a todo", () => {
  const running = { by: "here", read: 2, total: 5 } as const;
  const others = [
    { offline: true },
    { sitio: { needsVerification: true } },
    { revision: { cancelledBy: "unresponsive" } },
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
