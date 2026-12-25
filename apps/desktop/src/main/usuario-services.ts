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
import { createUltimosAgregados, type UltimosAgregadosOptions } from "./ultimos-agregados.ts";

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
  ultimosAgregados: Omit<UltimosAgregadosOptions, "request">;
  animesNuevos: Omit<AnimesNuevosOptions, "request">;
  descargas: Omit<DescargasOptions, "request" | "ensureSaved" | "findFicha">;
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
  emparejador: Omit<EmparejadorOptions, "request" | "isBusy" | "onSearched">;
  catalogo: Pick<Catalogo, "ensureSaved">;
}

/** Los servicios de un Usuario, y lo que cada uno provoca en los demás. */
export function createUsuarioServices(options: UsuarioServicesOptions) {
  const { request } = options;
  const { ensureSaved } = options.catalogo;
  const findFicha = createFindFicha({
    request,
    reader: options.emparejador.reader,
    fichasOf: (ficha) => descargas.fichasOf(ficha),
    getFichas: (ficha) => fichasDeAnime.get(ficha),
    onSearched: () => void seguimientos.reload(),
  });
  const descargas: Descargas = createDescargas({
    ...options.descargas,
    ...{ request, ensureSaved, findFicha },
  });
  const seguimientos = createSeguimientos({
    ...options.seguimientos,
    request,
    ensureSaved,
    onSaved() {
      descargas.reload();
      // El que sigue deja de ser nuevo para él, y el que deja de seguir puede volver a serlo.
      animesNuevos.reload();
      // Lo que se empieza a seguir desde el de respaldo se busca en el principal.
      emparejador.check();
    },
    onChange(state) {
      descargas.learn(state.seguimientos ?? []);
      animesNuevos.followed(state.seguimientos ?? []);
      options.seguimientos.onChange(state);
    },
  });
  const fichasDeAnime = createFichasDeAnime({
    request,
    ensureSaved,
    onRead: (anime) => descargas.learn([anime]),
    async onSaved(ficha) {
      animesNuevos.reload();
      await Promise.all([seguimientos.reload(), descargas.reload()]);
      descargas.fichaChosen(ficha);
    },
    onFailure: options.seguimientos.onFailure,
  });
  const ultimosAgregados = createUltimosAgregados({ ...options.ultimosAgregados, request });
  const animesNuevos = createAnimesNuevos({ ...options.animesNuevos, request });
  const dispositivos = createDispositivos({ ...options.dispositivos, request });
  const enDispositivos = createEnDispositivos({ request });
  /** El Catálogo tiene Episodios nuevos de lo que sigue: salen en su lista, y pueden tocarle. */
  const reloadFollowed = () => {
    seguimientos.reload();
    descargas.reload();
  };
  /** La lista es nueva, y trajo Episodios al Catálogo: alguno puede ser de un Anime seguido. */
  const reloadFromRevision = () => {
    ultimosAgregados.reload();
    animesNuevos.reload();
    reloadFollowed();
  };
  /** Se buscó un Anime en otro Sitio, y la API ya sabe cómo quedó. */
  const onSearched = (result: EmparejamientoResult) => {
    seguimientos.reload();
    // Lo que toca se baja ahora de otra Ficha.
    if (result === "paired") descargas.reload();
  };
  /** Se completó una Revisión, aquí o en otro Dispositivo. */
  const revisionCompleted = () => {
    // Vale para la carga que acaba de empezar.
    animesNuevos.revisionCompleted();
    // Las que esperan al Usuario quizá ya no lo necesitan.
    descargas.retryApartados();
    emparejador.revisionCompleted();
  };
  const revision = createRevision({
    ...options.revision,
    request,
    onSearched,
    onUltimosSaved: reloadFromRevision,
    onCompleted() {
      // Lo leído pudo cambiar el estado de un Anime sin traer ningún Episodio.
      seguimientos.reload();
      // Las fallidas vuelven a tocar.
      descargas.reload();
      // Los que no tenían Episodios se leen al final.
      animesNuevos.reload();
      revisionCompleted();
    },
    onRevisedElsewhere({ isCompleted }) {
      reloadFromRevision();
      if (isCompleted) revisionCompleted();
    },
    onPendienteRead() {
      seguimientos.reload();
      animesNuevos.reload();
    },
  });
  const emparejador = createEmparejador({
    ...options.emparejador,
    request,
    isBusy: revision.isRunning,
    onSearched,
  });
  // El último: la primera Revisión va antes que buscar los Animes.
  const all: Disposable[] = [
    ...[seguimientos, ultimosAgregados, animesNuevos, descargas, dispositivos],
    ...[revision, emparejador],
  ];

  return {
    seguimientos,
    fichasDeAnime,
    ultimosAgregados,
    animesNuevos,
    descargas,
    dispositivos,
    enDispositivos,
    revision,
    emparejador,

    /** Espera a que termine la Sincronización en curso, si la hay. */
    async synced() {
      await Promise.all([descargas.synced(), dispositivos.synced()]);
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
      return Promise.all([descargas.stop(), revision.stop()]);
    },

    dispose() {
      for (const service of all) service.dispose();
    },
  };
}
