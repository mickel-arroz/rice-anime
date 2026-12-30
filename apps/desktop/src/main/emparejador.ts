import {
  type EmparejamientoResult,
  type FichaPorEmparejar,
  type FichaRef,
  fichaKey,
  fichaPorEmparejar,
  hasFicha,
  isActivo,
  isSameFicha,
  porEmparejarPath,
  porEmparejar as porEmparejarSchema,
  revisionCheckMs,
  revisionPauseMs,
  revisionTickMs,
  type Seguimiento,
  type Sitio,
  type SitioId,
  type VistoEnIndice,
  vistosPorEmparejarPath,
} from "@rice-anime/shared";
import { z } from "zod";
import type { PasoState } from "../shared/emparejador.ts";
import { whyCaido } from "../shared/sin-sitio.ts";
import { noDisponible, type SitioReading, type SitiosState } from "../shared/sitios.ts";
import { readJson } from "./api-client.ts";
import { emparejar, type LectorDeFichas, type Visitar } from "./emparejar.ts";
import { createJsonFile } from "./json-file.ts";
import type { Session, SignedInSession } from "./session.ts";
import type { ConActivos } from "./sitios/activos.ts";
import type { ReadOptions } from "./sitios/browser.ts";
import type { Sitios } from "./sitios/sitios.ts";
import { sleep } from "./sleep.ts";

export interface EmparejadorOptions extends Pick<Session, "request">, ConActivos {
  reader: LectorDeFichas & Pick<Sitios, "readInicio">;
  /** Los que sigue ahora, según la API. Falla si no se pudo saber. */
  getSeguidos(): Promise<Seguimiento[]>;
  /** Los que sigue según lo último que se supo, sin preguntar otra vez. `null` si no se sabe. */
  getConocidos(): Promise<ConFichas[] | null>;
  /** Sus Vistos según lo último que se supo. `null` si no se sabe. */
  getVistos(): Promise<ConFichas[] | null>;
  /** La Revisión está leyendo los Sitios: mientras, espera. */
  isBusy(): boolean;
  /** Cómo está cada Sitio. Si no se puede leer, lo que falta queda para después. */
  getSitios(): SitiosState;
  /** Lo que se sabe del paso, en esta PC. */
  file: string;
  /** La API ya sabe cómo quedó una Ficha. */
  onSearched(result: EmparejamientoResult): void;
  /**
   * Se terminó, o se dejó, de buscar los que se quedaron sin Sitio, y la API ya sabe cómo quedó alguno. Una vez por
   * todos: sus Vistos pueden ser muchos.
   */
  onSearchedSinSitio(): void;
  onChange(state: PasoState): void;
}

/** Un Anime que se sigue, o uno de los Vistos. */
type ConFichas = Pick<Seguimiento | VistoEnIndice, "fichas">;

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

/** Una búsqueda de los que se quedaron sin Sitio. */
interface SearchSinSitio {
  signal: AbortSignal;
  /** Las que fallan ellas solas. */
  failed: Set<string>;
  /** La API ya sabe cómo quedó una. */
  onFound(result: EmparejamientoResult): void;
}

/** Por qué se dejó de buscar antes de terminar. */
class SearchStopped extends Error {
  override name = "SearchStopped";
}

/** Ya no hace falta buscar ese Anime: volvió un Sitio que lo tiene. */
class NotNeeded extends Error {
  override name = "NotNeeded";
}

/**
 * Busca en el Sitio principal, que es el primero de los activos, los Animes que el Usuario sigue desde otro, uno
 * a uno y con las pausas de la Revisión, y propone emparejarlos: si está claro lo decide la API. Ella recuerda lo
 * ya buscado, por cualquier Usuario, así que una búsqueda interrumpida sigue donde quedó. En los demás solo
 * busca lo que se quedó sin ninguno, porque cayeron los suyos o se apagaron; de esos, también sus Vistos.
 */
export function createEmparejador(options: EmparejadorOptions) {
  const {
    request,
    reader,
    getSeguidos,
    getConocidos,
    getVistos,
    isBusy,
    getSitios,
    onSearched,
    onSearchedSinSitio,
    onChange,
    getActivos,
  } = options;
  const file = createJsonFile(options.file, paso, null);

  let running: Extract<PasoState, { status: "running" }> | null = null;
  let controller: AbortController | null = null;
  let isDisposed = false;
  let isOffline = true;
  /** Desde cuándo se puede buscar otra vez. `null` es que no hace falta. */
  let dueAt: number | null = 0;
  /** Se pidió mientras buscaba: lo que falta pudo cambiar. */
  let isAskedAgain = false;
  /** Se dejaron Vistos sin buscar para mirar antes lo que se pidió. */
  let isCut = false;
  /** Las que fallaron ellas solas, y en qué Sitio. No se repiten hasta la siguiente Revisión. */
  let failed: ReadonlySet<string> = new Set();

  function getState(): PasoState {
    const result = file.get()?.result;
    return result ? { status: "finished", ...result } : running;
  }
  const changed = () => {
    if (!isDisposed) onChange(getState());
  };

  /** Lo que sigue y falta buscar en ese Sitio. */
  const getPending = async (sitio: SitioId, pathOf = porEmparejarPath) =>
    readJson(await request(pathOf(sitio)), porEmparejarSchema);
  /** Una búsqueda: qué Ficha, y en qué Sitio. */
  const searchKey = (ficha: FichaRef, sitio: SitioId) => `${fichaKey(ficha)} en ${sitio}`;

  const whyUnavailable = (id: SitioId) => noDisponible(getSitios()[id]);
  const isCaido = (sitio: Sitio) => whyCaido(sitio, getSitios()) !== null;
  /** Tiene una Ficha en un Sitio que no está caído. Si a ese solo le falta la verificación, también vale. */
  const hasSitio = ({ fichas }: ConFichas) =>
    getActivos().some(
      (sitio) => fichas.some((ficha) => ficha.sitio === sitio.id) && !isCaido(sitio),
    );

  /** Alguno de esos se quedó sin ningún Sitio porque se apagaron los suyos. */
  const hasApagados = async (getThem: () => Promise<ConFichas[] | null>) => {
    const activos = getActivos();
    const them = (await getThem()) ?? [];
    return them.some(({ fichas }) => !fichas.some(({ sitio }) => isActivo(activos, sitio)));
  };
  /** Qué Sitios se usan y cómo está cada uno, para saber qué cambió. */
  const describe = () => {
    const activos = getActivos();
    return {
      ids: activos.map(({ id }) => id).join(),
      estados: activos.map(({ id }) => `${id}: ${whyUnavailable(id)}`).join(),
    };
  };
  let last = describe();

  /** Visita ese Sitio cuando le toca. Falla si hay que dejarlo para después. */
  function createVisit({ id, name }: Sitio, signal: AbortSignal): Visitar {
    const visit = async <T>(read: (options: ReadOptions) => Promise<SitioReading<T>>) => {
      await sleep(revisionPauseMs, signal);
      while (isBusy() && !signal.aborted) await sleep(revisionTickMs, signal);
      if (signal.aborted) throw new SearchStopped("Se cerró la app o la sesión");
      // La lista de activos puede cambiar mientras busca.
      if (!isActivo(getActivos(), id)) throw new SearchStopped(`${name} ya no se usa`);
      if (whyUnavailable(id)) throw new SearchStopped(`${name} no está disponible`);
      // Nadie lo pidió ahora: no le pide la verificación al Usuario.
      return read({ signal, whenAsked: "probe" });
    };
    return async (read) => {
      const reading = await visit(read);
      if (reading.status === "read") return { value: reading.value };
      if (reading.status === "changed") return null;
      const inicio =
        reading.status === "unresponsive" &&
        (await visit((options) => reader.readInicio(id, options)));
      // Falla esa página, y no el Sitio.
      if (inicio && inicio.status === "read") return null;
      throw new SearchStopped(`No se pudo leer ${name}: ${reading.status}`);
    };
  }

  /**
   * Busca todo lo que falta. Las que fallan ellas solas las añade a `failed`. Falla si hay que dejarlo para
   * después.
   */
  async function run(signal: AbortSignal, failed: Set<string>) {
    const [principal, ...siguientes] = getActivos();
    if (!principal) return;
    let stopped: SearchStopped | null = null;
    /** Que falle un Sitio no impide buscar en el que va después. */
    const attempt = async (search: Promise<void>) => {
      try {
        await search;
      } catch (error) {
        if (!(error instanceof SearchStopped) || signal.aborted) throw error;
        stopped = error;
      }
    };
    await attempt(searchPrincipal(principal, signal, failed));
    let isAnySearched = false;
    const search: SearchSinSitio = {
      ...{ signal, failed },
      onFound: () => {
        isAnySearched = true;
      },
    };
    try {
      for (const sitio of siguientes) await attempt(searchSeguidosSinSitio(sitio, search));
      for (const sitio of [principal, ...siguientes])
        await attempt(searchVistosSinSitio(sitio, search));
    } finally {
      if (isAnySearched && !signal.aborted) onSearchedSinSitio();
    }
    if (stopped) throw stopped;
  }

  /** Lo que se sigue y se quedó sin ninguno: los suyos cayeron o se apagaron. */
  async function searchSeguidosSinSitio(sitio: Sitio, search: SearchSinSitio) {
    // Lo normal: así no se pregunta nada a la API.
    if (whyUnavailable(sitio.id)) return;
    if (!getActivos().some(isCaido) && !(await hasApagados(getConocidos))) return;
    const sinSitio = (await getSeguidos()).filter((seguido) => !hasSitio(seguido));
    if (sinSitio.length === 0) return;
    await searchSinSitio(sitio, sinSitio, await getPending(sitio.id), {
      ...search,
      onFound(result) {
        search.onFound(result);
        onSearched(result);
      },
    });
  }

  /** Los Vistos que se quedaron sin ninguno. Los demás no se buscan: ya no hay nada que bajar de ellos. */
  async function searchVistosSinSitio(sitio: Sitio, search: SearchSinSitio) {
    if (whyUnavailable(sitio.id)) return;
    const sinSitio = ((await getVistos()) ?? []).filter((visto) => !hasSitio(visto));
    if (sinSitio.length === 0) return;
    const pending = await getPending(sitio.id, vistosPorEmparejarPath);
    // De uno en uno: pueden ser muchos, y lo que se sigue va antes.
    for (const one of pending) {
      if (isAskedAgain) {
        isCut = true;
        return;
      }
      await searchSinSitio(sitio, sinSitio, [one], search);
    }
  }

  /** Busca esos en un Sitio. */
  async function searchSinSitio(
    sitio: Sitio,
    sinSitio: ConFichas[],
    pending: FichaPorEmparejar[],
    { signal, failed, onFound }: SearchSinSitio,
  ) {
    const visit = createVisit(sitio, signal);
    for (const one of pending) {
      const suyo = sinSitio.find((other) => hasFicha(other, one));
      // Pudo volver el suyo mientras tanto.
      if (!suyo || hasSitio(suyo) || failed.has(searchKey(one, sitio.id))) continue;
      const visitar: Visitar = (read) =>
        visit((options) => {
          if (hasSitio(suyo)) throw new NotNeeded(`Ya se puede leer ${fichaKey(one)}`);
          return read(options);
        });
      const search = emparejar(one, sitio.id, { request, reader, visit: visitar });
      const found = await search.catch((error: unknown) => {
        if (error instanceof NotNeeded) return "not-needed" as const;
        throw error;
      });
      if (signal.aborted) throw new SearchStopped("Se cerró la app o la sesión");
      if (found === "not-needed") continue;
      if (found) onFound(found.result);
      else failed.add(searchKey(one, sitio.id));
    }
  }

  /** Busca en el Sitio principal todo lo que falta. */
  async function searchPrincipal(principal: Sitio, signal: AbortSignal, failed: Set<string>) {
    const { id } = principal;
    const visit = createVisit(principal, signal);
    let pending = await getPending(id);
    if (!file.get()) file.set({ animes: pending, result: null, isFinished: pending.length === 0 });
    /** Lo que ya se visitó. Nada se visita dos veces seguidas, diga lo que diga la API. */
    const seen = new Set(failed);
    const keyOf = (ficha: FichaRef) => searchKey(ficha, id);
    let searched = 0;
    for (;;) {
      const next = pending.find((one) => !seen.has(keyOf(one)));
      if (!next || signal.aborted) break;
      showProgress(pending, (one) => seen.has(keyOf(one)));
      const found = await emparejar(next, id, { request, reader, visit });
      seen.add(keyOf(next));
      if (found) searched++;
      else failed.add(keyOf(next));
      if (found && !signal.aborted) onSearched(found.result);
      pending = await getPending(id);
    }
    if (signal.aborted) throw new SearchStopped("Se cerró la app o la sesión");
    // Si no se pudo buscar ninguna, no se sabe nada de ellas: el paso no terminó.
    if (searched > 0 || pending.length === 0) await finish(id);
  }

  /** Muestra por dónde va, si es el paso de lo que ya seguía. */
  function showProgress(pending: FichaPorEmparejar[], isSeen: (ficha: FichaRef) => boolean) {
    const known = file.get();
    if (!known || known.isFinished) return;
    const isLeft = (one: FichaRef) =>
      !isSeen(one) && pending.some((other) => isSameFicha(one, other));
    const total = known.animes.length;
    running = { status: "running", done: total - known.animes.filter(isLeft).length, total };
    changed();
  }

  /** Terminó el paso: cuenta cuáles usan ya el Sitio principal, los haya emparejado quien sea. */
  async function finish(principal: SitioId) {
    const known = file.get();
    if (!known || known.isFinished) return;
    const all = await getSeguidos();
    // Lo que dejó de seguir mientras tanto ya no cuenta.
    const seguidos = known.animes.flatMap(
      (one) => all.find((seguimiento) => hasFicha(seguimiento, one)) ?? [],
    );
    const siguen = seguidos.filter(({ sitio }) => sitio !== principal);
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
    isCut = false;
    const before = failed;
    const after = new Set(before);
    failed = after;
    try {
      await run(controller.signal, after);
      dueAt = isAskedAgain ? Date.now() : null;
    } catch (error) {
      if (!isDisposed) console.error("Se dejó de buscar Animes en otro Sitio:", error);
      dueAt = isCut ? Date.now() : Date.now() + revisionCheckMs;
      // Pudieron fallar por lo mismo que lo detuvo.
      if (failed === after) failed = before;
    }
    controller = null;
    if (!running) return;
    running = null;
    changed();
  }

  /** Cambió cómo está alguno: solo hace falta buscar si queda otro caído, o Animes de uno apagado. */
  async function checkIfNeeded() {
    if (
      getActivos().some(isCaido) ||
      (await hasApagados(getConocidos)) ||
      (await hasApagados(getVistos))
    )
      await check();
  }

  const timer = setInterval(() => {
    // Mientras busca no se pide otra vez: eso es solo si algo cambió.
    if (!controller && dueAt !== null && dueAt <= Date.now()) check();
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

    /**
     * Cambió cómo está algún Sitio, o cuáles se usan. Con uno caído o apagado, puede haber Animes que buscar en
     * los demás.
     */
    sitiosChanged() {
      const before = last;
      last = describe();
      if (last.ids !== before.ids) return void check();
      if (last.estados !== before.estados) void checkIfNeeded();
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
