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
  type Seguimiento,
  sitioPrincipal,
} from "@rice-anime/shared";
import { z } from "zod";
import type { PasoState } from "../shared/emparejador.ts";
import type { SitioReading } from "../shared/sitios.ts";
import { readJson } from "./api-client.ts";
import { emparejar, type LectorDeFichas, type Visitar } from "./emparejar.ts";
import { createJsonFile } from "./json-file.ts";
import type { Session, SignedInSession } from "./session.ts";
import type { ReadOptions } from "./sitios/browser.ts";
import type { Sitios } from "./sitios/sitios.ts";
import { sleep } from "./sleep.ts";

export interface EmparejadorOptions extends Pick<Session, "request"> {
  reader: LectorDeFichas & Pick<Sitios, "readInicio">;
  /** Los que sigue ahora, según la API. Falla si no se pudo saber. */
  getSeguidos(): Promise<Seguimiento[]>;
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
  const { request, reader, getSeguidos, isBusy, isAvailable, onSearched, onChange } = options;
  const file = createJsonFile(options.file, paso, null);

  let running: Extract<PasoState, { status: "running" }> | null = null;
  let controller: AbortController | null = null;
  let isDisposed = false;
  let isOffline = true;
  /** Desde cuándo se puede buscar otra vez. `null` es que no hace falta. */
  let dueAt: number | null = 0;
  /** Se pidió mientras buscaba: lo que falta pudo cambiar. */
  let isAskedAgain = false;
  /** Las que fallaron ellas solas. No se repiten hasta la siguiente Revisión. */
  let failed: ReadonlySet<string> = new Set();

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
  function createVisit(signal: AbortSignal): Visitar {
    const visit = async <T>(read: (options: ReadOptions) => Promise<SitioReading<T>>) => {
      await sleep(revisionPauseMs, signal);
      while (isBusy() && !signal.aborted) await sleep(revisionTickMs, signal);
      if (signal.aborted) throw new SearchStopped("Se cerró la app o la sesión");
      if (!isAvailable()) throw new SearchStopped(`${sitioPrincipal.name} no está disponible`);
      // Nadie lo pidió ahora: no le pide la verificación al Usuario.
      return read({ signal, whenAsked: "probe" });
    };
    return async (read) => {
      const reading = await visit(read);
      if (reading.status === "read") return { value: reading.value };
      if (reading.status === "changed") return null;
      const inicio =
        reading.status === "unresponsive" &&
        (await visit((options) => reader.readInicio(sitioPrincipal.id, options)));
      // Falla esa página, y no el Sitio.
      if (inicio && inicio.status === "read") return null;
      throw new SearchStopped(`No se pudo leer ${sitioPrincipal.name}: ${reading.status}`);
    };
  }

  /**
   * Busca todo lo que falta. Las que fallan ellas solas las añade a `failed`. Falla si hay que dejarlo para
   * después.
   */
  async function run(signal: AbortSignal, failed: Set<string>) {
    const visit = createVisit(signal);
    let pending = await getPending();
    if (!file.get()) file.set({ animes: pending, result: null, isFinished: pending.length === 0 });
    /** Lo que ya se visitó. Nada se visita dos veces seguidas, diga lo que diga la API. */
    const seen = new Set(failed);
    let searched = 0;
    for (;;) {
      const next = pending.find((one) => !seen.has(fichaKey(one)));
      if (!next || signal.aborted) break;
      showProgress(pending, seen);
      const found = await emparejar(next, sitioPrincipal.id, { request, reader, visit });
      seen.add(fichaKey(next));
      if (found) searched++;
      else failed.add(fichaKey(next));
      if (found && !signal.aborted) onSearched(found.result);
      pending = await getPending();
    }
    if (signal.aborted) throw new SearchStopped("Se cerró la app o la sesión");
    // Si no se pudo buscar ninguna, no se sabe nada de ellas: el paso no terminó.
    if (searched > 0 || pending.length === 0) await finish();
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
    const all = await getSeguidos();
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

  /** Busca lo que falte. Si ya lo está haciendo, vuelve a mirar al terminar. */
  async function check() {
    if (isDisposed || isOffline) return;
    if (controller) {
      isAskedAgain = true;
      return;
    }
    controller = new AbortController();
    isAskedAgain = false;
    const before = failed;
    const after = new Set(before);
    failed = after;
    try {
      await run(controller.signal, after);
      dueAt = isAskedAgain ? Date.now() : null;
    } catch (error) {
      if (!isDisposed) console.error("Se dejó de buscar Animes en el Sitio principal:", error);
      dueAt = Date.now() + revisionCheckMs;
      // Pudieron fallar por lo mismo que lo detuvo.
      if (failed === after) failed = before;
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

    /** Busca lo que falte; por ejemplo, porque el Usuario sigue otro Anime. */
    check: () => void check(),

    /** Se completó una Revisión, aquí o en otro Dispositivo: puede haber Animes sin buscar, o con otro Episodio. */
    revisionCompleted() {
      failed = new Set();
      check();
    },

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
