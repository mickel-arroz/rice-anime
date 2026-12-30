import { type EmparejamientoResult, type FichaRef, hasFicha } from "@rice-anime/shared";
import type { SessionState } from "../shared/ipc.ts";
import { type AnimesNuevosOptions, createAnimesNuevos } from "./animes-nuevos.ts";
import type { Catalogo } from "./catalogo.ts";
import { createDescargas, type Descargas, type DescargasOptions } from "./descargas/descargas.ts";
import { createFindFicha } from "./descargas/ficha-en-sitio.ts";
import { createDispositivos, type DispositivosOptions } from "./dispositivos.ts";
import { createEmparejador, type EmparejadorOptions } from "./emparejador.ts";
import { createEnDispositivos } from "./en-dispositivos.ts";
import { createFichasDeAnime } from "./fichas-de-anime.ts";
import { createRevision, type RevisionOptions } from "./revision.ts";
import { createSeguimientos, type SeguimientosOptions } from "./seguimientos.ts";
import type { Session, SignedInSession } from "./session.ts";
import { getActivosDeLaApp } from "./sitios/activos.ts";
import { createUltimosAgregados, type UltimosAgregadosOptions } from "./ultimos-agregados.ts";
import { createValidador, type ValidadorOptions } from "./validador.ts";
import { createVistos, type VistosOptions } from "./vistos.ts";

interface Disposable {
  /** La sesión se comprobó con la API, también la primera vez. */
  sessionChecked(session: SignedInSession): void;
  /** Salió el Usuario: olvida lo suyo y no vuelve a hacer nada. */
  dispose(): void;
}

interface PerUsuarioOptions<Services extends Disposable> extends Pick<Session, "request"> {
  /** `session` es la del momento de entrar. */
  create(request: Session["request"], session: SignedInSession): Services;
}

/**
 * Lo que pertenece a un Usuario: se crea al entrar y se desecha al salir, así que nunca mezcla datos
 * de dos. La sesión pone en cada petición el token del momento; por eso, la que haga un servicio ya
 * desechado se rechaza antes de salir.
 */
export function createPerUsuario<Services extends Disposable>(
  options: PerUsuarioOptions<Services>,
) {
  let current: { usuario: string; services: Services; dispose(): void } | null = null;

  function open(session: SignedInSession) {
    const usuario = session.usuario.id;
    let isDisposed = false;
    const services = options.create(async (path, init) => {
      if (isDisposed) throw new Error("La sesión de ese Usuario ya se cerró");
      return options.request(path, init);
    }, session);
    const dispose = () => {
      isDisposed = true;
      services.dispose();
    };
    return { usuario, services, dispose };
  }

  return {
    /** Los del Usuario con sesión, o `null` si no hay. */
    current: () => current?.services ?? null,

    sessionChanged(session: SessionState) {
      const usuario = session.status === "signed-in" ? session.usuario.id : null;
      if (current && current.usuario !== usuario) {
        const previous = current;
        current = null;
        previous.dispose();
      }
      if (session.status !== "signed-in") return;
      current ??= open(session);
      current.services.sessionChecked(session);
    },
  };
}

interface UsuarioServicesOptions extends Pick<Session, "request"> {
  seguimientos: Omit<SeguimientosOptions, "request" | "ensureSaved" | "onSaved">;
  vistos: Omit<VistosOptions, "request" | "ensureSaved" | "onSaved" | "onRemoved">;
  ultimosAgregados: Omit<UltimosAgregadosOptions, "request">;
  animesNuevos: Omit<AnimesNuevosOptions, "request" | "vistos">;
  descargas: Omit<
    DescargasOptions,
    "request" | "ensureSaved" | "findFicha" | "getActivos" | "isQuerido"
  >;
  dispositivos: Omit<DispositivosOptions, "request">;
  revision: Omit<
    RevisionOptions,
    | "request"
    | "onUltimosSaved"
    | "onSearched"
    | "onCompleted"
    | "onRevisedElsewhere"
    | "onPendienteRead"
  >;
  emparejador: Omit<
    EmparejadorOptions,
    | "request"
    | "getSeguidos"
    | "getConocidos"
    | "getVistos"
    | "isBusy"
    | "onSearched"
    | "onSearchedSinSitio"
  >;
  catalogo: Pick<Catalogo, "ensureSaved">;
  validador: Pick<ValidadorOptions, "openRoot" | "onChange">;
}

/** Los servicios de un Usuario, y lo que cada uno provoca en los demás. */
export function createUsuarioServices(options: UsuarioServicesOptions) {
  const { request } = options;
  const { ensureSaved } = options.catalogo;
  const findFicha = createFindFicha({
    request,
    reader: options.emparejador.reader,
    getActivos: options.revision.getActivos,
    fichasOf: (ficha) => descargas.fichasOf(ficha),
    getFichas: (ficha) => fichasDeAnime.get(ficha),
    onSearched: () => void seguimientos.reload(),
  });
  const descargas: Descargas = createDescargas({
    ...options.descargas,
    ...{ request, ensureSaved, findFicha },
    getActivos: options.revision.getActivos ?? getActivosDeLaApp,
    isQuerido({ number, ...ficha }) {
      const { seguimientos: seguidos } = seguimientos.getState();
      const seguido = seguidos?.find((one) => hasFicha(one, ficha));
      if (!seguidos || seguido) return !seguido || number >= seguido.startEpisodio;
      // Lo que tocaba de uno que se terminó baja igual.
      return vistos.getState().vistos?.some((one) => hasFicha(one, ficha)) ?? false;
    },
  });
  const seguimientos = createSeguimientos({
    ...options.seguimientos,
    request,
    ensureSaved,
    async onSaved(empezado) {
      // El que sigue deja de ser nuevo para él, y el que deja de seguir puede volver a serlo.
      animesNuevos.reload();
      // Lo que se empieza a seguir desde el de respaldo se busca en el principal.
      emparejador.check();
      // Lo que ya tenía en el disco se registra antes de ver qué le toca: así no se baja otra vez.
      if (empezado) await validador.followed(empezado);
      descargas.reload();
    },
    onChange(state) {
      descargas.learn(state.seguimientos ?? []);
      animesNuevos.followed(state.seguimientos ?? []);
      options.seguimientos.onChange(state);
    },
  });
  const vistos = createVistos({
    ...options.vistos,
    ...{ request, ensureSaved },
    onSaved(visto) {
      seguimientos.removed(visto);
      // Lo mismo que al dejar de seguirlo.
      animesNuevos.reload();
      descargas.reload();
    },
    onRemoved(seguimiento) {
      // Lo mismo que al empezar a seguirlo.
      if (seguimiento) seguimientos.restored(seguimiento);
    },
  });
  const fichasDeAnime = createFichasDeAnime({
    request,
    ensureSaved,
    onRead: (anime) => descargas.learn([anime]),
    async onSaved(ficha) {
      animesNuevos.reload();
      vistos.reload();
      await Promise.all([seguimientos.reload(), descargas.reload()]);
      descargas.fichaChosen(ficha);
    },
    onFailure: options.seguimientos.onFailure,
  });
  const ultimosAgregados = createUltimosAgregados({ ...options.ultimosAgregados, request });
  const animesNuevos = createAnimesNuevos({ ...options.animesNuevos, request, vistos });
  const dispositivos = createDispositivos({ ...options.dispositivos, request });
  const enDispositivos = createEnDispositivos({ request });
  /** El Catálogo tiene Episodios nuevos de lo que sigue: salen en su lista, y pueden tocarle. */
  const reloadFollowed = () => {
    seguimientos.reload();
    descargas.reload();
  };
  /**
   * Una Revisión dejó algo nuevo en el Catálogo: Episodios, o solo cómo va un Anime. `isCompleted`: además
   * terminó, aquí o en otro Dispositivo.
   */
  const revised = ({ isCompleted }: { isCompleted: boolean }) => {
    reloadFollowed();
    if (!isCompleted) return void animesNuevos.reload();
    void animesNuevos.revisionCompleted();
    // Las que esperan al Usuario quizá ya no lo necesitan.
    descargas.retryApartados();
    emparejador.revisionCompleted();
  };
  /** Se buscó un Anime en otro Sitio, y la API ya sabe cómo quedó. */
  const onSearched = (result: EmparejamientoResult) => {
    seguimientos.reload();
    if (result !== "paired") return;
    // Lo que toca se baja ahora de otra Ficha.
    descargas.reload();
    vistos.reload();
  };
  const revision = createRevision({
    ...options.revision,
    request,
    onSearched,
    onUltimosSaved() {
      ultimosAgregados.reload();
      revised({ isCompleted: false });
    },
    onRevisedElsewhere(change) {
      ultimosAgregados.reload();
      revised(change);
    },
    onCompleted: () => revised({ isCompleted: true }),
    onPendienteRead: () => revised({ isCompleted: false }),
  });
  const emparejador = createEmparejador({
    ...options.emparejador,
    request,
    async getSeguidos() {
      void seguimientos.reload();
      await seguimientos.loaded();
      const { seguimientos: seguidos, failed } = seguimientos.getState();
      if (!seguidos || failed) throw new Error("No se pudo saber qué Animes sigue");
      return seguidos;
    },
    async getConocidos() {
      await seguimientos.loaded();
      return seguimientos.getState().seguimientos;
    },
    async getVistos() {
      await vistos.loaded();
      return vistos.getState().vistos;
    },
    isBusy: revision.isRunning,
    onSearched,
    onSearchedSinSitio: vistos.reload,
  });
  const validador = createValidador({
    ...options.validador,
    getSeguidos: () => seguimientos.getState().seguimientos,
    async loadSeguidos() {
      await seguimientos.loaded();
      if (seguimientos.getState().seguimientos) return;
      void seguimientos.reload();
      await seguimientos.loaded();
    },
    async validar(seguido, signal, operacion) {
      const anime = await fichasDeAnime.get(seguido);
      if (!anime) return { status: "failed" };
      return descargas.validar(anime, seguido, signal, operacion);
    },
  });
  // El último: la primera Revisión va antes que buscar los Animes.
  const all: Disposable[] = [
    ...[seguimientos, vistos, ultimosAgregados, animesNuevos, descargas, dispositivos],
    ...[validador, revision, emparejador],
  ];

  return {
    seguimientos,
    vistos,
    fichasDeAnime,
    ultimosAgregados,
    animesNuevos,
    descargas,
    dispositivos,
    enDispositivos,
    revision,
    emparejador,
    validador,

    /** Espera a que termine la Sincronización en curso, si la hay. */
    async synced() {
      await Promise.all([descargas.synced(), dispositivos.synced()]);
    },

    /**
     * La API cambió qué Sitios se usan, o su orden. Lo que se ve de cada Anime puede salir de otra Ficha, y lo que
     * espera al Usuario en un Sitio quizá ya no haga falta.
     */
    activosChanged() {
      ultimosAgregados.reload();
      animesNuevos.reload();
      vistos.reload();
      reloadFollowed();
      descargas.retryApartados();
      revision.activosChanged();
      emparejador.sitiosChanged();
    },

    /** El Catálogo tiene Episodios nuevos de esa Ficha, que el Usuario puede seguir o no. */
    episodiosSaved(ficha: FichaRef) {
      const { seguimientos: seguidos } = seguimientos.getState();
      if (seguidos?.some((one) => hasFicha(one, ficha))) reloadFollowed();
    },

    sessionChecked(session: SignedInSession) {
      for (const service of all) service.sessionChecked(session);
    },

    /** Se cierra la app: detiene lo que está en curso, para seguir la próxima vez. */
    stop() {
      emparejador.dispose();
      validador.dispose();
      return Promise.all([descargas.stop(), revision.stop()]);
    },

    dispose() {
      for (const service of all) service.dispose();
    },
  };
}
