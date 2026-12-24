import { expect, test } from "vitest";
import type { JkanimeState } from "../../shared/jkanime.ts";
import type { RevisionState } from "../../shared/revision.ts";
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
  jkanime,
  revision,
}: {
  offline?: boolean;
  jkanime?: Partial<JkanimeState>;
  revision?: Partial<RevisionState> | null;
} = {}) =>
  stripFor({
    offline,
    jkanime: { needsVerification: false, ...jkanime },
    revision: revision === null ? null : { ...revised, ...revision },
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
    jkanime: { needsVerification: true },
    revision: { running, cancelledBy: "unresponsive" },
  } as const;

  expect(text(everything)).toBe(
    "Se perdió la conexión con la API | Ves lo último que cargó. La app se reconectará sola.",
  );
  expect(text({ ...everything, offline: false })).toBe(
    "jkanime pide una verificación | Sin ella no podemos buscar ni revisar Episodios nuevos.",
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

  expect(text({ jkanime: { needsVerification: true }, revision })).toBe(
    "jkanime pide una verificación | Sin ella no podemos buscar ni revisar Episodios nuevos.",
  );
  expect(text({ revision })).toBe("Otro Dispositivo está revisando jkanime");
});

test("si la Revisión se canceló por la verificación lo explica, y deja pasarla", () => {
  const cancelled = strip({
    jkanime: { needsVerification: true },
    revision: { cancelledBy: "verification" },
  });

  expect(cancelled.notice).toEqual({
    tone: "problem",
    title: "La Revisión se canceló: faltó pasar la verificación",
    detail: "Lo intentaremos otra vez en unos 15 min, o pásala ahora.",
  });
  expect(cancelled.canVerify).toBe(true);
  expect(strip({ jkanime: { needsVerification: true } }).canVerify).toBe(true);
  // Recién pasada, ya no hay nada que pedir.
  expect(strip({ revision: { cancelledBy: "verification" } })).toMatchObject({
    notice: { tone: "quiet" },
    canVerify: false,
  });
});
