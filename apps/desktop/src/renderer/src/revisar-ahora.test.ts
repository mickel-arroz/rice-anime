import { animeav1, jkanime, type SitioId } from "@rice-anime/shared";
import { expect, test } from "vitest";
import type { RevisionState } from "../../shared/revision.ts";
import { revisarAhoraFor } from "./revisar-ahora.ts";

const now = new Date(2026, 11, 23, 22, 50);
const local = (hours: number, minutes: number, seconds = 0) =>
  new Date(2026, 11, 23, hours, minutes, seconds).toISOString();

const revised: RevisionState = {
  lastCompletedAt: local(20, 41),
  nextAt: local(24, 41),
  manualAt: local(20, 56),
  running: null,
};
const button = ({
  offline = false,
  isStarting = false,
  verifying = [],
  isPrincipalDown = false,
  isPlayerBlocked = false,
  revision = {},
}: {
  offline?: boolean;
  isStarting?: boolean;
  verifying?: readonly SitioId[];
  /** AnimeAV1 no responde. */
  isPrincipalDown?: boolean;
  /** En jkanime solo la pide un reproductor. */
  isPlayerBlocked?: boolean;
  revision?: Partial<RevisionState> | null;
} = {}) =>
  revisarAhoraFor({
    offline,
    isStarting,
    activos: [animeav1, jkanime],
    sitios: {
      animeav1: {
        needsVerification: verifying.includes("animeav1"),
        isBlocked: verifying.includes("animeav1"),
        caida: isPrincipalDown ? { cause: "unresponsive", retryAt: now.toISOString() } : null,
      },
      jkanime: {
        needsVerification: verifying.includes("jkanime") || isPlayerBlocked,
        isBlocked: verifying.includes("jkanime"),
        caida: null,
      },
    },
    revision: revision && { ...revised, ...revision },
    now,
  });
const available = { isRevising: false, disabled: false, reason: null };
const disabled = (reason: string) => ({ isRevising: false, disabled: true, reason });

test("se puede pasados los 15 minutos, antes de la primera Revisión y sin saber cómo va", () => {
  expect(button()).toEqual(available);
  expect(button({ revision: { manualAt: now.toISOString() } })).toEqual(available);
  expect(button({ revision: { lastCompletedAt: null, nextAt: null, manualAt: null } })).toEqual(
    available,
  );
  expect(button({ revision: null })).toEqual(available);
});

test("antes dice desde cuándo, y a esa hora ya se puede", () => {
  expect(button({ revision: { manualAt: local(23, 0) } })).toEqual(
    disabled("Podrás revisar desde las 23:00"),
  );
  // A las 23:00 todavía no se podría.
  expect(button({ revision: { manualAt: local(23, 0, 1) } }).reason).toBe(
    "Podrás revisar desde las 23:01",
  );
});

test("mientras revisa aquí, o se le está pidiendo a la API, dice “Revisando” sin más", () => {
  const revising = { isRevising: true, disabled: true, reason: null };
  const running = { by: "here", sitio: "animeav1", read: 0, total: 5 } as const;

  expect(button({ revision: { running } })).toEqual(revising);
  expect(button({ isStarting: true })).toEqual(revising);
  // La espera en plena Revisión.
  expect(button({ revision: { running }, verifying: ["animeav1"] })).toEqual(revising);
});

test("si revisa otro Dispositivo, o no hay conexión, lo dice", () => {
  const running = { by: "elsewhere" } as const;

  expect(button({ revision: { running } })).toEqual(disabled("Ya revisa otro Dispositivo"));
  expect(button({ revision: { running }, offline: true })).toEqual(
    disabled("Sin conexión no se puede revisar"),
  );
  expect(button({ revision: null, offline: true })).toEqual(
    disabled("Sin conexión no se puede revisar"),
  );
});

test("la verificación de un Sitio solo lo impide si el otro tampoco se puede leer", () => {
  const needed = disabled("Antes, pasa la verificación");
  expect(button({ verifying: ["jkanime"] })).toEqual(available);
  expect(button({ verifying: ["animeav1"] })).toEqual(available);
  expect(button({ isPrincipalDown: true })).toEqual(available);
  expect(button({ verifying: ["animeav1", "jkanime"] })).toEqual(needed);
  expect(button({ verifying: ["jkanime"], isPrincipalDown: true })).toEqual(needed);
  // jkanime se puede leer: solo la pide un reproductor.
  expect(button({ isPrincipalDown: true, isPlayerBlocked: true })).toEqual(available);
});
