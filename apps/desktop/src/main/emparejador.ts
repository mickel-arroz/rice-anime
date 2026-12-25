import {
  type EmparejamientoResult,
  type FichaPorEmparejar,
  type FichaRef,
  fichaKey,
  fichaPorEmparejar,
  hasFicha,
  isSameFicha,
  porEmparejarPath,
  porEmparejar as porEmparejarSchema,
  revisionCheckMs,
  revisionPauseMs,
  revisionTickMs,
  seguimientosPath,
  seguimientos as seguimientosSchema,
  sitioPrincipal,
} from "@rice-anime/shared";
import { z } from "zod";
import type { PasoState } from "../shared/emparejador.ts";
import { readJson } from "./api-client.ts";
import { sleep } from "./descargas/sleep.ts";
import { emparejar, type LectorDeFichas, type Visitar } from "./emparejar.ts";
import { createJsonFile } from "./json-file.ts";
import type { Session, SignedInSession } from "./session.ts";

export interface EmparejadorOptions extends Pick<Session, "request"> {
  reader: LectorDeFichas;
  /** La Revisión está leyendo los Sitios: mientras, espera. */
  isBusy(): boolean;
  /** Se puede leer el Sitio principal. Si no, lo que falta queda para después. */
  isAvailable(): boolean;
  /** Lo que se sabe del paso, en esta PC. */
  file: string;
  /** La API ya sabe cómo quedó una Ficha. */
  onSearched(result: EmparejamientoResult): void;
  onChange(state: PasoState): void;
}

export type Emparejador = ReturnType<typeof createEmparejador>;

/**
 * El paso de lo que el Usuario ya seguía cuando la app empezó a usar el Sitio principal. Es `null` antes
 * de saber qué falta por primera vez.
 */
const paso = z
  .object({
    /** Lo que había que buscar al empezar. Lo que se siga después se busca igual, sin decirlo. */
    animes: z.array(fichaPorEmparejar),
    /** Cómo terminó, hasta que el Usuario lo lee. */
    result: z.object({ passed: z.number(), siguen: z.array(z.string()) }).nullable(),
    isFinished: z.boolean(),
  })
  .nullable();

/** Por qué se dejó de buscar antes de terminar. */
class SearchStopped extends Error {
  override name = "SearchStopped";
}

/**
 * Busca en el Sitio principal los Animes que el Usuario sigue desde otro, uno a uno y con las pausas de la
 * Revisión, y propone emparejarlos: si está claro lo decide la API. Ella recuerda lo ya buscado, por
 * cualquier Usuario, así que una búsqueda interrumpida sigue donde quedó.
 */
export function createEmparejador(options: EmparejadorOptions) {
  const { request, reader, isBusy, isAvailable, onSearched, onChange } = options;
  const file = createJsonFile(options.file, paso, null);

  let running: Extract<PasoState, { status: "running" }> | null = null;
  let controller: AbortController | null = null;
  let isDisposed = false;
  let isOffline = true;
  /** Desde cuándo se puede buscar otra vez. `null` es que no hace falta. */
  let dueAt: number | null = 0;

  function getState(): PasoState {
    const result = file.get()?.result;
    return result ? { status: "finished", ...result } : running;
  }
  const changed = () => {
    if (!isDisposed) onChange(getState());
  };

  const getPending = async () =>
    readJson(await request(porEmparejarPath(sitioPrincipal.id)), porEmparejarSchema);

  /** Visita el Sitio cuando le toca. Falla si hay que dejarlo para después. */
  const createVisit =
    (signal: AbortSignal): Visitar =>
    async (read) => {
      await sleep(revisionPauseMs, signal);
      while (isBusy() && !signal.aborted) await sleep(revisionTickMs, signal);
      if (signal.aborted) throw new SearchStopped("Se cerró la app o la sesión");
      if (!isAvailable()) throw new SearchStopped(`${sitioPrincipal.name} no está disponible`);
      // Nadie lo pidió ahora: no le pide la verificación al Usuario.
      const reading = await read({ signal, verificationMs: 0 });
      if (reading.status === "read") return { value: reading.value };
      if (reading.status === "changed") return null;
      throw new SearchStopped(`No se pudo leer ${sitioPrincipal.name}: ${reading.status}`);
    };

  /** Busca todo lo que falta. Falla si hay que dejarlo para después. Devuelve si quedó algo sin entender. */
  async function run(signal: AbortSignal) {
    const visit = createVisit(signal);
    let pending = await getPending();
    if (!file.get()) file.set({ animes: pending, result: null, isFinished: pending.length === 0 });
    /** Lo que ya se visitó. Nada se visita dos veces seguidas, diga lo que diga la API. */
    const seen = new Set<string>();
    let notUnderstood = 0;
    for (;;) {
      const next = pending.find((one) => !seen.has(fichaKey(one)));
      if (!next || signal.aborted) break;
      showProgress(pending, seen);
      const found = await emparejar(next, sitioPrincipal.id, { request, reader, visit });
      seen.add(fichaKey(next));
      if (!found) notUnderstood++;
      else if (!signal.aborted) onSearched(found.result);
      pending = await getPending();
    }
    if (signal.aborted) throw new SearchStopped("Se cerró la app o la sesión");
    // Si no se entendió ninguna, lo que cambió es el Sitio: no se sabe nada de ellas.
    if (notUnderstood === 0 || notUnderstood < seen.size) await finish();
    return notUnderstood > 0;
  }

  /** Muestra por dónde va, si es el paso de lo que ya seguía. */
  function showProgress(pending: FichaPorEmparejar[], seen: Set<string>) {
    const known = file.get();
    if (!known || known.isFinished) return;
    const isLeft = (one: FichaRef) =>
      !seen.has(fichaKey(one)) && pending.some((other) => isSameFicha(one, other));
    const total = known.animes.length;
    running = { status: "running", done: total - known.animes.filter(isLeft).length, total };
    changed();
  }

  /** Terminó el paso: cuenta cuáles usan ya el Sitio principal, los haya emparejado quien sea. */
  async function finish() {
    const known = file.get();
    if (!known || known.isFinished) return;
    const all = await readJson(await request(seguimientosPath), seguimientosSchema);
    // Lo que dejó de seguir mientras tanto ya no cuenta.
    const seguidos = known.animes.flatMap(
      (one) => all.find((seguimiento) => hasFicha(seguimiento, one)) ?? [],
    );
    const siguen = seguidos.filter(({ sitio }) => sitio !== sitioPrincipal.id);
    const result = {
      passed: seguidos.length - siguen.length,
      siguen: siguen.map(({ title }) => title),
    };
    running = null;
    file.set({ ...known, result: seguidos.length > 0 ? result : null, isFinished: true });
    changed();
  }

  /** Busca lo que falte, si no lo está haciendo ya. */
  async function check() {
    if (controller || isDisposed || isOffline) return;
    controller = new AbortController();
    try {
      const isIncomplete = await run(controller.signal);
      dueAt = isIncomplete ? Date.now() + revisionCheckMs : null;
    } catch (error) {
      if (!isDisposed) console.error("Se dejó de buscar Animes en el Sitio principal:", error);
      dueAt = Date.now() + revisionCheckMs;
    }
    controller = null;
    if (!running) return;
    running = null;
    changed();
  }

  const timer = setInterval(() => {
    if (dueAt !== null && dueAt <= Date.now()) check();
  }, revisionTickMs);

  return {
    getState,

    /** Busca lo que falte; por ejemplo, porque la Revisión trajo Episodios nuevos. */
    check: () => void check(),

    /** El Usuario ya leyó cómo terminó. */
    dismiss() {
      const known = file.get();
      if (!known?.result) return;
      file.set({ ...known, result: null });
      changed();
    },

    /** Empieza con la primera comprobación de la sesión, y sigue en cuanto vuelve la conexión. */
    sessionChecked({ offline }: Pick<SignedInSession, "offline">) {
      const isBack = isOffline && !offline;
      isOffline = offline;
      if (isBack && dueAt !== null) check();
    },

    /** Deja de buscar. Lo ya buscado lo tiene la API. */
    dispose() {
      isDisposed = true;
      clearInterval(timer);
      controller?.abort();
    },
  };
}
