import { basename, dirname } from "node:path";
import {
  type AnimeEnCola,
  animeDescargas,
  animeDescargasPath,
  episodioGraceMs,
  type FichaRef,
  type FichasDeAnime,
  faltanPath,
  faltanRequest,
  fichaKey,
  fichaRef,
  hasFicha,
  type Seguimiento,
  type SitioId,
  type SolicitudKind,
  solicitud,
  solicitudesPath,
  sueltosPath,
  sueltosRequest,
} from "@rice-anime/shared";
import {
  type DescargaEnCurso,
  type DescargasState,
  type EpisodioApartado,
  type EpisodioDescarga,
  type EpisodioRef,
  type Fallo,
  isEnColaOf,
  keyOf,
  noDescargas,
  pendientesEnEstaPc,
  ultimasDe,
} from "../../shared/descargas.ts";
import type { AnimeConTitulo } from "../../shared/sitios.ts";
import type { Validacion } from "../../shared/validar.ts";
import { json, readJson } from "../api-client.ts";
import type { Session, SignedInSession } from "../session.ts";
import type { GetActivos } from "../sitios/activos.ts";
import { type AnimeConocido, createAnimes } from "./animes.ts";
import type { BuscarVideos } from "./buscar-videos.ts";
import { createCola, filterEpisodios, withoutEpisodios } from "./cola.ts";
import type { Comprobar } from "./comprobacion.ts";
import type { Descargar } from "./descargar.ts";
import type { FindFicha } from "./episodio-en-sitios.ts";
import { createGestor, type Esperas, type NoticedCause } from "./gestor.ts";
import type { EpisodioPorBajar } from "./intento.ts";
import type { Operacion } from "./operacion.ts";
import { createPausa } from "./pausa.ts";
import { createRegistro } from "./registro.ts";

export interface DescargasOptions extends Pick<Session, "request"> {
  /** Espera a que lo leído de una Ficha esté en el Catálogo. Rechaza si no se pudo. */
  ensureSaved(ficha: FichaRef): Promise<void>;
  descargar: Descargar;
  findFicha: FindFicha;
  getActivos: GetActivos;
  /** El Usuario sigue ese Anime, y desde ese Episodio o uno anterior. Cuenta también uno que acaba de terminar. */
  isQuerido(episodio: EpisodioRef): boolean;
  /** Esas Fichas son del mismo Anime: usan la carpeta que ya tuviera cualquiera. */
  /** Devuelve si alguna usa ahora la carpeta de otra. */
  shareCarpeta(fichas: FichaRef[]): boolean;
  /** Esa Ficha ya no es del Anime de las demás: deja de usar su carpeta. */
  releaseCarpeta(quitada: FichaRef, siguen: FichaRef[]): void;
  /** Los videos de ese Anime están en esa carpeta: lo siguiente que baje irá a ella. */
  adoptCarpeta(fichas: FichaRef[], folder: string): void;
  comprobar: Comprobar;
  buscarVideos: BuscarVideos;
  esperas?: Esperas;
  /** Donde se guarda el registro de este Usuario. */
  registroFile: string;
  /** Donde se guarda lo que le toca. */
  colaFile: string;
  /** Donde se guarda qué puso en pausa, y qué pidió descargar ahora. */
  pausaFile: string;
  /** Un Episodio se bajó bien. */
  notifyDownloaded(episodio: EpisodioDescarga): void;
  /** Falló en todos sus intentos. */
  notifyFailed(episodio: EpisodioDescarga, fallo: Fallo): void;
  /** Para seguir, el Usuario tiene que elegir la Ficha de su Anime. Se avisa una vez por Anime. */
  notifyChoose(episodio: EpisodioApartado): void;
  /** La cola quedó parada. */
  notifyWaiting(cause: NoticedCause): void;
  onChange(state: DescargasState): void;
  /** Cuánto lleva la que está bajando. */
  onProgress(current: DescargaEnCurso): void;
}

export type Descargas = ReturnType<typeof createDescargas>;

/** Las Descargas de un Usuario en esta PC: baja sola lo que le toca, y lo registra en la API. */
export function createDescargas(options: DescargasOptions) {
  const { request, descargar, comprobar, esperas, registroFile, colaFile, onChange } = options;
  const animes = createAnimes();
  const pausa = createPausa({ file: options.pausaFile, keyOf: animes.keyOf });
  const cola = createCola({
    file: colaFile,
    request,
    onChange: (state) => {
      learn(state.cola ?? []);
      // Lo que salió de la Cola y vuelve no sigue en pausa. Con la guardada no se sabe si salió.
      if (state.cola && state.syncedAt && !state.failed) {
        const tocan = new Set(
          [...state.cola, ...getUltima()].flatMap(toEpisodios).map(animes.keyOf),
        );
        pausa.keepOnly((one) => tocan.has(animes.keyOf(one)));
      }
      updateQueue();
      emit();
    },
  });
  const registro = createRegistro({
    file: registroFile,
    request,
    animes,
    onSent: (episodios) =>
      cola.remove(
        episodios.flatMap((episodio) =>
          animes.fichasOf(episodio).map((ficha) => ({ ...episodio, ...ficha })),
        ),
      ),
  });
  const gestor = createGestor({
    descargar,
    findFicha: options.findFicha,
    esperas,
    onChange() {
      // Terminó, o hay que buscar el video otra vez: ya no se protege.
      if (isUltima && getUltima().length === 0) updateQueue();
      emit();
    },
    onApart({ cause, porElegir: _, ...episodio }) {
      if (cause.name === "sin-sitio") buscadoCon.set(keyOf(episodio), describeFichas(episodio));
      const key = fichaKey(animes.fichasOf(episodio)[0] ?? episodio);
      if (cause.name !== "choose" || askedToChoose.has(key)) return;
      askedToChoose.add(key);
      options.notifyChoose({ ...episodio, cause });
    },
    onProgress: options.onProgress,
    onWaiting: options.notifyWaiting,
    onFinished: (episodio, final, { startedAt, attempts }) => {
      pausa.forget(episodio);
      // Su carpeta pudo crearse ahora, y el video, salir de otra de sus Fichas.
      options.shareCarpeta(animes.fichasOf(episodio));
      const comun = {
        ...{ ...episodio, attempts, startedAt: startedAt.toISOString() },
        finishedAt: new Date().toISOString(),
      };
      if (final.status === "completed") {
        const { desde, ...saved } = final;
        // Queda a nombre de la Ficha de la que salió, que puede ser otra de su Anime.
        const from = desde ?? { videoServer: null };
        registro.add({ ...comun, ...saved, ...from, alreadyOnDisk: desde === null });
        // Una carpeta que ya tenía cien Episodios no puede dar cien avisos.
        if (desde) options.notifyDownloaded(episodio);
      } else registro.add({ ...comun, ...final });
      if (final.status === "failed") {
        options.notifyFailed(episodio, final.fallo);
        // Pudo fallar por lo que hay ahora en la carpeta: el archivo de una anterior quizá ya no está.
        check(episodio);
      }
    },
  });
  /** Los Animes de los que ya se avisó que hay que elegir su Ficha. */
  const askedToChoose = new Set<string>();
  /** Las Fichas que tenía el Anime de cada Episodio que se quedó sin Sitio: con otra, se vuelve a probar. */
  const buscadoCon = new Map<string, string>();
  const describeFichas = (ficha: FichaRef) => animes.fichasOf(ficha).map(fichaKey).join();
  /** Los Sitios que no están caídos, según lo último que se dijo. */
  let disponibles: readonly SitioId[] | null = null;
  /** Las del último aviso. */
  let emitted = registro.getTerminadas();
  /** Las Fichas de las que se ve, o ya se vio, lo que registró la API: si se pudo. */
  const restored = new Map<string, Promise<boolean>>();
  let isDisposed = false;
  /** Las veces que se leyó el disco: el número de cada lectura. */
  let readings = 0;
  /** Se están comprobando los videos de todos los Animes. */
  let isCheckingAll = false;
  /** Se pidió otra vez mientras tanto. */
  let isCheckAllPending = false;

  /** Se queda con qué Fichas son el mismo Anime. Devuelve si cambió algo. */
  function learn(conocidos: AnimeConocido[]) {
    if (!animes.learn(conocidos)) return false;
    registro.animesChanged();
    for (const fichas of animes.getEmparejados()) {
      // Sus videos se buscaron antes de saberse cuál era su carpeta.
      if (options.shareCarpeta(fichas)) check(fichas[0]);
    }
    for (const { quitada, siguen } of animes.getQuitadas()) {
      const [ficha] = siguen;
      // Sus archivos están en la carpeta del Anime, que quizá solo se conoce por ella.
      if (ficha && registro.hasFrom(quitada, ficha)) options.shareCarpeta([...siguen, quitada]);
      options.releaseCarpeta(quitada, siguen);
    }
    return true;
  }

  const isSame = (a: EpisodioRef, b: EpisodioRef) => animes.keyOf(a) === animes.keyOf(b);

  /** Lo que tocaba la última vez que se miró. */
  let tocaba: AnimeEnCola[] = [];
  /** La que está en curso ya no está en la Cola, y sigue de todos modos. */
  let isUltima = false;
  /**
   * La que ya estaba bajando de un Sitio que se apagó, si la Cola dejó de traerla solo por eso: termina. No si el
   * Usuario ya no la quiere, ni si tiene que volver a buscar el video.
   */
  function getUltima(): AnimeEnCola[] {
    const current = gestor.getCurrent();
    const desde = gestor.getDesde();
    if (!current || !desde || options.getActivos().some(({ id }) => id === desde)) return [];
    const isIt = (one: EpisodioRef) => isSame(one, current);
    if (filterEpisodios(cola.getState().cola ?? [], isIt).length > 0) return [];
    const isQuerido = cola.isDownloading() && options.isQuerido(current);
    return filterEpisodios(tocaba, (one) => isIt(one) && (one.isRequested || isQuerido));
  }

  /** Lo que toca y todavía no terminó, con lo de "Descargar ahora" delante. */
  const pending = () => {
    const todo = [...getUltima(), ...(cola.getState().cola ?? [])];
    return pausa.sort(withoutEpisodios(todo, registro.isUnsent));
  };

  /** Hasta que se pueda bajar el siguiente de los que acaban de publicarse. */
  let untilReady: NodeJS.Timeout | undefined;
  /**
   * Sin los que acaban de publicarse, que ya se ven en la cola. Cuando le toque a alguno, sigue sola. El que se
   * pidió descargar ahora no espera.
   */
  function onlyReady(cola: AnimeEnCola[], current: DescargaEnCurso | null) {
    const waits: number[] = [];
    const ready = filterEpisodios(cola, ({ readyAt, ...episodio }) => {
      const left = readyAt === null ? 0 : Date.parse(readyAt) - Date.now();
      if (left <= 0 || (current && isSame(episodio, current))) return true;
      if (pausa.isPrimero(episodio)) return true;
      waits.push(left);
      return false;
    });
    clearTimeout(untilReady);
    if (waits.length > 0) {
      const next = () => {
        updateQueue();
        emit();
      };
      // Con el reloj de esta PC atrasado sería más: la API ya dirá que se puede.
      untilReady = setTimeout(next, Math.min(...waits, episodioGraceMs));
    }
    return ready;
  }

  /** Ese Episodio de la Cola. No uno que está aparte: sin lo que espera no puede bajar. */
  const findPending = (episodio: EpisodioRef) => {
    if (gestor.getApartados().some((one) => isSame(one, episodio))) return undefined;
    return pending()
      .flatMap(toEpisodios)
      .find((one) => isSame(one, episodio));
  };

  function updateQueue() {
    const current = gestor.getCurrent();
    // La que está bajando sigue, aunque ahora toque desde otra Ficha: es el mismo Episodio.
    const keepCurrent = (one: EpisodioPorBajar): EpisodioPorBajar =>
      current && isSame(one, current) ? { ...one, sitio: current.sitio, slug: current.slug } : one;
    tocaba = pending();
    isUltima = getUltima().length > 0;
    const queue = onlyReady(tocaba, current).flatMap(toEpisodios).map(keepCurrent);
    gestor.setQueue(queue, queue.filter(pausa.isPausado));
    // La Ficha que faltaba elegir pudo elegirse en otro Dispositivo, o aparecer en otro Sitio.
    gestor.retryApartados((one) =>
      one.cause.name === "sin-sitio"
        ? buscadoCon.get(keyOf(one)) !== describeFichas(one)
        : animes.fichasOf(one).some(({ sitio }) => sitio === one.porElegir),
    );
  }

  function getState(): DescargasState {
    const current = gestor.getCurrent();
    const isCurrent = (episodio: EpisodioRef) => current !== null && isSame(episodio, current);
    const aparte = gestor.getApartados();
    const apart = new Set(aparte.map(animes.keyOf));
    const apartados: EpisodioApartado[] = [];
    const sinSitio: EpisodioDescarga[] = [];
    for (const { cause, enPrincipal, porElegir: _, ...episodio } of aparte) {
      if (cause.name === "sin-sitio") sinSitio.push(episodio);
      else apartados.push({ ...episodio, cause, enPrincipal });
    }
    const state = cola.getState();
    const left = withoutEpisodios(
      pending(),
      (episodio) => isCurrent(episodio) || apart.has(animes.keyOf(episodio)),
    );
    const enCola = left.flatMap(toEpisodios);
    const queued = new Set(enCola.map(animes.keyOf));
    /** No volvió a la cola. */
    const isStill = (episodio: EpisodioRef) =>
      !isCurrent(episodio) &&
      !apart.has(animes.keyOf(episodio)) &&
      !queued.has(animes.keyOf(episodio));
    const terminadas = registro.getTerminadas();
    return {
      ...state,
      cola: state.cola && left,
      isTodoEnPausa: pausa.isTodo(),
      pausados: enCola
        .filter(pausa.isPausado)
        .map(({ sitio, slug, number }) => ({ sitio, slug, number })),
      ...{ apartados, sinSitio },
      pedidos: pending().flatMap(({ sitio, slug, episodios }) =>
        episodios.flatMap(({ number, isRequested }) =>
          isRequested ? { sitio, slug, number } : [],
        ),
      ),
      emparejados: animes.getEmparejados(),
      current,
      terminadas: terminadas.filter(isStill),
      ultimas: ultimasDe(terminadas),
    };
  }

  function emit() {
    if (isDisposed) return;
    emitted = registro.getTerminadas();
    onChange(getState());
  }

  /** Comprueba que los archivos de las exitosas, o solo las de un Anime, sigan en su sitio. */
  async function check(ficha?: FichaRef, deOperacion: Operacion = {}) {
    let operacion = deOperacion;
    let last = readings;
    for (const { anime, exitosas } of registro.getExitosas(ficha)) {
      if (isDisposed) return;
      // Otro miró el disco mientras tanto, y quizá la Carpeta raíz ya no es la misma.
      if (readings !== last) operacion = {};
      const reading = ++readings;
      last = reading;
      const vistos = await comprobar(
        anime,
        exitosas.map(({ path, number, sizeBytes }) => ({
          number,
          folder: path && basename(dirname(path)),
          name: path && basename(path),
          sizeBytes,
        })),
        operacion,
      );
      // Sin la Carpeta raíz, tampoco se sabrá nada de los demás.
      if (!vistos) break;
      registro.setVistos(exitosas, vistos, reading);
    }
    if (registro.getTerminadas() !== emitted) emit();
  }

  /** Comprueba los de todos. Una pasada a la vez: las que se pidan mientras tanto son una sola más, al terminar. */
  async function checkAll() {
    isCheckAllPending = true;
    if (isCheckingAll) return;
    isCheckingAll = true;
    try {
      while (isCheckAllPending) {
        isCheckAllPending = false;
        await check();
      }
    } finally {
      isCheckingAll = false;
    }
  }

  /**
   * Pide a la API lo que registró de un Anime, por si aquí se perdió algo, y después hace `onRestored`: `hasMore`
   * dice si faltaba algo. Devuelve si se sabe. Solo la primera vez que sale bien.
   */
  function restore(
    anime: AnimeConTitulo,
    onRestored: (hasMore: boolean) => Promise<void>,
  ): Promise<boolean> {
    const key = fichaKey(anime);
    const known = restored.get(key);
    if (known) return known;
    const reading = readRegistradas(anime, onRestored);
    restored.set(key, reading);
    return reading;
  }

  async function readRegistradas(
    anime: AnimeConTitulo,
    onRestored: (hasMore: boolean) => Promise<void>,
  ) {
    let hasMore: boolean;
    const key = fichaKey(anime);
    try {
      const response = await request(animeDescargasPath(anime));
      const registradas = await readJson(response, animeDescargas);
      if (isDisposed) return false;
      hasMore = registro.restore(anime, registradas);
    } catch (error) {
      // Se vuelve a intentar la próxima vez que se abra.
      restored.delete(key);
      console.error(`No se pudo comprobar el registro de ${key}:`, error);
      return false;
    }
    await onRestored(hasMore);
    return true;
  }

  /**
   * Antes de pedir Episodios que quizá nunca se pidieron: la API solo acepta los que conoce, y tiene que saber
   * cómo terminó lo de antes. Devuelve si la Ficha está en el Catálogo.
   */
  async function prepare(ficha: FichaRef) {
    const [isSaved] = await Promise.all([
      options.ensureSaved(ficha).then(
        () => true,
        () => false,
      ),
      registro.flush(),
    ]);
    return isSaved;
  }

  /** Pide algo a mano a la API, y vuelve a ver qué toca. Devuelve si se pudo pedir. */
  async function post(path: string, wanted: object) {
    const response = await request(path, json("POST", wanted)).catch(() => null);
    // Aunque la rechace: puede que lo que se ve aquí ya no sea así.
    await cola.reload();
    return response?.ok ?? false;
  }

  return {
    getState,

    /** Lo que se sabe de otros Animes, que pueden no estar en la cola. */
    learn(conocidos: AnimeConocido[]) {
      const hasChanged = learn(conocidos);
      // Pudo dejar de seguir el Anime de la que estaba terminando.
      if (!hasChanged && !(isUltima && getUltima().length === 0)) return;
      updateQueue();
      emit();
    },

    /** Dónde quedó el video de un Episodio que bajó, o `null` si no se sabe. */
    pathOf: (episodio: EpisodioRef) =>
      registro.getTerminadas().find((one) => isSame(one, episodio))?.exitosa?.path ?? null,

    /** Todas las Fichas de su Anime, según lo último que se supo. */
    fichasOf: animes.fichasOf,

    /** Se completó una Revisión: lo que espera al Usuario puede haber salido ya en el Sitio principal. */
    retryApartados: () => gestor.retryApartados(),

    /** Esos son los Sitios que no están caídos. Si hay alguno más, sigue lo que se había quedado sin ninguno. */
    sitiosChanged(ahora: readonly SitioId[]) {
      const antes = disponibles;
      disponibles = ahora;
      if (antes && ahora.every((id) => antes.includes(id))) return;
      gestor.retryApartados(({ cause }) => cause.name === "sin-sitio");
    },

    /** El Usuario dijo cuál es la Ficha de ese Anime: sigue lo que esperaba por eso. */
    fichaChosen(ficha: FichaRef) {
      const fichas = animes.fichasOf(ficha);
      for (const one of fichas) askedToChoose.delete(fichaKey(one));
      gestor.retryApartados((one) => one.porElegir !== null && hasFicha({ fichas }, one));
    },

    reload: cola.reload,
    synced: cola.synced,
    /** Vuelve a probar lo que esperaba, sin comprobar los videos; por ejemplo, porque cambió el espacio libre. */
    retryWaiting: gestor.resume,
    /** Lo mismo, y comprueba los videos; por ejemplo, porque la Carpeta raíz es otra. */
    resume() {
      gestor.resume();
      checkAll();
    },
    /** Se cierra la app: lo que quede en la cola sigue la próxima vez. */
    stop: gestor.stop,
    /** El Usuario cancela la que está en curso, si es esa. */
    cancel(episodio: EpisodioRef) {
      const current = gestor.getCurrent();
      if (current && isSame(episodio, current)) gestor.cancel(current);
    },

    /** Pausa toda la Cola, también la que está en curso y lo que llegue después, o la reanuda. */
    setPausaDeTodo(isPaused: boolean) {
      pausa.setTodo(isPaused);
      updateQueue();
      emit();
    },

    /** Pausa un Episodio de la Cola, o lo reanuda. Si es el que está en curso, sigue el siguiente. */
    setPausa(episodio: EpisodioRef, isPaused: boolean) {
      const wanted = findPending(episodio);
      if (!wanted) return;
      pausa.set(wanted, isPaused);
      updateQueue();
      emit();
    },

    /**
     * Empieza ya con ese Episodio de la Cola, aunque todo esté en pausa. El que estaba en curso vuelve a la Cola, y
     * los demás siguen después en su orden.
     */
    downloadNow(episodio: EpisodioRef) {
      const wanted = findPending(episodio);
      if (!wanted) return;
      pausa.setPrimero(wanted);
      updateQueue();
      const current = gestor.getCurrent();
      if (current && !isSame(current, wanted)) gestor.yieldCurrent();
      emit();
    },

    /** Comprueba en el disco los archivos de un Anime, y completa lo que aquí se perdiera. */
    async checkAnime(ficha: FichaRef, title: string, operacion?: Operacion) {
      const anime = { ...fichaRef.parse(ficha), title: String(title) };
      // Lo que ya se sabía se comprueba sin esperar a la API.
      const checkMore = async (hasMore: boolean) => {
        if (hasMore) await check(anime);
      };
      await Promise.all([restore(anime, checkMore), check(anime, operacion)]);
    },

    /**
     * "Validar" un Anime que sigue: marca como descargados los Episodios suyos que ya están en la Carpeta raíz,
     * y dice cuáles faltan. No descarga nada ni visita ningún Sitio. `signal` avisa de que se eligió otra
     * Carpeta raíz, o salió el Usuario: desde entonces no guarda nada de esta.
     */
    async validar(
      anime: Pick<FichasDeAnime, "sitios" | "apagadas" | "episodios" | "noDisponibles">,
      { title, startEpisodio }: Pick<Seguimiento, "title" | "startEpisodio">,
      signal: AbortSignal,
      operacion: Operacion = {},
    ): Promise<Validacion> {
      const enSitios = anime.sitios.flatMap(({ sitio, ficha }) =>
        ficha ? [{ sitio, slug: ficha.slug, title: ficha.title }] : [],
      );
      // La carpeta puede llevar el título de una de un Sitio apagado.
      const fichas = [...enSitios, ...(anime.apagadas ?? [])];
      const [principal] = fichas;
      const checkKnown = async () => {
        if (principal && !signal.aborted) await check(principal, operacion);
      };
      // Sin saber qué bajó ya, se registraría otra vez.
      if (!principal || !(await restore({ ...principal, title }, checkKnown))) {
        return { status: "failed" };
      }
      const { sitio, slug } = principal;
      const ficha = { sitio, slug };
      const found = await options.buscarVideos(fichas, operacion);
      if (signal.aborted) return { status: "failed" };
      if (found.status !== "read") return found;

      const { videos, folder } = found;
      if (folder !== null) options.adoptCarpeta(fichas, folder);
      const numbers = anime.episodios.map(({ number }) => number);
      const enCarpeta = new Map(
        numbers.flatMap((number) => {
          const video = videos.get(number);
          return video ? [[number, video] as const] : [];
        }),
      );
      const current = gestor.getCurrent();
      const isEnCola = isEnColaOf(ficha, getState());
      // Uno que ya bajó y volvió a la cola tampoco se toca: se pidió bajarlo otra vez. De los demás, solo el que
      // está en curso.
      const nuevos = registro.found(
        { ...ficha, title, startEpisodio },
        enCarpeta,
        (number, hasExitosa) =>
          hasExitosa ? isEnCola(number) : current !== null && isSame({ ...ficha, number }, current),
      );
      updateQueue();
      emit();
      // La carpeta puede ser otra desde ahora: se vuelve a ver dónde está cada uno.
      await check(ficha, operacion);
      if (signal.aborted) return { status: "failed" };
      if (registro.relocate(ficha, (number) => videos.get(number)?.path)) {
        await check(ficha, operacion);
      }

      const state = getState();
      // Los que ningún Sitio puede dar ahora no se pueden pedir.
      const { noDisponibles = [] } = anime;
      const disponibles = numbers.filter((number) => !noDisponibles.includes(number));
      const { faltan, enCola } = pendientesEnEstaPc(ficha, disponibles, startEpisodio, state);
      return {
        status: "done",
        nuevos,
        enCarpeta: enCarpeta.size,
        faltan: state.cola && faltan,
        // Uno que se vuelve a descargar, y sigue en la carpeta, no falta.
        enCola: enCola.filter((number) => !videos.has(number)),
      };
    },

    /**
     * "Reintentar", "Volver a descargar" o "Descargar también aquí" un Episodio. Devuelve si se pudo
     * pedir a la API.
     */
    async ask(episodio: EpisodioRef, kind: SolicitudKind): Promise<boolean> {
      const wanted = solicitud.parse({ ...episodio, kind });
      const { sitio, slug } = wanted;
      if (kind !== "download") await registro.flush();
      else if (!(await prepare({ sitio, slug }))) return false;
      // Si la API se entera después de cómo terminó, creería que ya se atendió.
      if (registro.isUnsent(wanted)) return false;
      return post(solicitudesPath, wanted);
    },

    /** Pide los Episodios sueltos que se eligieron de un Anime. Devuelve si se pudo pedir a la API. */
    async askSueltos(ficha: FichaRef, numbers: number[]): Promise<boolean> {
      const { sitio, slug } = ficha;
      const wanted = sueltosRequest.parse({ sitio, slug, numbers });
      if (!(await prepare({ sitio, slug }))) return false;
      if (wanted.numbers.some((number) => registro.isUnsent({ sitio, slug, number }))) return false;
      return post(sueltosPath, wanted);
    },

    /**
     * "Volver a descargar" esos Episodios de un Anime, que salieron de una Ficha que ya no es suya, en una sola
     * petición. Devuelve si se pidieron todos.
     */
    async redownloadQuitadas(ficha: FichaRef, numbers: number[]): Promise<boolean> {
      const { sitio, slug } = ficha;
      const wanted = sueltosRequest.parse({ sitio, slug, numbers });
      await registro.flush();
      if (wanted.numbers.some((number) => registro.isUnsent({ sitio, slug, number }))) return false;
      await post(sueltosPath, wanted);
      await cola.synced();
      // La API se salta los que no conoce sin decir cuáles: los pedidos son los que están en la cola.
      const pedidos = new Set(
        (cola.getState().cola ?? []).flatMap(({ episodios, ...anime }) =>
          episodios.flatMap(({ number, isRequested }) =>
            isRequested ? animes.keyOf({ ...anime, number }) : [],
          ),
        ),
      );
      const isAsked = (number: number) => pedidos.has(animes.keyOf({ sitio, slug, number }));
      registro.answer({ sitio, slug }, isAsked);
      emit();
      return wanted.numbers.every(isAsked);
    },

    /** El Usuario deja así lo que bajó de una Ficha que quitó de ese Anime. */
    keepQuitadas(wanted: FichaRef) {
      registro.answer(fichaRef.parse(wanted));
      emit();
    },

    /** "Descargar los que faltan aquí" de un Anime. Devuelve si se pudo pedir a la API. */
    async askFaltan(ficha: FichaRef): Promise<boolean> {
      const wanted = faltanRequest.parse(ficha);
      if (!(await prepare(wanted)) || registro.hasUnsent(wanted)) return false;
      return post(faltanPath, wanted);
    },

    sessionChecked(session: SignedInSession) {
      cola.sessionChecked(session);
      if (!session.offline) registro.flush();
      checkAll();
    },

    dispose() {
      registro.dispose();
      cola.dispose();
      clearTimeout(untilReady);
      gestor.setQueue([]);
      isDisposed = true;
      onChange(noDescargas);
    },
  };
}

const toEpisodios = ({
  episodios,
  fichas: _,
  apagadas: _apagadas,
  ...anime
}: AnimeEnCola): EpisodioPorBajar[] =>
  episodios.map(({ number, isAgain }) => ({ ...anime, number, isAgain }));
