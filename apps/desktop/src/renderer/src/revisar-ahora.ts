import { minuteMs, type Sitio } from "@rice-anime/shared";
import type { RevisionState } from "../../shared/revision.ts";
import { noDisponible, type SitiosState } from "../../shared/sitios.ts";
import { timeText } from "./dates.ts";

interface RevisarAhoraInput {
  /** La API dejó de responder. */
  offline: boolean;
  /** Se pulsó, y la API todavía no dijo si se puede. */
  isStarting: boolean;
  sitios: SitiosState;
  /** Los que se usan, por prioridad. */
  activos: readonly Sitio[];
  revision: RevisionState | null;
  now: Date;
}

export interface RevisarAhoraState {
  /** Una Revisión de este Dispositivo está en curso: lo dice el botón. */
  isRevising: boolean;
  disabled: boolean;
  /** Por qué no se puede, si no lo dice ya la franja. */
  reason: string | null;
}

/** Cómo está el botón "Revisar ahora". Sin saber cómo va la Revisión se puede pulsar: decide la API. */
export function revisarAhoraFor(input: RevisarAhoraInput): RevisarAhoraState {
  const { offline, isStarting, sitios, activos, revision, now } = input;
  const because = (reason: string) => ({ isRevising: false, disabled: true, reason });
  if (offline) return because("Sin conexión no se puede revisar");
  if (isStarting || revision?.running?.by === "here") {
    return { isRevising: true, disabled: true, reason: null };
  }
  if (revision?.running) return because("Ya revisa otro Dispositivo");
  // Basta con que se pueda leer uno. Uno libre no cuenta aquí: si la pide, está como caído.
  const isUnavailable = ({ id }: Sitio) => noDisponible(sitios[id]) !== null;
  const canVerify = ({ id, isLibre }: Sitio) => sitios[id].isBlocked && !isLibre;
  if (activos.every(isUnavailable) && activos.some(canVerify)) {
    return because("Antes, pasa la verificación");
  }
  const from = revision?.manualAt ? Date.parse(revision.manualAt) : 0;
  if (from <= now.getTime()) return { isRevising: false, disabled: false, reason: null };
  // Hacia arriba: en el minuto que se dice, ya se puede.
  const time = new Date(Math.ceil(from / minuteMs) * minuteMs);
  return because(`Podrás revisar desde las ${timeText(time)}`);
}
