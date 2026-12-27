import { useSyncExternalStore } from "react";
import type { AjusteDePetalos } from "../../../shared/petalos.ts";

/** Al arrastrar un control cambia muchas veces por segundo: se guarda al parar. */
const saveAfterMs = 300;

/** El de esta PC, para el fondo y para Ajustes a la vez. `null` hasta conocerlo. */
let ajuste: AjusteDePetalos | null = null;
let pending: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function show(next: AjusteDePetalos) {
  ajuste = next;
  for (const listener of listeners) listener();
}

function save() {
  if (pending === undefined) return;
  clearTimeout(pending);
  pending = undefined;
  if (ajuste) window.riceAnime.setPetalos(ajuste);
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) {
    window.addEventListener("pagehide", save);
    if (!ajuste) window.riceAnime.getPetalos().then((saved) => ajuste ?? show(saved));
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("pagehide", save);
  };
}

export const useAjusteDePetalos = () => useSyncExternalStore(subscribe, () => ajuste);

/** Se ve en el momento, y se guarda en esta PC. */
export function setAjusteDePetalos(next: AjusteDePetalos) {
  show(next);
  clearTimeout(pending);
  pending = setTimeout(save, saveAfterMs);
}
